/** Copied into an owned plugin. Switch only its child fiber, never the Host. */
import { watch } from 'node:fs'
import { mkdir, readFile, writeFile, rename, realpath } from 'node:fs/promises'
import { dirname, resolve, relative, join, isAbsolute } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

async function json(file) { try { return JSON.parse(await readFile(file, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw e } }
export async function atomicJson(file, value) {
  const temp = `${file}.${crypto.randomUUID()}.tmp`
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  await rename(temp, file)
}
export async function resolveRelease(root, request, entry) {
  if (!/^release-[a-f0-9-]+$/.test(request?.id ?? '')) throw Error('无效更新编号')
  const base = await realpath(root)
  const folder = await realpath(join(base, '.hot/releases', request.id))
  const expected = resolve(base, '.hot/releases', request.id)
  if (folder.toLowerCase() !== expected.toLowerCase()) throw Error('更新目录不能重定向到其他位置')
  const target = await realpath(join(folder, entry)), rel = relative(folder, target)
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error('更新入口越出插件目录')
  return pathToFileURL(target).href
}

export async function mountHotPlugin(ctx, baseUrl, entry = 'implementation.mjs', config) {
  const root = dirname(fileURLToPath(baseUrl)), state = join(root, '.hot')
  await mkdir(state, { recursive: true })
  let stopped = false, switching = false, timer, watcher, child, activeModule, activeId = 'initial'
  let queued = Promise.resolve(), startupRecovered = false
  let applied = await json(join(state, 'current.json'))
  const initialUrl = new URL(entry, baseUrl).href
  async function activate(mod) {
    const fork = ctx.plugin(mod, config)
    try { await fork.await(); return fork }
    catch (e) { await fork.dispose(); throw e }
  }
  async function idle() {
    const agents = ctx.get('agents')
    // No guessing when a present registry cannot report state.
    return !agents || !agents.list().some(a => a.status === 'running')
  }
  async function record(value) { await atomicJson(join(state, 'status.json'), { ...value, activeId, restarted: false, at: new Date().toISOString() }) }
  function schedule() {
    if (stopped || timer) return
    timer = setTimeout(() => { timer = undefined; requestCheck() }, 1000)
    timer.unref?.()
  }
  async function check() {
    if (stopped || switching) return
    const request = await json(join(state, 'request.json'))
    if (!request || request.id === activeId) return
    const last = await json(join(state, 'status.json'))
    if (last?.requestId === request.id && ['failed', 'rolled-back'].includes(last.state)) return
    if (!await idle()) { await record({ state: 'queued', requestId: request.id, message: '等待当前任务结束，再只更新这个插件' }); schedule(); return }
    switching = true
    const oldModule = activeModule, oldId = activeId, oldApplied = applied
    let removed = false, candidate
    try {
      const url = await resolveRelease(root, request, entry)
      candidate = await import(url)
      if (typeof candidate.apply !== 'function' && typeof candidate.default !== 'function') throw Error('更新缺少插件入口')
      if (stopped) return
      // Preflight import completed before releasing working functionality.
      await child.dispose(); removed = true
      if (stopped) return
      child = await activate(candidate)
      if (typeof candidate.hotCheck === 'function') await candidate.hotCheck(child.ctx)
      if (stopped) { await child.dispose(); return }
      await atomicJson(join(state, 'current.json'), request)
      activeModule = candidate; activeId = request.id; applied = request
      await record({ state: 'applied', requestId: request.id, version: request.version })
    } catch (error) {
      if (removed && !stopped) {
        try {
          await child?.dispose(); child = await activate(oldModule)
          activeModule = oldModule; activeId = oldId
          applied = oldApplied
          await atomicJson(join(state, 'current.json'), oldApplied)
          await record({ state: 'rolled-back', requestId: request.id, error: error.message })
        } catch (restoreError) { await record({ state: 'failed', requestId: request.id, error: error.message, restoreError: restoreError.message }) }
      } else if (!stopped) await record({ state: 'failed', requestId: request.id, error: error.message })
    } finally { switching = false }
  }
  function requestCheck() {
    queued = queued.then(check).catch(error => ctx.logger?.warn?.('插件局部更新失败：' + error.message))
    return queued
  }
  // Host owns cleanup even if disabled during async initialization.
  ctx.effect(() => async () => {
    stopped = true; clearTimeout(timer); watcher?.close()
    await queued; await child?.dispose()
  }, 'owned hot plugin cleanup')
  try {
    activeModule = await import(applied ? await resolveRelease(root, applied, entry) : initialUrl)
    activeId = applied?.id ?? 'initial'
    child = await activate(activeModule)
  } catch (error) {
    if (!applied) throw error
    const failedId = applied.id
    activeModule = await import(initialUrl); activeId = 'initial'; applied = null
    child = await activate(activeModule)
    await atomicJson(join(state, 'current.json'), null)
    startupRecovered = true
    await record({ state: 'rolled-back', requestId: failedId, error: '已发布版本启动失败，恢复初始版本：' + error.message })
  }
  if (stopped) { await child.dispose(); return }
  watcher = watch(state, (_event, filename) => { if (String(filename) === 'request.json') void requestCheck() })
  watcher.on('error', e => ctx.logger?.warn?.('插件更新监听失败：' + e.message))
  if (!startupRecovered) await record({ state: 'ready', version: applied?.version ?? null })
  await requestCheck()
}

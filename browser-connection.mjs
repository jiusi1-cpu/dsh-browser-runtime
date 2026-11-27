import { readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const extensionId = 'mmlmfjhmonkocbjadbfplnigmagldckm'
const profileName = /^(Default|Profile \d+)$/

export class BrowserSetupError extends Error {}

function browserProfileRoots(platform, home, localAppData) {
  if (platform === 'win32') {
    const local = localAppData || join(home, 'AppData', 'Local')
    return { msedge: join(local, 'Microsoft', 'Edge', 'User Data'), chrome: join(local, 'Google', 'Chrome', 'User Data') }
  }
  if (platform === 'darwin') {
    const support = join(home, 'Library', 'Application Support')
    return { msedge: join(support, 'Microsoft Edge'), chrome: join(support, 'Google', 'Chrome') }
  }
  if (platform === 'linux') {
    return { msedge: join(home, '.config', 'microsoft-edge'), chrome: join(home, '.config', 'google-chrome') }
  }
  return {}
}

async function hasExtension(root) {
  if (!root) return false
  const profiles = await readdir(root).catch(() => [])
  const installed = await Promise.all(profiles.filter(name => profileName.test(name)).map(async name => {
    const directory = await stat(join(root, name, 'Extensions', extensionId)).catch(() => null)
    return directory?.isDirectory() ?? false
  }))
  return installed.includes(true)
}

// Look for the store extension's directory only. Playwright selects and opens
// the actual browser profile when the user connects.
export async function detectBrowser({ platform = process.platform, home = homedir(), localAppData = process.env.LOCALAPPDATA } = {}) {
  const roots = browserProfileRoots(platform, home, localAppData)
  const [edge, chrome] = await Promise.all([hasExtension(roots.msedge), hasExtension(roots.chrome)])
  return !edge && chrome ? 'chrome' : 'msedge'
}

// Private local configuration, never included in model context or tool results.
export async function browserConnectionSettings(root) {
  let settings
  try {
    settings = JSON.parse(await readFile(resolve(root, 'browser-connection.private.json'), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return { browser: 'auto' }
    throw new BrowserSetupError('请检查 browser-connection.private.json 能否读取，以及 JSON 格式是否正确。')
  }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new BrowserSetupError('浏览器连接配置必须是 JSON 对象。')
  const browser = settings.browser ?? 'msedge'
  if (!['auto', 'msedge', 'chrome'].includes(browser)) throw new BrowserSetupError('浏览器配置仅支持 auto、msedge 或 chrome。')
  if (settings.profile !== undefined && typeof settings.profile !== 'string') throw new BrowserSetupError('浏览器配置名称应为 Default 或 Profile 加编号。')
  const profile = settings.profile?.trim() || undefined
  if (profile && !profileName.test(profile)) throw new BrowserSetupError('浏览器配置名称应为 Default 或 Profile 加编号。')
  if (browser === 'auto' && (profile || settings.token !== undefined)) throw new BrowserSetupError('使用独立资料或授权码时，请明确选择 msedge 或 chrome。')
  if (settings.token === undefined) return { browser, profile }
  if (typeof settings.token !== 'string' || !settings.token.trim() || /[\r\n]/.test(settings.token)) throw new BrowserSetupError('浏览器连接授权码无效，请重新配置。')
  const token = settings.token.trim().replace(/^PLAYWRIGHT_MCP_EXTENSION_TOKEN\s*=\s*/, '')
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new BrowserSetupError('浏览器连接授权码格式不正确，请复制授权码或完整的环境变量配置行。')
  return { browser, token, profile }
}

export async function resolveBrowserConnection(root) {
  const settings = await browserConnectionSettings(root)
  return settings.browser === 'auto' ? { browser: await detectBrowser() } : settings
}

// Bridge diagnostics and the extension's connection URL can contain its token.
export function protectBrowserToolResponses(client, token) {
  if(!token)return client
  const call=client.callTool.bind(client)
  const redact=value=>value.replaceAll(token,'[已隐藏连接授权码]')
  client.callTool=async(...args)=>{
    try {
      const result=await call(...args)
      if(!result.content)return result
      return {...result,content:result.content.map(block=>block.type==='text'&&typeof block.text==='string'?{...block,text:redact(block.text)}:block)}
    } catch(error) {
      if(typeof error?.message==='string'&&error.message.includes(token))throw new Error(redact(error.message))
      throw error
    }
  }
  return client
}

export function assertSnapshotTargets(args) {
  for(const key of ['target','startTarget','endTarget','ref']){
    if(args?.[key]&&!/^(?:f\d+)?e\d+$/.test(args[key]))throw new Error('请使用最新页面快照中的元素编号（例如 f1e42），不要猜CSS选择器或按钮名称。先用browser_find查找，必要时读取browser_snapshot。')
  }
  for(const field of args?.fields??[])assertSnapshotTargets(field)
}

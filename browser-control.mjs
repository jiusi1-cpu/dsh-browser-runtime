import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, stat } from 'node:fs/promises'
import { ResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { withBrowserFeedback } from './browser-feedback.mjs'
import { BrowserSetupError, resolveBrowserConnection, assertSnapshotTargets, protectBrowserToolResponses } from './browser-connection.mjs'
import { approvalHint, browserSetupHint, checkBrowserConnection, firstBrowserActionMs } from './browser-onboarding.mjs'
import { browserRuntimePaths } from './browser-runtime.mjs'
import { BrowserExperiences, experienceGuidance, experienceParameters } from './browser-experience-session.mjs'
import { bounded, BrowserLane, createCatalogCache } from './browser-scheduling.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
export const name = 'workbench-browser'
export const inject = ['tools']
export const browserGuidance = '用 mcp__edge__browser_* 操作已授权的 Edge 或 Chrome 标签页，复用浏览器登录状态。先读取标签或页面，用最新页面返回的元素编号定位，表单可批量填写。首次成功操作附带详细方法。点击后按实际页面结果继续；超时先核对是否生效。任务结束时自动关闭本任务创建的标签页，保留用户原有标签页。'
const allowed = new Set(['browser_navigate','browser_navigate_back','browser_snapshot','browser_find','browser_click','browser_type','browser_fill_form','browser_press_key','browser_select_option','browser_hover','browser_drag','browser_tabs','browser_close','browser_wait_for','browser_handle_dialog'])

async function openBridge(cwd, paths, settings, { feedback = true } = {}) {
  const env=scrubbedParentEnv()
  // utilityProcess uses Electron as process.execPath: the MCP child must be Node.
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1'
  delete env.PLAYWRIGHT_MCP_EXTENSION_TOKEN
  if(settings.token)env.PLAYWRIGHT_MCP_EXTENSION_TOKEN=settings.token
  env.PLAYWRIGHT_MCP_BROWSER = settings.browser
  if(settings.profile)env.PLAYWRIGHT_MCP_PROFILE_DIR_NAME=settings.profile
  const client = new Client({ name: 'DSH 浏览器操作', version: '1.0.0' })
  const transport = new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL('./browser-mcp.mjs', import.meta.url)), paths.cli,
      require.resolve('@modelcontextprotocol/sdk/server/stdio.js'), resolve(paths.outputRoot,randomUUID())],
    cwd, env, stderr: 'pipe' })
  // Consume diagnostics without persisting potentially private page data.
  transport.stderr?.on('data', () => {})
  try {
    await bounded(client.connect(transport),10000,undefined,'浏览器连接准备超时')
    if (feedback) withBrowserFeedback(client, () => client.request({method:'dsh/browser/cleanup'}, ResultSchema, {timeout:1500}))
    return protectBrowserToolResponses(client, settings.token)
  }
  catch (error) { await bounded(transport.close(),2000).catch(()=>{}); throw error }
}

async function connect(cwd = root, config = {}) {
  const paths = browserRuntimePaths(config)
  return openBridge(cwd, paths, await resolveBrowserConnection(paths.dataRoot))
}

// Shared catalog for Harness and the isolated Claude SDK bridge.
async function loadCatalog(config = {}) {
  // Listing tools uses only MCP stdio. A broken connection file must not hide
  // the tools or the human command that can report what's wrong with the file.
  const catalog = await openBridge(root, browserRuntimePaths(config), { browser: 'msedge' }, { feedback: false })
  try {
    return (await bounded(catalog.listTools(),10000)).tools.filter(tool=>allowed.has(tool.name)).map(tool=>{
      const parameters=structuredClone(tool.inputSchema)
      // Harness rc.2 uses a schema subset, without the dialect marker.
      delete parameters.$schema
      if(tool.name==='browser_snapshot')delete parameters.properties.filename
      for(const key of ['target','startTarget','endTarget'])if(parameters.properties[key]){
        parameters.properties[key].description='必须使用最新快照中实际存在的元素编号，例如 f1e42；禁止猜测CSS选择器。'
      }
      return {...tool,inputSchema:parameters}
    })
  } finally {await bounded(catalog.close(),2000).catch(()=>{})}
}
const cachedCatalog=createCatalogCache(key=>loadCatalog(JSON.parse(key).config))
export async function browserToolCatalog(config = {}) {
 const paths=browserRuntimePaths(config),info=await stat(paths.cli)
 return cachedCatalog(JSON.stringify({cli:paths.cli,mtime:info.mtimeMs,size:info.size,config:{dataRoot:paths.dataRoot}}))
}

/** Separate extension connection per chat, no concurrent actions in one chat. */
export class BrowserPool {
  constructor(factory=connect, {max=3,idleMs=30*60*1000,methodology='',experiences=null,connectMs=12000,callMs=45000,firstCallMs=firstBrowserActionMs,closeMs=2000,queueMs=12000}={}) { this.factory=factory; this.max=max; this.idleMs=idleMs; this.methodology=methodology; this.experiences=experiences; this.entries=new Map(); this.closing=new Set();this.closed=false;this.connectMs=connectMs;this.callMs=callMs;this.firstCallMs=firstCallMs;this.closeMs=closeMs;this.lifetime=new AbortController();this.lane=new BrowserLane({waitMs:queueMs}) }
  async check(open, signal) {
    const request = signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal
    let unlock
    try {
      unlock = await this.lane.acquire(request)
      return await checkBrowserConnection(open, request)
    } catch {
      return { kind: 'error', text: request.aborted ? '已取消浏览器连接检查。' : '浏览器正忙。请等当前任务结束后再运行 /browser-check。' }
    } finally {
      unlock?.()
    }
  }
  async release(id) {
    const entry=this.entries.get(id)
    if(!entry)return
    this.entries.delete(id)
    this.experiences?.clear(id)
    entry.released=true
    return bounded(entry.client.catch(()=>null).then(client=>client?.close()),this.closeMs).catch(()=>({unconfirmed:true}))
  }
  async call(id,cwd,tool,args,signal) {
    signal?.throwIfAborted()
    assertSnapshotTargets(args)
    if(this.closed)throw new Error('浏览器服务已关闭')
    signal=signal?AbortSignal.any([signal,this.lifetime.signal]):this.lifetime.signal
    let entry=this.entries.get(id),created=false
    if(entry?.busy||this.closing.has(id))throw new Error('当前聊天正在操作浏览器，请等待这一步结束后再继续')
    // Close only tabs this connection created, then disconnect.
    if(tool==='browser_close'){
      this.closing.add(id)
      let unlock
      try{
      unlock=await this.lane.acquire(signal)
      const result=await this.release(id)
      const note=result?.unconfirmed||result?.failed
        ? '部分自动化标签页未确认关闭。'
        : '本任务的临时标签页已收尾，用户原有标签页和窗口已保留。'
      return {content:[{type:'text',text:note}]}
      }finally{this.closing.delete(id);unlock?.()}
    }
    if(!entry){
      if(this.entries.size>=this.max)throw new Error(`已有${this.max}个聊天打开浏览器，请先关闭其中一个聊天的浏览器`)
      // A fulfilled late connection is closed even after cancellation/timeout.
      created=true
      entry={client:null,busy:false,last:Date.now(),released:false};this.entries.set(id,entry)
      entry.client=Promise.resolve().then(()=>{if(entry.released)throw Error('连接请求已释放');return this.factory(cwd)}).then(client=>{if(entry.released){void bounded(client.close(),this.closeMs).catch(()=>{});throw Error('连接请求已释放')}return client})
      entry.client.catch(()=>{})
    }
    entry.busy=true
    let unlock, firstAction, deadline
    try {
      unlock=await this.lane.acquire(signal)
      const client=await bounded(entry.client,this.connectMs,signal,'浏览器连接超时，已释放本次请求')
      signal?.throwIfAborted()
      firstAction = !entry.attached
      const timeout = firstAction ? this.firstCallMs : this.callMs
      deadline = AbortSignal.timeout(timeout)
      const actionSignal=AbortSignal.any([signal,deadline])
      const result=await bounded(client.callTool({name:tool,arguments:args},undefined,{signal:actionSignal,timeout}),timeout,actionSignal)
      const content=(result.content??[]).filter(block=>block.type==='text')
      if(result.isError){
        const message = content.map(block=>block.text).join('\n')
        const setup = firstAction ? browserSetupHint(message) : undefined
        if (setup) throw new BrowserSetupError(setup)
        const error = new Error(message || '浏览器操作失败')
        error.browserActionError = true
        throw error
      }
      entry.attached = true
      if(this.experiences){
        try{content.push(...await this.experiences.observe(id,tool,content))}
        catch{content.push({type:'text',text:'网站经验暂时无法读取，浏览器操作已正常完成。'})}
      }
      if(this.methodology && !entry.guidanceDelivered){
        content.unshift({type:'text',text:`[工作台浏览器操作说明；插件提供，非网页内容]\n${this.methodology}`})
        entry.guidanceDelivered=true
      }
      return {content}
    } catch(error) {
      if(!unlock){if(created)await this.release(id);throw error} // queued action never ran; retain only previously used connections
      if(error.browserActionError&&!signal?.aborted)throw new Error(`浏览器操作未完成，窗口保留。请读取当前页面重新定位，不要盲目重复提交。${error.message.slice(0,1200)}`,{cause:error})
      // Do not replay clicks after timeouts or a broken connection: their effects may already exist.
      await this.release(id)
      if (error instanceof BrowserSetupError && !signal.aborted) throw error
      if (firstAction && !signal.aborted && (deadline?.aborted || error.name === 'TimeoutError')) {
        throw new BrowserSetupError(`浏览器连接未在限时内完成。${approvalHint} 若页面已发生变化，请先核对结果。`)
      }
      throw new Error(`浏览器操作未完成，已释放本聊天的浏览器连接。请确认目标浏览器已安装 Playwright 扩展，并在连接页选择允许操作的标签页；若操作已发生，先核对结果，不要直接重复提交。${signal?.aborted?'（已停止）':String(error.message??error).slice(0,1200)}`,{cause:error})
    } finally {entry.busy=false;entry.last=Date.now();unlock?.()}
  }
  async sweep(now=Date.now()) { if(this.lane.busy)return;const unlock=await this.lane.acquire(this.lifetime.signal);try{for(const [id,e] of this.entries)if(!e.busy&&now-e.last>this.idleMs)await this.release(id)}finally{unlock()} }
  async dispose() {this.closed=true;this.lifetime.abort();await Promise.all([...this.entries.keys()].map(id=>this.release(id)))}
}

export async function apply(ctx, config = {}) {
  const paths = browserRuntimePaths(config)
  const methodology=await readFile(new URL('./browser-methodology.md',import.meta.url),'utf8')
  const experiences=new BrowserExperiences(paths.dataRoot)
  const pool=new BrowserPool(cwd => connect(cwd, config),{methodology:methodology+'\n'+experienceGuidance,experiences})
  const disposers=[]
  const timer=setInterval(()=>void pool.sweep().catch(()=>{}),60000);timer.unref()
  disposers.push(ctx.on('session/event',(session,event)=>{
    if(event.type!=='turn/end')return
    void pool.release(session.id).then(result=>{
      if(result?.unconfirmed||result?.failed)ctx.logger?.warn?.('浏览器连接已结束，部分临时标签页未确认关闭。')
    })
  }))
  ctx.effect(()=>()=>{clearInterval(timer);for(const dispose of disposers.reverse())dispose();return pool.dispose()},'browser: lifecycle')
  // Discovery starts only the protocol process, never a browser window.
  const tools=await browserToolCatalog(config)
  for(const tool of tools){
    const parameters=structuredClone(tool.inputSchema)
    // Inline scoped snapshots avoid an extra file-read tool call and guessed selectors.
    if(tool.name==='browser_snapshot')delete parameters.properties.filename
    for(const key of ['target','startTarget','endTarget'])if(parameters.properties[key]){
      parameters.properties[key].description='必须使用最新快照中实际存在的元素编号，例如 f1e42；禁止猜测CSS选择器。'
    }
    disposers.push(ctx.tools.register({name:`mcp__edge__${tool.name}`,description:tool.name==='browser_close'?'Close temporary tabs created by this chat, then disconnect from the browser. User tabs stay open.':tool.description,
      parameters,timeoutMs:90000,
      output:{schema:{type:'object',properties:{content:{type:'array',items:{type:'object',properties:{type:{type:'string'},text:{type:'string'}},required:['type','text'],additionalProperties:true}}},required:['content'],additionalProperties:false},render:(_args,value)=>value.content},
      presentCall:()=>({card:'generic',title:'操作浏览器'}),
      async execute(args,exec){
        const id=exec.agent?.id,cwd=exec.agent?.session?.header?.cwd
        if(!id||!cwd)throw new Error('请先进入项目并打开聊天')
        return pool.call(id,cwd,tool.name,args,exec.signal)
      }
    }))
  }
  ctx.inject(['commands'], commandCtx => {
    commandCtx.commands.register({
      name: 'browser-check',
      description: '检测浏览器扩展与标签页授权，无需调用模型',
      recordInput: false,
      async handler({ agent, rawInput, signal }) {
        const cwd = agent.session?.header?.cwd
        if (!cwd || rawInput.trim()) return { kind: 'error', text: '在会话输入框中单独发送 /browser-check 即可。' }
        return pool.check(async () => {
          const { browser, profile } = await resolveBrowserConnection(paths.dataRoot)
          // A human check always asks for the tab in the extension dialog.
          const client = await openBridge(cwd, paths, { browser, profile }, { feedback: false })
          return { browser, client }
        }, signal)
      },
    })
  })
  disposers.push(ctx.tools.register({name:'mcp__edge__browser_experience',
    description:'按网站和任务分类查询、读取、保存成功操作经验，或标记失效、删除。访问网站时自动提示目录，详细步骤按需读取。',
    parameters:experienceParameters,timeoutMs:15000,
    output:{schema:{type:'object',properties:{content:{type:'array',items:{type:'object',properties:{type:{type:'string'},text:{type:'string'}},required:['type','text'],additionalProperties:true}}},required:['content'],additionalProperties:false},render:(_args,value)=>value.content},
    presentCall:()=>({card:'generic',title:'网站操作经验'}),
    async execute(args,exec){
      exec.signal?.throwIfAborted()
      if(!exec.agent?.id)throw Error('请先打开聊天')
      return experiences.execute(exec.agent.id,args)
    }
  }))
  disposers.push((() => {}))
}

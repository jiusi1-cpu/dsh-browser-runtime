import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

// Private local configuration, never included in model context or tool results.
export async function browserConnectionSettings(root) {
  let settings
  try {settings=JSON.parse(await readFile(resolve(root,'browser-connection.private.json'),'utf8'))}
  catch(error){if(error.code==='ENOENT')return {browser:'msedge'};throw new Error('无法读取 browser-connection.private.json，请检查 JSON 格式。')}
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw new Error('浏览器连接配置必须是 JSON 对象。')
  const browser=settings.browser??'msedge'
  if(browser!=='msedge'&&browser!=='chrome')throw new Error('浏览器配置仅支持 msedge 或 chrome。')
  if(settings.profile!==undefined&&typeof settings.profile!=='string')throw new Error('浏览器配置名称无效。')
  const profile=settings.profile?.trim()||undefined
  if(profile&&!/^(Default|Profile \d+)$/.test(profile))throw new Error('浏览器配置名称无效。')
  if(settings.token===undefined)return {browser,profile}
  if(typeof settings.token!=='string'||!settings.token.trim()||/[\r\n]/.test(settings.token))throw new Error('浏览器连接授权码无效，请重新配置。')
  const token=settings.token.trim().replace(/^PLAYWRIGHT_MCP_EXTENSION_TOKEN\s*=\s*/,'')
  if(!/^[A-Za-z0-9_-]+$/.test(token))throw new Error('浏览器连接授权码格式不正确，请复制授权码或完整的环境变量配置行。')
  return {browser,token,profile}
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

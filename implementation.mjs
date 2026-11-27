export {name,inject,apply} from './browser-control.mjs'
export function hotCheck(ctx){
 for(const name of ['mcp__edge__browser_snapshot','mcp__edge__browser_click','mcp__edge__browser_experience']){
  if(!ctx.tools.get(name))throw Error('浏览器工具注册不完整：'+name)
 }
}

/** Bounded waits and a FIFO lane. Never retries side-effecting browser actions. */
export function bounded(promise,ms,signal,label='浏览器等待超时'){
 signal?.throwIfAborted()
 return new Promise((resolve,reject)=>{
  const finish=(fn,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value)}
  const abort=()=>finish(reject,signal.reason??Error('已取消'))
  const timer=setTimeout(()=>finish(reject,Error(label)),ms)
  signal?.addEventListener('abort',abort,{once:true})
  Promise.resolve(promise).then(v=>finish(resolve,v),e=>finish(reject,e))
 })
}
export class BrowserLane{
 constructor({max=8,waitMs=12000}={}){this.max=max;this.waitMs=waitMs;this.busy=false;this.queue=[]}
 async acquire(signal){
  signal?.throwIfAborted()
  if(!this.busy){this.busy=true;return this.releaseHandle()}
  if(this.queue.length>=this.max)throw Error('浏览器操作排队已满，请等待当前操作完成')
  return new Promise((resolve,reject)=>{
   const item={resolve,reject,signal}
   const cancel=error=>{const i=this.queue.indexOf(item);if(i>=0)this.queue.splice(i,1);item.clean();reject(error)}
   const abort=()=>cancel(signal.reason??Error('已取消'))
   const timer=setTimeout(()=>cancel(Error('浏览器正忙，尚未执行本次操作，请稍后再试')),this.waitMs)
   item.clean=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
   signal?.addEventListener('abort',abort,{once:true});this.queue.push(item)
  })
 }
 releaseHandle(){let released=false;return()=>{if(released)return;released=true;const next=this.queue.shift();if(next){next.clean();next.resolve(this.releaseHandle())}else this.busy=false}}
}
export function createCatalogCache(loader,{ttlMs=300000,max=8}={}){
 const entries=new Map()
 return async key=>{
  let entry=entries.get(key)
  if(entry && entry.expires>Date.now()){entries.delete(key);entries.set(key,entry);return structuredClone(await entry.value)}
  entry={expires:Infinity,value:null};entries.set(key,entry)
  entry.value=Promise.resolve().then(()=>loader(key)).then(value=>{entry.expires=Date.now()+ttlMs;return value},error=>{if(entries.get(key)===entry)entries.delete(key);throw error})
  while(entries.size>max)entries.delete(entries.keys().next().value)
  return structuredClone(await entry.value)
 }
}

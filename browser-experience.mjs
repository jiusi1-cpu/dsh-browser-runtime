import {createHash,randomUUID} from 'node:crypto'
import {mkdir,realpath,open,lstat,rename,unlink} from 'node:fs/promises'
import {resolve,join} from 'node:path'

const CATEGORIES=new Set(['搜索查找','表单填写','内容编辑','文件获取','导航管理','其他'])
const MAX_BYTES=1024*1024,MAX_RECORDS=100
const LOCKS=Symbol.for('professor.website-experience.write-locks.v1')
globalThis[LOCKS]??=new Map()
const locks=globalThis[LOCKS]
const CACHE=Symbol.for('professor.website-experience.read-cache.v1')
const MAX_CACHE_ENTRIES=32,MAX_CACHE_BYTES=4*1024*1024
const counters=()=>({statChecks:0,hits:0,misses:0,loads:0,invalidations:0,evictions:0})
globalThis[CACHE]??={entries:new Map(),bytes:0,metrics:counters()}
const cache=globalThis[CACHE]
const pathKey=path=>process.platform==='win32'?path.toLowerCase():path
const signature=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs,stat.birthtimeNs].join(':')
function validFile(stat){if(!stat.isFile()||stat.isSymbolicLink()||stat.size>BigInt(MAX_BYTES))throw Error('invalid file')}
async function fileStat(path){cache.metrics.statChecks++;const stat=await lstat(path,{bigint:true});validFile(stat);return stat}
function invalidate(key){const prior=cache.entries.get(key);if(prior){cache.bytes-=prior.bytes;cache.entries.delete(key);cache.metrics.invalidations++}}
function remember(key,entry){
 invalidate(key);cache.entries.set(key,entry);cache.bytes+=entry.bytes
 while(cache.entries.size>MAX_CACHE_ENTRIES||cache.bytes>MAX_CACHE_BYTES){
  const oldest=cache.entries.keys().next().value,prior=cache.entries.get(oldest)
  cache.entries.delete(oldest);cache.bytes-=prior.bytes;cache.metrics.evictions++
 }
}
const digest=text=>createHash('sha256').update(text).digest('hex')
const recordId=(category,title)=>digest(category+'\n'+title).slice(0,24)
const clone=value=>structuredClone(value)

function originOf(value){
 try{
  if(typeof value!=='string'||value.length>4096)throw Error()
  const url=new URL(value)
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.origin==='null')throw Error()
  return url.origin
 }catch{throw Error('网站地址必须是有效的 HTTP 或 HTTPS 地址，且不能包含账号密码。')}
}
function textOf(value,max,label){
 if(typeof value!=='string')throw Error(`${label}必须是简短文字，不能保存页面或输入字段对象。`)
 const text=value.normalize('NFC').trim()
 if(!text||text.length>max)throw Error(`${label}不能为空，且不能超过${max}个字符。`)
 const assignment=/(?:\b(?:password|passwd|pwd|token|api[_-]?key|secret|authorization|cookie|set-cookie|session[_-]?id|access[_-]?token|refresh[_-]?token)\b|密码|口令|令牌|密钥|会话凭据)\s*["']?\s*(?:[:=：]|(?:是|为)(?!否))\s*["']?([^\s,，;；。"'<>]+)/ig
 const credential=/\b(?:Bearer|Basic)\s+[A-Za-z0-9+\/_=-]{8,}|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/i
 const transient=/\b(?:f\d+e\d+|e\d{1,8})\b|\b(?:element[_-]?ref|target[_-]?ref|ref)\s*[:=]\s*["']?[\w-]+|\[ref\b/i
 const rawPage=/<\/?(?:html|body|head|script|input|textarea|form|button|div|span|a)(?:\s|>)|<!doctype|^\s*(?:\{\s*["']?\w+["']?\s*:|\[\s*(?:\{|["']))|\b(?:browser_fill_form|browser_snapshot)\s*[:({]/i
 const exposed=[...text.matchAll(assignment)].some(m=>!(/^(?:用户(?:自己|手动|自行)|由用户|不要|请勿|不保存|占位|示例|已隐藏|已删除|已脱敏|\*+$|\$\{|process\.env\.|your[_-]|placeholder$|redacted$)/i.test(m[1])))
 if(exposed||credential.test(text))throw Error('经验中疑似包含密码、令牌或 Cookie 凭据，请改写为不含真实值的通用步骤。')
 if(transient.test(text))throw Error('经验不能保存临时元素 ref，请改写为按钮名称、字段含义等可重新定位的描述。')
 if(rawPage.test(text))throw Error('经验不能保存原始页面、快照或输入字段，请只保留通用操作方法。')
 return text
}
function fieldsOf(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('经验内容格式不正确。')
 if(!CATEGORIES.has(input.category))throw Error('经验类别不正确，请使用约定的中文类别。')
 const title=textOf(input.title,100,'经验标题').replace(/\s+/g,' ')
 const list=(value,maxItems,maxChars,label,optional=false)=>{
  if(optional&&value===undefined)return []
  if(!Array.isArray(value)||value.length>(maxItems)||(!optional&&!value.length))throw Error(`${label}须为${optional?'0':'1'}至${maxItems}条简短文字。`)
  return value.map((item,index)=>textOf(item,maxChars,`${label}第${index+1}条`))
 }
 return {category:input.category,title,steps:list(input.steps,20,500,'操作步骤'),checks:list(input.checks,12,300,'结果检查'),pitfalls:list(input.pitfalls,12,300,'常见问题',true)}
}
function assertId(id){if(typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id))throw Error('经验编号不正确。')}
function validate(document,origin){
 if(!document||document.version!==1||document.origin!==origin||!Array.isArray(document.records)||document.records.length>MAX_RECORDS)throw Error('invalid document')
 const ids=new Set()
 for(const r of document.records){
  const fields=fieldsOf(r)
  if(r.origin!==origin||r.id!==recordId(fields.category,fields.title)||ids.has(r.id)||typeof r.needsReview!=='boolean'||typeof r.createdAt!=='string'||typeof r.updatedAt!=='string'||!Number.isFinite(Date.parse(r.createdAt))||!Number.isFinite(Date.parse(r.updatedAt)))throw Error('invalid record')
  ids.add(r.id)
 }
 return document
}

/** Local, per-origin reusable methods. Never stores page snapshots or field values.
 * All instances in this process share a lock keyed by the canonical data directory.
 * A second OS process must not write the same dataRoot concurrently. */
export class WebsiteExperienceStore{
 /** Aggregate counters only: never exposes origins, paths, titles or contents.
  * Byte capacity counts serialized UTF-8; cached strings/objects also use heap space. */
 static cacheMetrics(){return {...cache.metrics,entries:cache.entries.size,bytes:cache.bytes,maxEntries:MAX_CACHE_ENTRIES,maxBytes:MAX_CACHE_BYTES}}
 /** For diagnostics/tests; in-flight operations may subsequently populate the cache. */
 static clearCache(){cache.entries.clear();cache.bytes=0;cache.metrics=counters()}
 constructor(dataRoot){
  if(typeof dataRoot!=='string'||!dataRoot.trim())throw Error('请提供网站经验的本地数据目录。')
  this.root=resolve(dataRoot,'website-experiences')
 }
 async directory(){
  if(!this.ready)this.ready=(async()=>{await mkdir(this.root,{recursive:true,mode:0o700});return realpath(this.root)})().catch(error=>{this.ready=null;throw Error('网站经验目录无法访问。',{cause:error})})
  return this.ready
 }
 async operation(value,fn){
  const origin=originOf(value),root=await this.directory(),path=join(root,digest(origin)+'.json')
  const key=pathKey(path)
  const previous=locks.get(key)??Promise.resolve()
  const run=previous.catch(()=>{}).then(()=>fn(origin,path))
  locks.set(key,run)
  return run.finally(()=>{if(locks.get(key)===run)locks.delete(key)})
 }
 async load(origin,path){
  const key=pathKey(path);let handle,inspected=false
  try{
   const stat=await fileStat(path),stamp=signature(stat),prior=cache.entries.get(key)
   inspected=true
   if(prior&&prior.signature===stamp&&prior.document.origin===origin){
    cache.metrics.hits++;cache.entries.delete(key);cache.entries.set(key,prior)
    return clone(prior.document)
   }
   cache.metrics.misses++;invalidate(key)
   handle=await open(path,'r')
   // Never associate an opened replacement (or a symlink target) with the earlier stat.
   const opened=await handle.stat({bigint:true});validFile(opened)
   if(signature(opened)!==stamp)throw Error('file changed while opening')
   const bytes=Buffer.alloc(Number(stat.size)+1);let total=0
   while(total<bytes.length){const {bytesRead}=await handle.read(bytes,total,bytes.length-total,total);if(!bytesRead)break;total+=bytesRead}
   if(total>MAX_BYTES)throw Error('oversized')
   const document=validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,total))),origin)
   const after=await fileStat(path)
   if(signature(after)!==stamp||total!==Number(stat.size))throw Error('file changed while reading')
   cache.metrics.loads++;remember(key,{signature:stamp,bytes:total,document})
   // Mutations are always made on a detached copy, including failed writes.
   return clone(document)
  }catch(error){
   invalidate(key)
   // Do not negative-cache: a new external file must be visible on the next read.
   if(error.code==='ENOENT'&&!inspected){cache.metrics.misses++;return {version:1,origin,records:[]}}
   throw Error('网站经验文件损坏、超出限制或无法读取，已停止写入以保留原文件。',{cause:error})
  }finally{await handle?.close()}
 }
 async persist(path,document){
  const data=JSON.stringify(document,null,2)+'\n'
  if(Buffer.byteLength(data)>MAX_BYTES)throw Error('该网站经验文件已达到1MiB上限，请先删除不再使用的经验。')
  const temp=path+'.'+randomUUID()+'.tmp';let handle
  try{
   handle=await open(temp,'wx',0o600);await handle.writeFile(data,'utf8');await handle.sync();await handle.close();handle=null
   await rename(temp,path)
   invalidate(pathKey(path))
  }catch(error){throw Error('网站经验保存失败，原有记录未被替换。',{cause:error})}
  finally{await handle?.close();await unlink(temp).catch(()=>{})}
 }
 async list(origin,query=''){
  if(typeof query!=='string'||query.length>200)throw Error('检索关键词不能超过200个字符。')
  const needle=query.normalize('NFC').trim().toLocaleLowerCase()
  return this.operation(origin,async(site,path)=>{
   const document=await this.load(site,path)
   return document.records.filter(r=>!needle||[r.category,r.title,...r.steps,...r.checks,...r.pitfalls].join('\n').toLocaleLowerCase().includes(needle))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)).slice(0,6)
    .map(({id,category,title,updatedAt,needsReview})=>({id,category,title,updatedAt,needsReview}))
  })
 }
 async read(origin,id){
  assertId(id)
  return this.operation(origin,async(site,path)=>clone((await this.load(site,path)).records.find(r=>r.id===id)??null))
 }
 async save(origin,input){
  const fields=fieldsOf(input)
  return this.operation(origin,async(site,path)=>{
   const document=await this.load(site,path),id=recordId(fields.category,fields.title),index=document.records.findIndex(r=>r.id===id)
   if(index<0&&document.records.length>=MAX_RECORDS)throw Error('该网站最多保存100条经验，请先删除不再使用的经验。')
   const now=new Date().toISOString(),record={id,origin:site,...fields,createdAt:index<0?now:document.records[index].createdAt,updatedAt:now,needsReview:false}
   if(index<0)document.records.push(record);else document.records[index]=record
   await this.persist(path,document);return clone(record)
  })
 }
 async remove(origin,id){
  assertId(id)
  return this.operation(origin,async(site,path)=>{
   const document=await this.load(site,path),index=document.records.findIndex(r=>r.id===id)
   if(index<0)return false
   document.records.splice(index,1);await this.persist(path,document);return true
  })
 }
 async stale(origin,id){
  assertId(id)
  return this.operation(origin,async(site,path)=>{
   const document=await this.load(site,path),record=document.records.find(r=>r.id===id)
   if(!record)return null
   record.needsReview=true;record.updatedAt=new Date().toISOString();await this.persist(path,document);return clone(record)
  })
 }
}

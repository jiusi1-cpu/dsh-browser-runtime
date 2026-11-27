// Fixed, local UI feedback only. Never accepts model-provided JavaScript.
export async function showBrowserFeedback(targetElement) {
  const key = '__professorWorkbenchFeedback'
  if(!targetElement && window[key])return true
  const previous=window[key]?.position
  window[key]?.()
  const controller = new AbortController()
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647'
  const shadow = host.attachShadow({mode:'closed'})
  const badge = document.createElement('div')
  badge.textContent = '操控中'
  badge.style.cssText = 'position:fixed;right:16px;top:12px;padding:5px 10px;border-radius:16px;background:#245dbe;color:white;font:13px system-ui;box-shadow:0 2px 8px #0002'
  shadow.append(badge)
  const cursor=document.createElement('div')
  cursor.style.cssText='position:fixed;display:none;width:32px;height:38px;filter:drop-shadow(0 2px 3px #0006);pointer-events:none'
  cursor.innerHTML='<svg width="32" height="38" viewBox="0 0 32 38" xmlns="http://www.w3.org/2000/svg"><path d="M3 2 L3 29 L10 23 L16 35 L22 32 L16 20 L27 20 Z" fill="#246bea" stroke="white" stroke-width="2.5" stroke-linejoin="round"/></svg>'
  const outline=document.createElement('div')
  outline.style.cssText='position:fixed;display:none;border:2px solid #367af5;border-radius:5px;box-sizing:border-box;background:#367af509;pointer-events:none'
  shadow.append(outline,cursor)
  let position=previous
  let movement
  const point=(x,y)=>{position={x,y};cursor.style.display='block';cursor.style.left=x+'px';cursor.style.top=y+'px'}
  const frame=element=>{
    if(!(element instanceof Element))return
    const r=element.getBoundingClientRect()
    Object.assign(outline.style,{display:'block',left:(r.left-2)+'px',top:(r.top-2)+'px',width:(r.width+4)+'px',height:(r.height+4)+'px'})
    return r
  }
  if(targetElement instanceof Element){
    const r=frame(targetElement)
    point(r.left+r.width/2,r.top+r.height/2)
    if(previous && cursor.animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      const dx=previous.x-position.x,dy=previous.y-position.y
      const distance=Math.hypot(dx,dy)
      if(distance>2)movement=cursor.animate([
        {transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}
      ],{duration:Math.min(350,Math.max(180,distance*.4)),easing:'ease-in-out'})
    }
    badge.textContent='操控中'
  }
  if(!(targetElement instanceof Element))point(previous?.x??24,previous?.y??64)
  document.documentElement.append(host)
  const mark = (style) => {
    const element=document.createElement('div')
    element.style.cssText='position:fixed;box-sizing:border-box;pointer-events:none;'+style
    shadow.append(element)
    setTimeout(()=>element.remove(),1800)
  }
  // Only the tool result may update this indicator, never user mouse/input events.
  const cleanup=()=>{movement?.cancel();controller.abort();host.remove();if(window[key]===cleanup)delete window[key]}
  Object.defineProperty(cleanup,'position',{get:()=>position})
  cleanup.finish=(success,action)=>{
    badge.textContent='操控中'
    if(targetElement instanceof Element && targetElement.isConnected){
      const r=frame(targetElement)
      const x=r.left+r.width/2,y=r.top+r.height/2
      point(x,y)
      if(success&&action==='browser_click')mark(`left:${x-15}px;top:${y-15}px;width:30px;height:30px;border:3px solid #367af5;border-radius:50%;background:#367af526;box-shadow:0 0 0 6px #367af51a`)
    }
  }
  window[key]=cleanup
  if(movement)await movement.finished.catch(()=>{})
  return true
}

export function hideBrowserFeedback(success = true, action = 'browser_click') {
  // Keep the last AI position until the next operation or page navigation.
  window.__professorWorkbenchFeedback?.finish(success,action)
  return true
}

const actions=new Set(['browser_click','browser_type','browser_fill_form','browser_press_key','browser_select_option','browser_hover','browser_drag'])
export function withBrowserFeedback(client, cleanup) {
  const call=client.callTool.bind(client)
  const close=client.close?.bind(client)
  let used=false,ready=false,lastRefresh=0,retryAfter=0,lastNotice=0
  if(close)client.close=async()=>{
    const result=used && cleanup ? await cleanup().catch(()=>({unconfirmed:true})) : undefined
    await close()
    return result
  }
  client.callTool=async (request, schema, options) => {
    if(!request.name.startsWith('browser_'))return call(request,schema,options)
    options?.signal?.throwIfAborted()
    // MCP's evaluate lazily opens a page. Never draw a new indicator after a
    // close, including when the just-closed page was the last one.
    if(request.name==='browser_tabs'&&request.arguments?.action==='close')return call(request,schema,options)
    if(!used&&cleanup&&request.name==='browser_tabs'&&request.arguments?.action==='new'){
      used=true
      const initial=await call({name:'browser_tabs',arguments:{action:'list'}},undefined,options)
      if(initial.isError)return initial
      ready=true
    }
    used=true
    let visible=false
    const target=request.arguments?.target??request.arguments?.startTarget??request.arguments?.fields?.[0]?.target
    const feedbackArgs={function:showBrowserFeedback.toString(),...(target?{target}:{})}
    const refreshPage=['browser_navigate','browser_navigate_back','browser_tabs'].includes(request.name)
    if(refreshPage)retryAfter=0
    // Decorative calls have a short deadline. The real first action must own
    // connection approval instead of a one-second feedback call starting it.
    const showBefore=ready&&actions.has(request.name)&&Date.now()>=retryAfter
    if(showBefore)try {
      const feedback=await call({name:'browser_evaluate',arguments:feedbackArgs},undefined,{...options,timeout:1000})
      visible=!feedback.isError
      if(!visible)retryAfter=Date.now()+5000
    }catch {retryAfter=Date.now()+5000;options?.signal?.throwIfAborted()}
    let succeeded=false
    try {
      options?.signal?.throwIfAborted()
      const result=await call(request,schema,options)
      succeeded=!result.isError
      if(succeeded)ready=true
      if(showBefore&&!visible&&Date.now()-lastNotice>5000){result.content=[...(result.content??[]),{type:'text',text:'本次页面不支持操作提示层；请以页面实际结果为准。'}];lastNotice=Date.now()}
      return result
    }finally {
      if(ready&&!options?.signal?.aborted&&Date.now()>=retryAfter&&(actions.has(request.name)||refreshPage||Date.now()-lastRefresh>1500)){
        try{
          const feedback=await call({name:'browser_evaluate',arguments:{function:`async () => { await (${showBrowserFeedback.toString()})(); return (${hideBrowserFeedback.toString()})(${succeeded}, ${JSON.stringify(request.name)}); }`}},undefined,{...options,timeout:1000})
          if(feedback.isError)retryAfter=Date.now()+5000;else lastRefresh=Date.now()
        }catch{retryAfter=Date.now()+5000}
      }
    }
  }
  return client
}

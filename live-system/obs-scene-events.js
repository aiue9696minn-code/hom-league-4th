// Capture OBS events before the live modules initialize, and hold the initial
// frame until the entrance animation starts. Opt-in only on full-screen scenes.
(function(){
  const state={active:null,visible:null};
  const subscribers=new Set();
  const enabled=()=>state.active===true&&state.visible!==false;
  const root=document.documentElement;
  const guarded=!!window.obsstudio&&new URLSearchParams(location.search).get("trigger")!=="load"&&
    document.currentScript?.hasAttribute("data-preintro");
  let timeout=null,observer=null;
  const entrance=()=>document.querySelector("#canvas.intro,#scene.intro,#studio.on-air");
  function release(){
    root.removeAttribute("data-obs-preintro");
    if(timeout!==null){clearTimeout(timeout);timeout=null;}
    if(observer){observer.disconnect();observer=null;}
  }
  function arm(){
    if(!guarded)return;
    release();
    root.setAttribute("data-obs-preintro","");
  }
  function watchEntrance(){
    if(!guarded)return;
    if(entrance()||window.matchMedia("(prefers-reduced-motion: reduce)").matches){release();return;}
    observer=new MutationObserver(()=>{
      if(enabled()&&entrance())release();
    });
    observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:["class"]});
    // If no card/result exists, reveal the legitimate empty/status view instead
    // of leaving an indefinite blank cover.
    timeout=setTimeout(()=>{if(enabled())release();},3500);
  }
  if(guarded){
    const style=document.createElement("style");
    style.textContent=`html[data-obs-preintro] body::after{
      content:"";position:fixed;inset:0;z-index:2147483647;pointer-events:none;
      background:radial-gradient(ellipse at 50% 45%,#102d49 0,#071421 49%,#030911 85%);
    }
    html[data-obs-preintro] body:has(#canvas.intro,#scene.intro,#studio.on-air)::after{display:none}`;
    document.head.append(style);arm();
  }
  function update(key,event){
    const value=typeof event.detail==="boolean"?event.detail:event.detail?.[key];
    if(typeof value!=="boolean"||state[key]===value)return;
    const before=enabled();
    state[key]=value;
    const after=enabled();
    if(before===after)return;
    if(!after)arm();
    for(const listener of subscribers)listener(after);
    if(after)watchEntrance();
  }
  window.addEventListener("obsSourceActiveChanged",event=>update("active",event));
  window.addEventListener("obsSourceVisibleChanged",event=>update("visible",event));
  window.homObsLifecycle=Object.freeze({
    isOnAir:enabled,
    subscribe(listener){subscribers.add(listener);return ()=>subscribers.delete(listener);}
  });
})();

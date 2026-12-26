// Capture OBS Browser Source events before modules and live data finish loading.
// Active = program output, not merely a visible preview.
(function(){
  const state={active:null,visible:null};
  const subscribers=new Set();
  const enabled=()=>state.active===true&&state.visible!==false;
  function update(key,event){
    const value=typeof event.detail==="boolean"?event.detail:event.detail?.[key];
    if(typeof value!=="boolean"||state[key]===value)return;
    const before=enabled();
    state[key]=value;
    const after=enabled();
    if(before!==after)for(const listener of subscribers)listener(after);
  }
  window.addEventListener("obsSourceActiveChanged",event=>update("active",event));
  window.addEventListener("obsSourceVisibleChanged",event=>update("visible",event));
  window.homObsLifecycle=Object.freeze({
    isOnAir:enabled,
    hasActiveEvent:()=>state.active!==null,
    isVisible:()=>state.visible!==false&&!document.hidden,
    subscribe(listener){subscribers.add(listener);return ()=>subscribers.delete(listener);}
  });
})();


// Start the visual only once the existing cue actually begins. A stalled
// decoder must not start a late, out-of-sync sound after the visual fallback.
export async function playAligned(audio,{isCurrent=()=>true,timeout=800}={}){
 let timer;
 try{
  const started=await Promise.race([Promise.resolve(audio.play()).then(()=>true,()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeout)})]);
  if(!isCurrent())return false;
  if(!started){audio.pause();return false;}
  return true;
 }catch{return false;}finally{clearTimeout(timer);}
}

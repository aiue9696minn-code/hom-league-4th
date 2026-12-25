import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {SEASON3_REGULAR_URL,readSeason3Regular} from "./standings-engine.js?v=2";
import {SEASON3_HAND_URL,buildRegularLive} from "./season3-live-regular.js?v=2";
export const PUBLIC_DB="https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app";
export async function readPublic(url,asText=false){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{const r=await fetch(url,{cache:"no-store",signal:controller.signal});if(!r.ok)throw Error("HTTP "+r.status);return asText?await r.text():await r.json();}
  finally{clearTimeout(timer);}
}
export async function readRegularLive(){
  const [m,h]=await Promise.allSettled([readPublic(SEASON3_REGULAR_URL,true),readPublic(SEASON3_HAND_URL,true)]);
  if(m.status!=="fulfilled")throw m.reason;
  try{return buildRegularLive(m.value,h.status==="fulfilled"?h.value:null);}
  catch(e){return {...readSeason3Regular(m.value),regularMeta:{partialHandData:true,provisional:true,detailUnavailable:true},regularError:e.message};}
}
// REST fallback remains active only when the SDK listener has not delivered.
export function startPublicFeed({keys=["schedule","results","settings"],onData,onError}={}){
  const live=new Set(),paths={schedule:statsPath("schedule"),results:statsPath("officialMatches"),settings:statsPath("competitionSettings"),portraits:"statistics/playerPortraits"};
  let stopped=false,unsub=()=>{},busy=false;
  async function refresh(){
    if(busy||stopped)return;
    busy=true;
    await Promise.all(keys.filter(key=>!live.has(key)).map(async key=>{
      try{const v=await readPublic(PUBLIC_DB+"/"+paths[key]+".json");if(!stopped&&!live.has(key))onData(key,key==="settings"?v||{}:Object.values(v||{}),false);}
      catch(e){if(!stopped&&!live.has(key))onError?.(key,e);}
    }));
    busy=false;
  }
  import("./public-stats-firebase.js?v=4").then(({watchPublicStats})=>{
    if(stopped)return;
    unsub=watchPublicStats((key,v)=>{live.add(key);onData(key,v,true);},(key,e)=>{live.delete(key);onError?.(key,e);refresh();},keys);
  }).catch(()=>{});
  refresh();
  const timer=setInterval(refresh,15000);
  return {refresh,stop(){stopped=true;clearInterval(timer);unsub();}};
}

import {db,auth} from "./firebase-config.js";
import {ref,onValue,set,serverTimestamp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import {normalizeDisplaySettings,settingsPath,shouldFollowDisplaySettings,displaySettingsURL} from "./obs-display-settings-core.js?v=1";
const rehearsal=new URLSearchParams(location.search).get("rehearsal")==="1";
export function watchDisplaySettings(callback,onError){
 return onValue(ref(db,settingsPath(rehearsal)),snapshot=>{
  const raw=snapshot.val();
  callback(normalizeDisplaySettings(raw,rehearsal),raw===null);
 },onError);
}
export async function saveDisplaySettings(input){
 if(!auth.currentUser)throw Error("運営ログインが必要です");
 const settings=normalizeDisplaySettings(input,rehearsal);
 if(!settings)throw Error("シーズン・ステージが不正です");
 await set(ref(db,settingsPath(rehearsal)),{...settings,updatedAt:serverTimestamp()});
}
// Apply before the renderer reads location.search. Later changes reload only this
// browser source. The original URL remains a safe fallback if the read fails.
export async function applyBroadcastDisplaySettings(){
 if(!shouldFollowDisplaySettings(location.search,!!window.obsstudio))return;
 await new Promise(resolve=>{
  let started=false;
  const finish=()=>{if(!started){started=true;clearTimeout(timer);resolve()}};
  const timer=setTimeout(finish,3000);
  try{
   watchDisplaySettings(settings=>{
    if(!settings){finish();return}
    const next=displaySettingsURL(location.href,settings);
    if(next!==location.href){
     if(!started){
      try{history.replaceState(history.state,"",next)}catch{location.replace(next)}
     }else location.replace(next);
    }
    finish();
   },()=>finish());
  }catch{finish()}
 });
}

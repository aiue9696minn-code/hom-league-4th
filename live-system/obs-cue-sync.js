import {db,auth} from "./firebase-config.js";
import {ref,set,onValue,serverTimestamp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import {cuePath,cueTable,normalizeCue,createCueReceiver} from "./obs-cue-scope.js?v=1";
export async function sendObsCue(input){
 if(!auth.currentUser)throw Error("ログインが必要です");
 const command=normalizeCue(input),id=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 await set(ref(db,cuePath(command.target,command.table)),{...command,id,issuedAt:serverTimestamp()});
 return id;
}
export function watchObsCue({target,table="A",context,onCue,onError}){
 const q=new URLSearchParams(location.search);
 // Do not let public preview pages or sample-data demos receive live commands.
 if(q.get("demo")==="1"||(!window.obsstudio&&q.get("remote")!=="1"))return ()=>{};
 const life=window.homObsLifecycle;
 let offset=0;let connected=false;
 const offConnection=onValue(ref(db,".info/connected"),s=>{connected=s.val()===true;},()=>{});
 const offClock=onValue(ref(db,".info/serverTimeOffset"),s=>{const n=s.val();if(typeof n==="number"&&Number.isFinite(n))offset=n;},()=>{});
 const receive=createCueReceiver({
   expected:()=>{const current=context();return current?{...current,target,table:cueTable(target,table)}:null},
   isActive:()=>connected&&(window.obsstudio?!!life&&life.isOnAir():!document.hidden),
   now:()=>Date.now()+offset,onCue:command=>{try{onCue(command)}catch(e){onError?.(e)}}
 });
 const off=onValue(ref(db,cuePath(target,table)),s=>receive(s.val()),e=>onError?.(e));
 return ()=>{off();offClock();offConnection()};
}

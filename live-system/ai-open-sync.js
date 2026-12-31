// A confirmed AI candidate is shared independently of results. One key per
// table + match + hand keeps delayed packets from affecting the next hand.
import { db, auth } from "./firebase-config.js";
import {ref,onValue,update} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import {statsPath} from "./data-scope.js?v=1";
export function openScopeKey(scope){
 const bytes=new TextEncoder().encode(scope);
 const key=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 if(!key||key.length>700)throw Error("試合IDが長すぎます");
 return key;
}
function path(table,scope){
 if(!auth.currentUser||!["A","B"].includes(table)||!scope)throw Error("AI共有への接続待ち");
 return ref(db,statsPath("aiOpen")+"/"+table+"/"+openScopeKey(scope));
}
export function watchAiOpen(table,scope,onData,onError){
 return onValue(path(table,scope),snap=>onData(snap.val()||{}),onError);
}
export function publishAiOpen(table,scope,indices){
 const fields={};
 for(const i of indices)if(Number.isInteger(i)&&i>=0&&i<4)fields["flags/s"+i]=true;
 if(!Object.keys(fields).length)return Promise.resolve();
 return update(path(table,scope),fields);
}
export function publishAiOverride(table,scope,i){
 if(!Number.isInteger(i)||i<0||i>3)throw Error("選手指定が不正です");
 return update(path(table,scope),{["overrides/s"+i]:true});
}
export function mergeSharedOpen(packet,players){
 const flags=new Set(),overrides=new Set();
 players.forEach((p,i)=>{
  const id=String(p.id);
  if(packet?.flags?.["s"+i]===true&&!p.riichi)flags.add(id);
  if(packet?.overrides?.["s"+i]===true)overrides.add(id);
 });
 return {flags,overrides};
}

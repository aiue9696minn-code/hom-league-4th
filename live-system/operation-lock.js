// Cooperative RTDB mutex. Never automatically expire a pending write.
import {db,auth} from "./firebase-config.js";
import {ref,get,onValue,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import {REHEARSAL} from "./data-scope.js?v=1";
let connected=false,offset=0;
onValue(ref(db,".info/connected"),s=>{connected=s.val()===true});
onValue(ref(db,".info/serverTimeOffset"),s=>{if(Number.isFinite(s.val()))offset=s.val()});
const lockRef=scope=>ref(db,"activeMatches/_operationLocks/"+(scope==="master"?"master":REHEARSAL?"rehearsal":"official"));
const isTable=scope=>scope==="A"||scope==="B";
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const owns=(current,scope,token)=>isTable(scope)?current?.tables?.[scope]?.token===token:current?.token===token;
const blocks=(current,scope)=>current!=null&&(!isTable(scope)||!!current.token||!current.tables||!!current.tables[scope]);
// The Web SDK may invoke a transaction first with an empty local cache.
// Return an unchanged value instead of aborting before the server compares it.
// A global operation uses the old token format to remain compatible with old tabs.
// A table operation shares the same parent transaction but holds only its table slot.
function acquire(current,scope,entry){
 if(!isTable(scope))return current==null?entry:current;
 if(current==null)return {tables:{[scope]:entry}};
 if(current.token||!current.tables||current.tables[scope])return current;
 return {tables:{...current.tables,[scope]:entry}};
}
function release(current,scope,token){
 if(!isTable(scope))return current?.token===token?null:current??null;
 if(current?.tables?.[scope]?.token!==token)return current??null;
 const tables={...current.tables};delete tables[scope];
 return Object.keys(tables).length?{tables}:null;
}
export async function withOperationLock(operation,scope="match"){
 const uid=auth.currentUser?.uid;if(!uid||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),token=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 const deadline=Date.now()+3500;
 let result;
 do{
  if(auth.currentUser?.uid!==uid||!connected)throw Error("接続状態が変更されました");
  await get(key);
  result=await runTransaction(key,current=>acquire(current,scope,{token,createdAt:serverTimestamp()}),{applyLocally:false});
  if(result.committed&&owns(result.snapshot.val(),scope,token))break;
  if(Date.now()>=deadline)throw Error((isTable(scope)?scope+"卓または全体":"別の運営画面")+"が操作中です。処理完了後に再取得してください");
  await pause(250);
 }while(true);
 try{
  if(auth.currentUser?.uid!==uid||!connected)throw Error("接続状態が変更されました");
  return await operation();
 }finally{
  await runTransaction(key,current=>release(current,scope,token),{applyLocally:false}).catch(()=>{});
 }
}
export async function recoverOperationLock(scope="match"){
 if(!auth.currentUser||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),current=(await get(key)).val();
 const actualScope=current?.token?"match":scope;
 const held=current?.token?current:isTable(scope)?current?.tables?.[scope]:null;
 if(!held)return false;
 if(!Number.isFinite(held.createdAt)||Date.now()+offset-held.createdAt<120000)throw Error("操作開始から2分以内です。処理完了を待ってください");
 if(!confirm((isTable(actualScope)?actualScope+"卓":"全体")+"の保存処理が停止していることを全ての運営端末で確認しましたか？\n処理中の端末がある場合は解除しないでください。"))return false;
 const result=await runTransaction(key,v=>release(v,actualScope,held.token),{applyLocally:false});
 if(!result.committed||blocks(result.snapshot.val(),actualScope))throw Error("操作状態が変わりました。再取得してください");
 return true;
}

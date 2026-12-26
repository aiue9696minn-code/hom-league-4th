// Cooperative RTDB mutex. Never automatically expire a pending write.
import {db,auth} from "./firebase-config.js";
import {ref,child,get,onValue,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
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

// Pin the server location during the transaction. A one-shot get() alone can
// leave a later transaction with an empty local cache.
async function pin(key){
 let unsubscribe,timer;
 try{
  await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error("操作ロックの同期がタイムアウトしました")),5000);
   unsubscribe=onValue(key,()=>resolve(),reject);
  });
  return unsubscribe;
 }catch(error){unsubscribe?.();throw error}
 finally{clearTimeout(timer)}
}
// Release the exact slot, rather than replacing the entire parent map.
// This keeps the other table's locks untouched and never deletes a new token.
async function releaseConfirmed(key,scope,token){
 const target=isTable(scope)?child(key,"tables/"+scope):key;
 const unpin=await pin(target);
 try{
  for(let attempt=0;attempt<5;attempt++){
   if(!connected)throw Error("接続状態が変更されました");
   await get(target);
   await runTransaction(target,v=>v?.token===token?null:v??null,{applyLocally:false});
   const after=(await get(target)).val();
   if(!connected)throw Error("接続状態が変更されました");
   if(after?.token!==token)return;
   await pause(150);
  }
  throw Error("操作ロックがFirebaseに残っています");
 }finally{unpin?.()}
}
export async function withOperationLock(operation,scope="match"){
 const uid=auth.currentUser?.uid;if(!uid||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),token=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 const unpin=await pin(key);
 try{
 const deadline=Date.now()+15000;
 let result;
 do{
  if(auth.currentUser?.uid!==uid||!connected)throw Error("接続状態が変更されました");
  await get(key);
  result=await runTransaction(key,current=>acquire(current,scope,{token,createdAt:serverTimestamp()}),{applyLocally:false});
  if(result.committed&&owns(result.snapshot.val(),scope,token))break;
  if(Date.now()>=deadline)throw Error((isTable(scope)?scope+"卓または全体":"別の運営画面")+"が操作中です。処理完了後に再取得してください");
  await pause(160+Math.floor(Math.random()*240));
 }while(true);
 let completed=false;
 try{
  if(auth.currentUser?.uid!==uid||!connected)throw Error("接続状態が変更されました");
  const result=await operation();completed=true;return result;
 }finally{
  try{await releaseConfirmed(key,scope,token)}
  catch(error){
   console.warn("Operation lock release failed",error);
   if(completed)throw Error("処理は保存済みですが操作ロックの解除に失敗しました。再入力せず最新状態を再取得してください："+error.message);
  }
 }
 }finally{unpin?.()}
}
export async function recoverOperationLock(scope="match"){
 if(!auth.currentUser||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),unpin=await pin(key);
 try{
 const current=(await get(key)).val();
 const actualScope=current?.token?"match":scope;
 const held=current?.token?current:isTable(scope)?current?.tables?.[scope]:null;
 if(!held)return false;
 if(!Number.isFinite(held.createdAt)||Date.now()+offset-held.createdAt<120000)throw Error("操作開始から2分以内です。処理完了を待ってください");
 if(!confirm((isTable(actualScope)?actualScope+"卓":"全体")+"の保存処理が停止していることを全ての運営端末で確認しましたか？\n処理中の端末がある場合は解除しないでください。"))return false;
 await releaseConfirmed(key,actualScope,held.token);
 const after=(await get(key)).val();
 if(blocks(after,actualScope))throw Error("操作状態が変わりました。再取得してください");
 return true;
 }finally{unpin?.()}
}


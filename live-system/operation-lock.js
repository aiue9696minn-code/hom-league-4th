// Cooperative RTDB mutex. Never automatically expire a pending write.
import {db,auth} from "./firebase-config.js";
import {ref,get,onValue,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import {REHEARSAL} from "./data-scope.js?v=1";
let connected=false,offset=0;
onValue(ref(db,".info/connected"),s=>{connected=s.val()===true});
onValue(ref(db,".info/serverTimeOffset"),s=>{if(Number.isFinite(s.val()))offset=s.val()});
const lockRef=(scope)=>ref(db,"activeMatches/_operationLocks/"+(scope==="master"?"master":REHEARSAL?"rehearsal":"official"));
export async function withOperationLock(operation,scope="match"){
 const uid=auth.currentUser?.uid;if(!uid||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),token=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 await get(key);
 const result=await runTransaction(key,current=>current==null?{token,createdAt:serverTimestamp()}:undefined,{applyLocally:false});
 if(!result.committed)throw Error("別の運営画面が操作中です。少し待ってから最新状態を取得してください");
 try{
  if(auth.currentUser?.uid!==uid||!connected)throw Error("接続状態が変更されました");
  return await operation();
 }finally{
  // Do not release another client's lock; hold until the operation has settled.
  await runTransaction(key,current=>current?.token===token?null:undefined,{applyLocally:false}).catch(()=>{});
 }
}
export async function recoverOperationLock(scope="match"){
 if(!auth.currentUser||!connected)throw Error("接続・ログイン状態を確認してください");
 const key=lockRef(scope),current=(await get(key)).val();
 if(!current)return false;
 if(!Number.isFinite(current.createdAt)||Date.now()+offset-current.createdAt<120000)throw Error("操作開始から2分以内です。処理完了を待ってください");
 if(!confirm("全ての運営端末で保存処理が停止していることを確認しましたか？\n処理中の端末がある場合は解除しないでください。"))return false;
 const result=await runTransaction(key,v=>v?.token===current.token?null:undefined,{applyLocally:false});
 if(!result.committed)throw Error("操作状態が変わりました。再取得してください");
 return true;
}

import {allLastConditions,readConditionBaseline} from "./match-conditions.js";
import {summarizeRoles,verifiedWindKey,replayWindSelection,selectReplayRoles} from "./replay-yaku.js";
import {rehearsalMetadataURL,normalizeMetadata,mapMetadata,linkedWaitStatus,roundIdentity,orderByPlayer} from "./rehearsal-metadata.js";
import {buildRehearsal,createRehearsalStabilizer} from "./rehearsal.js";
import {inferSeat,POSITIONS,SEATS,nextDora} from "./analysis.js";
import {importObserverData} from "./observer-data.js";
import {convertKansen} from "./kansen-data.js";
import {MELD_LABELS,MELD_TILE_TYPES} from "./observed-tiles.js";
const $=id=>document.getElementById(id),canvas=$("canvas"),ctx=canvas.getContext("2d"),video=$("video");
let stream=null,generation=0,timer=null,controller=null,lastFrame=null,lastResult=null,feed=null,lastQuickRetry=0;
let rehearsal=null,rehearsalSeq=0,rehearsalData=null,lastRecognitionAt=0,recognitionFailed=false;
const stabilizer=createRehearsalStabilizer();
const settings=Array.from({length:4},(_,i)=>{
 const wrap=document.createElement("div");wrap.className="mock-person";
 const label=document.createElement("strong");label.textContent=POSITIONS[i];
 const input=(placeholder,type="text")=>{const n=document.createElement("input");n.placeholder=placeholder;n.type=type;n.setAttribute("aria-label",POSITIONS[i]+" "+placeholder);if(type==="text")n.maxLength=80;else{n.min=-200000;n.max=200000;n.step=100;}wrap.append(n);return n;};
 wrap.append(label);const team=input("チーム名"),name=input("選手名"),score=input("持ち点","number");
 const roleLabel=document.createElement("label"),noYaku=document.createElement("input");noYaku.type="checkbox";noYaku.disabled=true;noYaku.style.width="auto";roleLabel.append(noYaku,document.createTextNode(" 役なし聴牌（確認済み）"));wrap.append(roleLabel);
 const roleStatus=document.createElement("small");roleStatus.className="muted";roleStatus.textContent="役判定待ち";wrap.append(roleStatus);
 $("mockPlayers").append(wrap);return {team,name,score,noYaku,roleStatus,roleKey:null};
});
let metaSession=null,meta=null,metaTimer=null,metaController=null,metaMatchKey=null;
let dataScope=null;
let baselineKey=null,baseline=null,conditionCache=null;
function metadataConditions(linked){
 if(linked?.round!=="南4局"){ $("conditionStatus").textContent="オーラス条件：南4局待ち";return []; }
 try{
 const key=JSON.stringify([linked.key,linked.honba,linked.kyotaku,linked.players.map(p=>p.score),baseline]);
 if(conditionCache?.key!==key)conditionCache={key,rows:allLastConditions({players:linked.players,honba:linked.honba,kyotaku:linked.kyotaku,teamTotals:baseline})};
 $("conditionStatus").textContent="オーラス条件："+conditionCache.rows.length+"人分"+(baseline?"（チーム成績取得済み）":"（チーム成績待ち）");
 return conditionCache.rows;
 }catch(e){ $("conditionStatus").textContent="オーラス条件の計算に失敗："+e.message;return [];}
}
const currentScope=()=>metaSession?JSON.stringify([roundIdentity(meta),$("metadataBottom").value]):null;
function invalidateRound(){stabilizer.reset();rehearsalData=null;dataScope=null;}
function refreshMetadataUI(){
 const select=$("metadataBottom"),selected=select.value;
 select.replaceChildren(new Option("自動：現在の親が下側","dealer"));
 if(meta)for(const p of meta.players)select.add(new Option(p.name+(p.team?" / "+p.team:""),p.id));
 if(meta?.players.some(p=>p.id===selected))select.value=selected;else select.value="dealer";
 select.disabled=!meta;
}
function stopMetadata(){
 metaSession=null;clearTimeout(metaTimer);metaController?.abort();metaController=null;
 meta=null;metaMatchKey=null;baselineKey=null;baseline=null;conditionCache=null;refreshMetadataUI();
 $("metadataToggle").textContent="模擬運営データを連携";$("metadataStatus").textContent="手動設定を使用";
}
async function pollMetadata(session){
 if(metaSession!==session||rehearsal!==session.rehearsal)return;
 const ctrl=new AbortController();metaController=ctrl;
 const timeout=setTimeout(()=>ctrl.abort(),6000);
 const before=JSON.stringify(meta),beforeScope=currentScope();
 try{
  const r=await fetch(rehearsalMetadataURL(session.rehearsal.table),{method:"GET",cache:"no-store",credentials:"omit",signal:ctrl.signal,referrerPolicy:"no-referrer"});
  if(!r.ok)throw Error(r.status===401||r.status===403?"読み取り権限なし":"通信エラー");
  const next=normalizeMetadata(await r.json(),session.rehearsal.table);
  if(metaSession!==session)return;
  const changed=metaMatchKey!==next?.key;
  if(changed){$("metadataBottom").value="";metaMatchKey=next?.key??null;}
  meta=next;
  if(next?.round==="南4局"&&baselineKey!==roundIdentity(next)){
   const key=baselineKey=roundIdentity(next);baseline=null;conditionCache=null;
   readConditionBaseline(next,true).then(value=>{if(metaSession===session&&baselineKey===key){baseline=value;conditionCache=null;sendRehearsal(rehearsalData);}});
  }
  // Do not reset the dropdown every poll; dealer rotations keep player IDs.
  if(changed||$("metadataBottom").disabled!==!meta)refreshMetadataUI();
  $("metadataStatus").textContent=!meta?"模擬運営データ待ち":mapMetadata(meta,$("metadataBottom").value)?"模擬運営データ連携中":"画面下側の選手を選択してください";
 }catch(e){
  if(metaSession!==session)return;
  meta=null;metaMatchKey=null;refreshMetadataUI();
  $("metadataStatus").textContent="取得できません（"+(e.name==="AbortError"?"タイムアウト":e.message)+"）";
 }finally{
  clearTimeout(timeout);
  if(metaSession===session){
   metaController=null;if(beforeScope!==currentScope())invalidateRound();if(before!==JSON.stringify(meta))sendRehearsal(rehearsalData);
   metaTimer=setTimeout(()=>pollMetadata(session),1000);
  }
 }
}
$("metadataToggle").onclick=()=>{
 if(metaSession){stopMetadata();invalidateRound();sendRehearsal(rehearsalData);return;}
 if(!rehearsal){$("metadataStatus").textContent="先に牌譜を模擬画面に反映してください";return;}
 if(!confirm(rehearsal.table+"卓の模擬運営データのみ読み取ります。牌譜と同じ選手・局で検証してください。場風・座風は運営データから取得します（ドラ入力不要）。牌譜を別の局に移動した場合は運営も同期するか牌譜の風を指定してください。"))return;
 metaSession={rehearsal};$("metadataToggle").textContent="運営データ連携を停止";
 $("metadataStatus").textContent="接続中…";pollMetadata(metaSession);
};
$("metadataBottom").onchange=()=>{
 invalidateRound();
 $("metadataStatus").textContent=mapMetadata(meta,$("metadataBottom").value)?"模擬運営データ連携中":"画面下側の選手を選択してください";
 sendRehearsal(rehearsalData);
};
function roleKey(i,data,linked){
 const p=data?.players?.[i],tiles=lastResult?.tiles;
 if(!p||p.state!=="ready"||!p.waits.length||p.waitHeld||data.roundPending||recognitionFailed||!Array.isArray(tiles)||linked?.players[i]?.riichi&&!p.melds.some(g=>g.type!=="ankan"))return null;
 const hand=tiles.filter(r=>r.place===SEATS[i]+"の手牌"||r.place===SEATS[i]+"の鳴き");
 if(!hand.length||hand.some(r=>!r.tile||Number(r.p)<.8))return null;
 return JSON.stringify([rehearsal?.id,data.epoch,linked?.key,linked?.round,linked?.honba,linked?.players[i]?.id,p.waits.map(w=>w.id),p.melds,hand.map(r=>[r.place,r.tile]).sort()]);
}
function syncRole(i,data,linked){
 const f=settings[i],key=roleKey(i,data,linked);
 if(!key||f.roleKey!==key){f.noYaku.checked=false;f.roleKey=null;}
 f.noYaku.disabled=!key;
 return !!key&&f.noYaku.checked;
}
for(let i=0;i<settings.length;i++)settings[i].noYaku.addEventListener("input",()=>{
 const linked=metaSession?mapMetadata(meta,$("metadataBottom").value):null;
 settings[i].roleKey=settings[i].noYaku.checked?roleKey(i,rehearsalData,linked):null;
 if(!settings[i].roleKey)settings[i].noYaku.checked=false;
});
// Explicitly selected replay winds are scoped to the current recognized round.
let contextEpoch=null;
const WIND_NAMES=["東","南","西","北"];
function replayWindContext(data,linked){
 const key=JSON.stringify([data?.epoch,linked?.key,linked?.round,linked?.honba]);
 if(contextEpoch!==key){contextEpoch=key;$("replayRoundWind").value="";$("replayBottomWind").value="";}
 const round=$("replayRoundWind").value,bottom=$("replayBottomWind").value;
 return ["東","南"].includes(round)&&WIND_NAMES.includes(bottom)?{round,bottom}:null;
}
for(const id of ["replayRoundWind","replayBottomWind"])$(id).addEventListener("change",()=>{if(rehearsal&&rehearsalData)sendRehearsal(rehearsalData);});
function presentation(data){
 const linked=metaSession?mapMetadata(meta,$("metadataBottom").value):null;
 // Finished match scores are authoritative even if recognition is paused,
 // absent, or looking at a different replay frame. No old waits/melds.
 if(linked&&(linked.round==="試合終了"||!data||dataScope!==currentScope())){
  return {epoch:data?.epoch??0,countsReady:false,countsHeld:false,doraHeld:false,dora:[],stale:false,roundPending:linked.round!=="試合終了",
   metadata:{key:linked.key,round:linked.round,honba:linked.honba,sticks:linked.sticks,kyotaku:linked.kyotaku,event:linked.event,conditions:metadataConditions(linked)},metadataPending:false,
   players:orderByPlayer(linked.players.map(m=>({id:m.id,team:m.team,teamColor:m.teamColor,name:m.name,score:m.score,seat:m.seat,state:"hold",held:false,waitHeld:false,waits:[],melds:[],riichi:false,open:false,furiten:"unknown",yakuStatus:"unknown"})),linked)};
 }
 if(!data||metaSession&&!linked){settings.forEach(f=>{f.roleStatus.textContent="役判定待ち";f.noYaku.checked=false;f.noYaku.disabled=true;f.roleKey=null;});return null;}
 const stale=recognitionFailed||!!(stream&&!$("paused").checked&&Date.now()-lastRecognitionAt>15000);
 const windKey=!data.doraHeld&&!data.roundPending?verifiedWindKey(linked,data.dora):null;
 const manualWinds=replayWindContext(data,linked);
 const operatorWinds=!data.roundPending?replayWindSelection(linked,null,0):null;
 $("windStatus").textContent=manualWinds?"牌譜指定の風を使用":operatorWinds?
 "運営の場風・座風を使用（ドラ入力不要）"+(linked.doraIndicators?.length&&!windKey?" ／ ドラ手動値と認識が未一致・局を確認":""):
 "風牌の役は保留（運営連携または牌譜の風を指定）";
 return {...data,stale,recognizedAt:lastRecognitionAt,metadata:linked?{key:linked.key,round:linked.round,honba:linked.honba,sticks:linked.sticks,kyotaku:linked.kyotaku,event:linked.event,conditions:metadataConditions(linked)}:null,metadataPending:!!metaSession&&!linked,players:orderByPlayer(data.players.map((p,i)=>{
  const override=syncRole(i,data,linked);
  const {autoRoles,...display}=p;
  const m=linked?.players[i],status=m?linkedWaitStatus(p,m):{furiten:p.furiten??"unknown",yakuStatus:"unknown"};
  const auto=!stale&&!data.roundPending?autoRoles:null;
  const wind=!data.roundPending?replayWindSelection(linked,manualWinds,i):null;
  const roles=selectReplayRoles(auto,wind);
  let waits=p.waits.map(w=>({...w,role:roles?.[w.id]??"unknown"}));
  const confirmedRiichi=!!m?.riichi&&!p.melds.some(g=>g.type!=="ankan");
  if(confirmedRiichi)waits=waits.map(w=>({...w,role:"yes"}));
  else if(override||status.yakuStatus==="no")waits=waits.map(w=>({...w,role:"no"}));
  // A verified replay result is independent of the furiten flag. A linked
  // yes status cannot erase an independently established no-yaku tile.
  const summary=summarizeRoles(waits);
  const yakuStatus=confirmedRiichi&&waits.length?"yes":override||status.yakuStatus==="no"?"no":summary!=="unknown"?summary:status.yakuStatus==="yes"&&waits.every(w=>w.role==="unknown")?"yes":"unknown";
  settings[i].roleStatus.textContent=!waits.length?"役判定待ち":p.waitHeld||stale?"役判定保留":(wind?wind.roundWind+"場・"+wind.seatWind+"家 ／ ":"")+waits.map(w=>label(w.id)+":"+(w.role==="yes"?"役あり":w.role==="no"?"役なし":"保留")).join("・");
  const annotated={...display,waits,furiten:status.furiten,yakuStatus};
  if(m)return {...annotated,id:m.id,team:m.team,teamColor:m.teamColor,name:m.name,score:m.score,seat:m.seat,riichi:confirmedRiichi,open:m.open};
  if(metaSession)return {...annotated,team:"",score:null};
  const field=settings[i],v=field.score.value,n=Number(v);
  return {...annotated,team:field.team.value.trim(),name:field.name.value.trim()||p.name,score:v!==""&&Number.isInteger(n)&&n>=-200000&&n<=200000?n:null};
 }),linked)};
}
async function sendRehearsal(data,session=rehearsal,action="update"){
 if(!session)return false;
 const seq=++rehearsalSeq,ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),5000);
 let payload;
 try{
  payload=action==="release"?null:presentation(data);
  const r=await fetch("/api/rehearsal?table="+session.table+"&session="+session.id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({seq,data:payload,action}),signal:ctrl.signal,keepalive:action==="release"});
  const result=await r.json();
  if(!r.ok){
   if(result.code==="old")return false;
   if(result.code==="not_active"&&action==="update"&&rehearsal===session&&seq===rehearsalSeq)return sendRehearsal(rehearsalData,session,"claim");
   if(rehearsal===session&&seq===rehearsalSeq)$("rehearsalStatus").textContent=result.code==="busy"?"同じ卓は別の認識画面で使用中":"模擬連携・再接続中…";
   return false;
  }
  if(rehearsal===session&&seq===rehearsalSeq&&action!=="release")$("rehearsalStatus").textContent=payload?session.table+"卓・"+(payload.metadata?.round==="試合終了"?"最終持ち点表示中":payload.stale?"認識更新待ち":"自動反映中"):session.table+"卓・認識結果待ち";
  return true;
 }catch{if(rehearsal===session&&seq===rehearsalSeq)$("rehearsalStatus").textContent="模擬連携・再接続中…";return false;}
 finally{clearTimeout(timeout);}
}
function updateRehearsal(result,seatData=null){
 if(!rehearsal)return;
 try{if(result?.frameId&&lastFrame&&!result.meta){if(result.captureScope!==undefined&&result.captureScope!==currentScope())return;dataScope=currentScope();lastRecognitionAt=result.capturedAt??Date.now();recognitionFailed=false;rehearsalData=stabilizer.push(buildRehearsal(result,lastFrame.width,seatData,metaSession?mapMetadata(meta,$("metadataBottom").value):null),{allowIncrease:$("allowIncrease").checked});}else{stabilizer.reset();rehearsalData=null;recognitionFailed=false;}}catch{recognitionFailed=true;}
 sendRehearsal(rehearsalData);
}
$("mockPlayers").addEventListener("input",()=>{if(rehearsal&&rehearsalData)sendRehearsal(rehearsalData)});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&rehearsal)sendRehearsal(rehearsalData)});
window.addEventListener("online",()=>{if(rehearsal)sendRehearsal(rehearsalData)});
function closeRehearsal(){
 const old=rehearsal;if(!old)return;
 rehearsal=null;stopMetadata();sendRehearsal(null,old,"release");rehearsalData=null;stabilizer.reset();$("rehearsalReset").disabled=true;$("rehearsalStart").textContent="牌譜を模擬画面に反映";$("kansenTable").disabled=false;$("rehearsalStatus").textContent="自動反映停止";
}
$("rehearsalStart").onclick=async()=>{
 if(rehearsal){closeRehearsal();return;}
 if(!confirm("観戦者専用の牌譜再生で検証します。対局者・本番配信には反映しません。続けますか？"))return;
 const button=$("rehearsalStart");button.disabled=true;
 const session={table:$("kansenTable").value,id:crypto.randomUUID()};$("kansenTable").disabled=true;
 $("rehearsalStatus").textContent="模擬連携を開始中…";
 try{
  const ok=await sendRehearsal(null,session,"claim");
  if(!ok){sendRehearsal(null,session,"release");$("kansenTable").disabled=false;$("rehearsalStatus").textContent="開始できません。同じ卓の別画面を停止して再試行してください。";return;}
  stabilizer.reset();rehearsal=session;$("rehearsalReset").disabled=false;
  button.textContent="模擬反映を停止";$("rehearsalStatus").textContent=session.table+"卓・牌譜専用の自動反映中";
  updateRehearsal(lastResult);
 }finally{button.disabled=false;}
};
$("rehearsalReset").onclick=()=>{if(!rehearsal)return;stabilizer.reset();rehearsalData=null;sendRehearsal(null);$("rehearsalStatus").textContent=rehearsal.table+"卓・局をリセット（次の認識待ち）";};
for(const table of ["A","B"]){
 const url=new URL("/obs-rehearsal?table="+table,location.origin).href;
 $("obsUrl"+table).value=url;
 $("copyObs"+table).onclick=async()=>{const field=$("obsUrl"+table);try{await navigator.clipboard.writeText(url);$("rehearsalStatus").textContent=table+"卓のOBS URLをコピーしました";}catch{field.focus();field.select();$("rehearsalStatus").textContent="Ctrl+CでURLをコピーしてください";}};
}
window.addEventListener("pagehide",closeRehearsal);
setInterval(()=>{if(rehearsal)sendRehearsal(rehearsalData)},5000);
const label=id=>id?(/z$/.test(id)?"東南西北白發中"[Number(id[0])-1]:(id[0]==="0"?"赤五":"一二三四五六七八九"[Number(id[0])-1])+({m:"萬",p:"筒",s:"索"}[id[1]]||"")):"?";
function tile(id,p,manual=false,back=false){const n=document.createElement("span");n.className="tile"+(!id?" unknown":id[0]==="0"?" red":"");if(back){n.className+=" back";n.textContent=id?"裏":"?";n.title=id?"暗槓の裏面："+label(id)+"（表牌から推定）":"裏面・判定保留";return n;}n.textContent=label(id);if(manual)n.title="登録見本と一致";else if(p!=null)n.title="信頼度 "+(p*100).toFixed(1)+"%";return n}
function row(parent,title,entries){const h=document.createElement("h3");h.textContent=title;const d=document.createElement("div");d.className="row";for(const item of entries)d.append(tile(typeof item==="string"?item:item.tile,typeof item==="string"?null:item.p,typeof item==="object"&&item.manual,typeof item==="object"&&item.concealedBack));parent.append(h,d);return d}
function say(message,error=false){$("status").textContent=message;$("status").className=error?"error":""}
function updatePreview(){
 const live=!!stream&&!$("boxes").checked;
 video.hidden=!live;canvas.hidden=live;
 $("previewTitle").textContent=live?"リアルタイム映像":"判定済み画像（静止画）";
 $("previewHint").textContent=live?"映像はAIの処理完了を待ちません。右側は最新の判定結果です。":"認識した瞬間の画像です。現在の映像とは時間差があります。";
 if(!live)draw();
}
function draw(){if(canvas.hidden||!lastFrame)return;canvas.width=lastFrame.width;canvas.height=lastFrame.height;ctx.drawImage(lastFrame,0,0);if(!lastResult)return;const size=Math.max(11,Math.round(canvas.width/118));ctx.font="bold "+size+"px sans-serif";ctx.lineWidth=Math.max(1,canvas.width/1100);
 for(const r of lastResult.tiles){if(!r.quad?.length)continue;const p=r.quad[0];ctx.beginPath();for(const [i,q] of r.quad.entries())i?ctx.lineTo(...q):ctx.moveTo(...q);ctx.closePath();ctx.strokeStyle=r.tile?"#f5d27c":"#ff9292";ctx.stroke();const t=r.tile?(r.concealedBack?"裏："+label(r.tile):label(r.tile))+(r.manual?" ✓":""):"? "+Math.round(r.p*100)+"%";const w=ctx.measureText(t).width+6;const x=Math.min(canvas.width-w,Math.max(0,p[0])),y=Math.max(size+4,p[1]);ctx.fillStyle="#07111fe8";ctx.fillRect(x,y-size-4,w,size+5);ctx.fillStyle=r.tile?"#f5d27c":"#ff9292";ctx.fillText(t,x+3,y-2);}
}
function show(result,totalMs){lastResult=result;const seatData=SEATS.map(s=>inferSeat(result.tiles,s,result.explicitMelds?.[s]??null));updateRehearsal(result,seatData);if(document.hidden&&stream&&rehearsal&&$("fastRehearsal").checked&&!$("paused").checked)return;updateCorrection();$("saveFrame").disabled=!lastFrame;draw();const rows=result.tiles,known=rows.filter(r=>r.tile).length;$("matchData").textContent=result.meta?result.meta.table+"卓 ｜ "+result.meta.round+" "+result.meta.honba+"本場 ｜ 供託"+result.meta.riichiSticks+"本"+(result.meta.left!==null&&result.meta.left!==undefined?" ｜ 残り"+result.meta.left+"枚":""):"";$("metrics").textContent=result.source==="kansen-stream"?result.meta.feedLabel+" ｜ 受信 "+result.meta.received+"（本番未反映）":result.source==="kansen-json"?"観戦JSON（ねぐBot形式 / ファイル読込・本番未反映）":result.source==="authorized-json"?"データ連携テスト（JSON / 雀魂API未接続）":"認識 "+known+" / "+rows.length+" 件 ｜ "+lastFrame.width+"×"+lastFrame.height+" ｜ AI "+(result.elapsedMs/1000).toFixed(2)+"秒 ｜ 画像取得から結果まで "+(totalMs/1000).toFixed(2)+"秒 ｜ 画像作成・通信等 "+(Math.max(0,totalMs-result.elapsedMs)/1000).toFixed(2)+"秒"+(result.partialCounts?" ｜ 高速：河の一部を保留":"")+(result.cacheKind==="playfield"?"（対局映像再利用）":result.cacheKind==="replay"?"（再訪画像再利用）":result.cached?"（同一画像）":"")+(result.timing?(" ｜ 判定 "+(result.timing.readMs/1000).toFixed(2)+"秒 / 前処理・照合 "+(result.timing.otherMs/1000).toFixed(2)+"秒"):"")+(result.timing?.scanMs!==undefined?" ｜ 内訳：基本 "+(result.timing.scanMs/1000).toFixed(2)+" / 補正 "+(result.timing.recoveryMs/1000).toFixed(2)+" / ドラ "+(result.timing.doraMs/1000).toFixed(2)+" / 再確認 "+(result.timing.recheckMs/1000).toFixed(2)+" 秒":"")+(result.clientTiming?" ｜ "+result.clientTiming.format+"：画面取得 "+(result.clientTiming.captureMs/1000).toFixed(2)+" / 画像作成 "+(result.clientTiming.bodyMs/1000).toFixed(2)+" / PC内受信 "+((result.timing?.receiveMs??0)/1000).toFixed(2)+" / その他待ち "+(Math.max(0,result.clientTiming.requestMs-(result.elapsedMs??0)-(result.timing?.receiveMs??0))/1000).toFixed(2)+" 秒"+(result.clientTiming.background?"（背景タブ）":""):"")+(lastFrame.width<900?" ｜ 低解像度：scrcpyウィンドウを拡大してください":"");$("dora").replaceChildren(...rows.filter(r=>r.place==="ドラ表示").map(r=>tile(r.tile,r.p,r.manual)));$("actualDora").replaceChildren(...rows.filter(r=>r.place==="ドラ表示").map(r=>tile(nextDora(r.tile))));const frag=document.createDocumentFragment();
 SEATS.forEach((seat,i)=>{const data=seatData[i],card=document.createElement("article");card.className="player";const title=document.createElement("strong");title.textContent=POSITIONS[i]+"選手"+(result.meta?.players[seat]?" ｜ "+result.meta.players[seat].name+" "+result.meta.players[seat].score.toLocaleString()+"点":"");card.append(title);row(card,"手牌 "+data.hand.length+"枚",data.hand);if(result.explicitMelds?.[seat]){for(const g of result.explicitMelds[seat])row(card,MELD_LABELS[g.type],g.tiles);if(!result.explicitMelds[seat].length)row(card,"副露 0組",[])}else if(data.melds.length){for(const g of data.melds)row(card,g.type==="daiminkan"?"槓（種類未確定）":MELD_LABELS[g.type],g.observedRows??g.tiles);}else{
 const groups=new Map();for(const r of data.rawMeld)if(r.kanGroup){if(!groups.has(r.kanGroup))groups.set(r.kanGroup,[]);groups.get(r.kanGroup).push(r);}
 for(const rs of groups.values())row(card,"暗槓候補（裏面2枚推定）",rs);
 row(card,"その他の副露候補",data.rawMeld.filter(r=>!r.kanGroup));
}if(!result.meta&&lastFrame?.width<750){const p=document.createElement("p");p.className="hold";p.textContent="低解像度のため待ち判定保留";card.append(p)}else if(result.meta?.waitsHold){const p=document.createElement("p");p.className="hold";p.textContent=result.meta.waitsHold;card.append(p)}else if(result.meta?.roundFinished){const p=document.createElement("p");p.className="hold";p.textContent="局終了（待ち表示なし）";card.append(p)}else if(data.state==="ready"){const status=document.createElement("p");status.className="ok";status.textContent=data.waits.length?"形の待ち "+data.waits.length+"種":"形の待ちなし";card.append(status);if(data.waits.length)row(card,"手牌から計算",data.waits);if(data.furiten==="discard"){const f=document.createElement("p");f.className="hold";f.textContent="フリテン候補（自分の河に待ち牌あり）";card.append(f)}}else{const p=document.createElement("p");p.className="hold";p.textContent=data.reason;card.append(p)}row(card,"河 "+data.river.length+"枚",data.river);frag.append(card)});$("players").replaceChildren(frag);
}
function stop(){updateRehearsal(null);generation++;clearTimeout(timer);timer=null;controller?.abort();controller=null;if(feed){feed.close();feed=null;}if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;updatePreview();$("share").disabled=false;$("mockFeed").disabled=false;$("liveFeed").disabled=false;$("stop").disabled=true;updateCorrection();}
function capture(source,width,height){
 const started=performance.now(),frame=document.createElement("canvas"),s=Math.min(1,2048/Math.max(width,height));
 frame.width=Math.max(1,Math.round(width*s));frame.height=Math.max(1,Math.round(height*s));
 frame.getContext("2d",{willReadFrequently:$("frameTransport").value==="rgba"}).drawImage(source,0,0,frame.width,frame.height);
 frame.captureMs=performance.now()-started;return frame;
}
async function frameRequest(frame){
 // No compression or external service. Exact canvas RGBA pixels travel
 // only to the same local origin; PNG remains an explicit comparison mode.
 if($("frameTransport").value==="rgba"){
  try{
   const pixels=frame.getContext("2d").getImageData(0,0,frame.width,frame.height);
   return {format:"RGBA",headers:{"Content-Type":"application/octet-stream","X-Frame-Width":String(frame.width),"X-Frame-Height":String(frame.height)},body:pixels.data};
  }catch(e){if(e.name==="SecurityError")throw e;}
 }
 const blob=await new Promise(resolve=>frame.toBlob(resolve,"image/png"));
 if(!blob)throw Error("画像の作成に失敗");
 return {format:"PNG",headers:{"Content-Type":"image/png"},body:blob};
}
async function recognize(frame,token){if(token!==generation)return;controller=new AbortController();const active=controller;const started=performance.now(),wasHidden=document.hidden,captureScope=currentScope(),capturedAt=Date.now();try{const input=await frameRequest(frame);if(token!==generation)return;if(rehearsal&&$("fastRehearsal").checked)input.headers["X-Recognition-Mode"]="fast";const requestStart=performance.now();const response=await fetch("/api/recognize",{method:"POST",headers:input.headers,body:input.body,signal:active.signal});const result=await response.json();const responseTime=performance.now();if(token!==generation)return;if(response.status===429){say("前の認識が完了するまで待機中…");return;}if(!response.ok)throw Error(result.error||"認識失敗");lastFrame=frame;result.captureScope=captureScope;result.capturedAt=capturedAt;result.clientTiming={format:input.format,captureMs:frame.captureMs??0,bodyMs:requestStart-started,requestMs:responseTime-requestStart,background:wasHidden||document.hidden};show(result,responseTime-started+(frame.captureMs??0));say(stream&&$("paused").checked?"AI認識を一時停止中（映像は継続）":stream?"観戦画面を連続認識中（本番未反映）":"画像の認識が完了しました（本番未反映）");}catch(e){if(token===generation){lastFrame=frame;lastResult=null;recognitionFailed=true;if(rehearsal)sendRehearsal(rehearsalData);updateCorrection();draw();$("players").replaceChildren();$("dora").replaceChildren();$("actualDora").replaceChildren();$("metrics").textContent="";say(e.message,true);}}finally{if(controller===active)controller=null;sampleSelection();}}
async function loop(token){if(token!==generation||!stream)return;if($("paused").checked){say("AI認識を一時停止中（映像は継続）");timer=setTimeout(()=>loop(token),300);return;}const frameStarted=performance.now();if(video.videoWidth&&video.videoHeight)await recognize(capture(video,video.videoWidth,video.videoHeight),token);if(token===generation&&stream){
 const normal=Math.max(.5,Math.min(10,Number($("interval").value)||1))*1000;
 const fast=!!rehearsal&&$("fastRehearsal").checked;
 // Preserve the conservative state checks but confirm an uncertain changed
 // replay frame sooner. There is still only one inference at a time.
 const quick=!!rehearsal&&(rehearsalData?.roundPending||rehearsalData?.updatePending||(fast&&rehearsalData?.doraHeld))&&Date.now()-lastQuickRetry>=(fast?1200:8000);
 if(quick)lastQuickRetry=Date.now();
 // Always capture the newest video frame when the previous request has
 // finished; never queue historical frames when the replay is scrubbed.
 const delay=rehearsal?Math.max(fast?60:1200,Math.min(fast?500:normal,normal)-(performance.now()-frameStarted)):normal;
 timer=setTimeout(()=>loop(token),quick?(fast?60:600):delay);
}}
$("share").onclick=async()=>{stop();const token=generation;try{if(!navigator.mediaDevices?.getDisplayMedia)throw Error("画面共有はChrome・Edgeの通常タブで開いてください。");const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:12,max:15}},audio:false});if(token!==generation){s.getTracks().forEach(t=>t.stop());return;}stream=s;video.srcObject=s;lastFrame=null;lastResult=null;updateCorrection();$("saveFrame").disabled=true;ctx.clearRect(0,0,canvas.width,canvas.height);$("players").replaceChildren();$("dora").replaceChildren();$("actualDora").replaceChildren();$("metrics").textContent="";$("matchData").textContent="";$("paused").checked=false;$("boxes").checked=false;updatePreview();await video.play();if(token!==generation)return;s.getVideoTracks()[0].addEventListener("ended",()=>{if(stream===s){stop();say("共有終了");}},{once:true});$("share").disabled=true;$("stop").disabled=false;say("認識中…");loop(token);}catch(e){if(token===generation){stop();say(e.message,true);}}};
const sampleSelect=$("correctIndex"),sampleTile=$("correctTile");
const choose=document.createElement("option");choose.value="";choose.textContent="正しい牌を選択";sampleTile.append(choose);
for(const type of MELD_TILE_TYPES){const o=document.createElement("option");o.value=type;o.textContent=label(type);sampleTile.append(o);}
function updateCorrection(){
 const panel=$("correction"),r=lastResult;
 panel.hidden=!(r?.frameId&&lastFrame);
 if(panel.hidden)return;
 const previous=sampleSelect.value;
 const counts={};
 sampleSelect.replaceChildren(...r.tiles.map((x,i)=>{
  const o=document.createElement("option");o.value=String(i);counts[x.place]=(counts[x.place]||0)+1;
  o.textContent=x.place+" "+counts[x.place]+"枚目："+label(x.tile)+(x.manual?"（見本）":"");return o;
 }));
 if(previous&&Number(previous)<r.tiles.length)sampleSelect.value=previous;
 sampleSelection();
}
function sampleSelection(){
 const r=lastResult?.tiles[Number(sampleSelect.value)];
 if(!r||!lastFrame)return;
 sampleTile.value=r.tile||"";
 const preview=$("samplePreview"),pctx=preview.getContext("2d");
 pctx.clearRect(0,0,preview.width,preview.height);
 const xs=r.quad.map(q=>q[0]),ys=r.quad.map(q=>q[1]);
 const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys)),w=Math.min(lastFrame.width-x,Math.max(...xs)-x),h=Math.min(lastFrame.height-y,Math.max(...ys)-y);
 if(w>0&&h>0){const scale=Math.min(90/w,84/h);pctx.drawImage(lastFrame,x,y,w,h,(96-w*scale)/2,(90-h*scale)/2,w*scale,h*scale);}
 const locked=!!r.concealedBack||(!!stream&&(!$("paused").checked||!!controller));
 $("registerSample").disabled=locked;$("removeSample").disabled=locked||!r.manual;
 $("sampleStatus").textContent="登録数 "+(lastResult.sampleCount||0)+" / 20000"+(r.concealedBack?" ｜ 裏面は表牌から推定するため登録不可":locked?" ｜ AIを一時停止して処理完了を待ってください":" ｜ 完全一致する牌画像にのみ適用");
}
async function correctSample(remove){
 const result=lastResult,index=Number(sampleSelect.value),token=generation;
 if(!result?.frameId||!result.tiles[index]||result.tiles[index].concealedBack||(stream&&(!$("paused").checked||controller)))return;
 if(!remove&&!sampleTile.value){say("正しい牌を選択してください",true);return;}
 if(!remove&&!window.confirm("選択した牌を "+label(sampleTile.value)+" としてPC内の見本に登録しますか？"))return;
 $("registerSample").disabled=true;$("removeSample").disabled=true;
 try{
  const response=await fetch("/api/correct",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({frameId:result.frameId,index,tile:remove?null:sampleTile.value})});
  const data=await response.json();if(!response.ok)throw Error(data.error);
  if(token!==generation||lastResult!==result)return;
  stabilizer.reset();show(data,0);say(remove?"見本を解除しました":"見本登録しました（完全一致の画像のみ適用）");
 }catch(e){say(e.message,true)}finally{sampleSelection()}
}
sampleSelect.onchange=sampleSelection;
$("registerSample").onclick=()=>correctSample(false);
$("removeSample").onclick=()=>correctSample(true);
$("paused").onchange=sampleSelection;
function clearResults(){
 updateRehearsal(null);lastFrame=null;lastResult=null;updateCorrection();ctx.clearRect(0,0,canvas.width,canvas.height);
 $("players").replaceChildren();$("dora").replaceChildren();$("actualDora").replaceChildren();$("metrics").textContent="";
 $("matchData").textContent="";$("saveFrame").disabled=true;
}
function startFeed(mock){
 if(!mock&&!window.confirm("雀魂運営の利用条件に従って許可を受けた観戦データのみを接続してください。対局者への情報提供や観戦遅延の回避は行いません。続けますか？"))return;
 stop();clearResults();
 const token=generation;
 const name=mock?"模擬連続受信":"ローカル観戦データ";
 const table=$("kansenTable").value,bottom=Number($("kansenBottom").value);
 let count=0,phase="unknown",invalid=false;
 $("previewTitle").textContent=name;$("previewHint").textContent="画像認識を使用せず、許可済みのJSONデータを表示します。";
 $("stop").disabled=false;$("mockFeed").disabled=true;$("liveFeed").disabled=true;
 say(name+"に接続中…");
 const source=new EventSource(mock?"/api/mock-kansen?table="+encodeURIComponent(table):"http://127.0.0.1:8766/");
 feed=source;
 source.onopen=()=>{if(token===generation)say("接続しました。観戦データを待っています…")};
 source.onmessage=e=>{
  if(token!==generation||feed!==source)return;
  try{
   if(e.data.length>1024*1024)throw Error("観戦データが大きすぎます");
   const raw=JSON.parse(e.data);
   if(raw.event==="error"){invalid=true;phase="unknown";clearResults();say("観戦データにエラー。次の正常な局開始を待ちます。",true);return}
   if(raw.event==="start"){invalid=false;phase="active"}
   else if(invalid){say("次の正常な局開始を待っています。",true);return}
   else if(["win","draw","abort"].includes(raw.event))phase="finished";
   else if(["open","now"].includes(raw.event))phase="unknown";
   else if(["deal","discard","chi","pon","kan","ankan","kakan","kita"].includes(raw.event)&&phase!=="finished")phase="active";
   if(!raw.state?.round){clearResults();say("対局の開始を待っています…");return}
   const result=convertKansen(raw,{table,bottom});
   result.source="kansen-stream";result.meta.feedLabel=name;result.meta.received=++count;
   result.meta.roundFinished=phase==="finished";
   if(phase==="unknown")result.meta.waitsHold="局の進行状態を確認中";
   show(result,0);
   say(name+"：受信 "+count+"件（本番未反映）");
  }catch(err){invalid=true;phase="unknown";clearResults();say("受信データ保留："+err.message+"。次の正常な局開始を待ちます。",true)}
 };
 source.onerror=()=>{if(token!==generation||feed!==source)return;source.close();feed=null;generation++;
  $("stop").disabled=true;$("mockFeed").disabled=false;$("liveFeed").disabled=false;
  if(mock&&phase==="finished"){say("模擬連続受信が完了しました（本番未反映）");return}
  clearResults();say("接続が切れました。観戦結果を非表示にしました。再接続してください。",true);
 };
}
$("mockFeed").onclick=()=>startFeed(true);
$("liveFeed").onclick=()=>startFeed(false);
$("stop").onclick=()=>{const wasFeed=!!feed;stop();if(wasFeed)clearResults();say(wasFeed?"連続受信を停止しました":"停止しました（最後の結果を表示）")};
$("file").onchange=async()=>{const f=$("file").files[0];if(!f)return;stop();const token=generation;try{const bitmap=await createImageBitmap(f);if(token!==generation){bitmap.close();return;}const frame=capture(bitmap,bitmap.width,bitmap.height);bitmap.close();say("画像を認識中…");await recognize(frame,token)}catch(e){if(token===generation)say("画像を読み込めませんでした。",true)}finally{$("file").value="";}};
$("dataFile").onchange=async()=>{
 const file=$("dataFile").files[0];if(!file)return;
 stop();const token=generation;
 try{
  if(file.size>1024*1024)throw Error("JSONファイルは1MB以下にしてください");
  const raw=JSON.parse(await file.text());if(token!==generation)return;
  if(raw?.event==="error")throw Error("観戦データにエラーがあります。再取得してください。");
  const result=raw?.schema==="homleague.observer.v1"?importObserverData(raw):convertKansen(raw,{table:$("kansenTable").value,bottom:Number($("kansenBottom").value)});
  lastFrame=null;lastResult=null;updateCorrection();ctx.clearRect(0,0,canvas.width,canvas.height);updatePreview();
  $("previewTitle").textContent="データ連携テスト";$("previewHint").textContent="画像は使用していません。読み込んだ観戦データの検証です。";
  show(result,0);say("JSONデータを読み込みました（本番未反映）");
 }catch(e){if(token===generation)say(e.message,true)}finally{$("dataFile").value="";}
};
$("saveFrame").onclick=()=>{
 if(!lastFrame)return;
 lastFrame.toBlob(blob=>{
  if(!blob)return;
  const href=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=href;a.download="HOM-LEAGUE-recognition-source.png";a.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
 },"image/png");
};
$("boxes").onchange=updatePreview;window.addEventListener("pagehide",stop);

import {inferSeat,POSITIONS,SEATS} from "./analysis.js";
import {importObserverData} from "./observer-data.js";
import {convertKansen} from "./kansen-data.js";
import {MELD_LABELS} from "./observed-tiles.js";
const $=id=>document.getElementById(id),canvas=$("canvas"),ctx=canvas.getContext("2d"),video=$("video");
let stream=null,generation=0,timer=null,controller=null,lastFrame=null,lastResult=null;
const label=id=>id?(/z$/.test(id)?"東南西北白發中"[Number(id[0])-1]:(id[0]==="0"?"赤五":"一二三四五六七八九"[Number(id[0])-1])+({m:"萬",p:"筒",s:"索"}[id[1]]||"")):"?";
function tile(id,p){const n=document.createElement("span");n.className="tile"+(!id?" unknown":id[0]==="0"?" red":"");n.textContent=label(id);if(p!=null)n.title="信頼度 "+(p*100).toFixed(1)+"%";return n}
function row(parent,title,entries){const h=document.createElement("h3");h.textContent=title;const d=document.createElement("div");d.className="row";for(const item of entries)d.append(tile(typeof item==="string"?item:item.tile,typeof item==="string"?null:item.p));parent.append(h,d);return d}
function say(message,error=false){$("status").textContent=message;$("status").className=error?"error":""}
function updatePreview(){
 const live=!!stream&&!$("boxes").checked;
 video.hidden=!live;canvas.hidden=live;
 $("previewTitle").textContent=live?"リアルタイム映像":"判定済み画像（静止画）";
 $("previewHint").textContent=live?"映像はAIの処理完了を待ちません。右側は最新の判定結果です。":"認識した瞬間の画像です。現在の映像とは時間差があります。";
 if(!live)draw();
}
function draw(){if(canvas.hidden||!lastFrame)return;canvas.width=lastFrame.width;canvas.height=lastFrame.height;ctx.drawImage(lastFrame,0,0);if(!lastResult)return;const size=Math.max(11,Math.round(canvas.width/118));ctx.font="bold "+size+"px sans-serif";ctx.lineWidth=Math.max(1,canvas.width/1100);
 for(const r of lastResult.tiles){if(!r.quad?.length)continue;const p=r.quad[0];ctx.beginPath();for(const [i,q] of r.quad.entries())i?ctx.lineTo(...q):ctx.moveTo(...q);ctx.closePath();ctx.strokeStyle=r.tile?"#f5d27c":"#ff9292";ctx.stroke();const t=r.tile?label(r.tile):"? "+Math.round(r.p*100)+"%";const w=ctx.measureText(t).width+6;const x=Math.min(canvas.width-w,Math.max(0,p[0])),y=Math.max(size+4,p[1]);ctx.fillStyle="#07111fe8";ctx.fillRect(x,y-size-4,w,size+5);ctx.fillStyle=r.tile?"#f5d27c":"#ff9292";ctx.fillText(t,x+3,y-2);}
}
function show(result,totalMs){lastResult=result;$("saveFrame").disabled=!lastFrame;draw();const rows=result.tiles,known=rows.filter(r=>r.tile).length;$("matchData").textContent=result.meta?result.meta.table+"卓 ｜ "+result.meta.round+" "+result.meta.honba+"本場 ｜ 供託"+result.meta.riichiSticks+"本"+(result.meta.left!==null&&result.meta.left!==undefined?" ｜ 残り"+result.meta.left+"枚":""):"";$("metrics").textContent=result.source==="kansen-json"?"観戦JSON（ねぐBot形式 / ファイル読込・本番未反映）":result.source==="authorized-json"?"データ連携テスト（JSON / 雀魂API未接続）":"認識 "+known+" / "+rows.length+" 件 ｜ "+lastFrame.width+"×"+lastFrame.height+" ｜ AI "+(result.elapsedMs/1000).toFixed(2)+"秒 ｜ 画像取得から結果まで "+(totalMs/1000).toFixed(2)+"秒"+(result.cached?"（同一画像）":"");$("dora").replaceChildren(...rows.filter(r=>r.place==="ドラ表示").map(r=>tile(r.tile,r.p)));const frag=document.createDocumentFragment();
 SEATS.forEach((seat,i)=>{const data=inferSeat(rows,seat,result.explicitMelds?.[seat]??null),card=document.createElement("article");card.className="player";const title=document.createElement("strong");title.textContent=POSITIONS[i]+"選手"+(result.meta?.players[seat]?" ｜ "+result.meta.players[seat].name+" "+result.meta.players[seat].score.toLocaleString()+"点":"");card.append(title);row(card,"手牌 "+data.hand.length+"枚",data.hand);if(result.explicitMelds?.[seat]){for(const g of result.explicitMelds[seat])row(card,MELD_LABELS[g.type],g.tiles);if(!result.explicitMelds[seat].length)row(card,"副露 0組",[])}else row(card,"副露候補 "+data.melds.length+"組",data.rawMeld);if(result.meta?.roundFinished){const p=document.createElement("p");p.className="hold";p.textContent="局終了（待ち表示なし）";card.append(p)}else if(data.state==="ready"){const status=document.createElement("p");status.className="ok";status.textContent=data.waits.length?"形の待ち "+data.waits.length+"種":"形の待ちなし";card.append(status);if(data.waits.length)row(card,"手牌から計算",data.waits);if(data.furiten==="discard"){const f=document.createElement("p");f.className="hold";f.textContent="フリテン候補（自分の河に待ち牌あり）";card.append(f)}}else{const p=document.createElement("p");p.className="hold";p.textContent=data.reason;card.append(p)}row(card,"河 "+data.river.length+"枚",data.river);frag.append(card)});$("players").replaceChildren(frag);
}
function stop(){generation++;clearTimeout(timer);timer=null;controller?.abort();controller=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;updatePreview();$("share").disabled=false;$("stop").disabled=true;}
function capture(source,width,height){const frame=document.createElement("canvas");const s=Math.min(1,2048/Math.max(width,height));frame.width=Math.max(1,Math.round(width*s));frame.height=Math.max(1,Math.round(height*s));frame.getContext("2d").drawImage(source,0,0,frame.width,frame.height);return frame;}
async function recognize(frame,token){if(token!==generation)return;controller=new AbortController();const active=controller;const started=performance.now();try{const blob=await new Promise(resolve=>frame.toBlob(resolve,"image/png"));if(token!==generation||!blob)return;const response=await fetch("/api/recognize",{method:"POST",headers:{"Content-Type":"image/png"},body:blob,signal:active.signal});const result=await response.json();if(token!==generation)return;if(response.status===429){say("前の認識が完了するまで待機中…");return;}if(!response.ok)throw Error(result.error||"認識失敗");lastFrame=frame;show(result,performance.now()-started);say(stream&&$("paused").checked?"AI認識を一時停止中（映像は継続）":stream?"観戦画面を連続認識中（本番未反映）":"画像の認識が完了しました（本番未反映）");}catch(e){if(token===generation){lastFrame=frame;lastResult=null;draw();$("players").replaceChildren();$("dora").replaceChildren();$("metrics").textContent="";say(e.message,true);}}finally{if(controller===active)controller=null;}}
async function loop(token){if(token!==generation||!stream)return;if($("paused").checked){say("AI認識を一時停止中（映像は継続）");timer=setTimeout(()=>loop(token),300);return;}if(video.videoWidth&&video.videoHeight)await recognize(capture(video,video.videoWidth,video.videoHeight),token);if(token===generation&&stream)timer=setTimeout(()=>loop(token),Math.max(1,Math.min(10,Number($("interval").value)||3))*1000);}
$("share").onclick=async()=>{stop();const token=generation;try{if(!navigator.mediaDevices?.getDisplayMedia)throw Error("画面共有はChrome・Edgeの通常タブで開いてください。");const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:12,max:15}},audio:false});if(token!==generation){s.getTracks().forEach(t=>t.stop());return;}stream=s;video.srcObject=s;lastFrame=null;lastResult=null;$("saveFrame").disabled=true;ctx.clearRect(0,0,canvas.width,canvas.height);$("players").replaceChildren();$("dora").replaceChildren();$("metrics").textContent="";$("matchData").textContent="";$("paused").checked=false;$("boxes").checked=false;updatePreview();await video.play();if(token!==generation)return;s.getVideoTracks()[0].addEventListener("ended",()=>{if(stream===s){stop();say("共有終了");}},{once:true});$("share").disabled=true;$("stop").disabled=false;say("認識中…");loop(token);}catch(e){if(token===generation){stop();say(e.message,true);}}};
$("stop").onclick=()=>{stop();say("停止しました（最後の結果を表示）")};
$("file").onchange=async()=>{const f=$("file").files[0];if(!f)return;stop();const token=generation;try{const bitmap=await createImageBitmap(f);if(token!==generation){bitmap.close();return;}const frame=capture(bitmap,bitmap.width,bitmap.height);bitmap.close();say("画像を認識中…");await recognize(frame,token)}catch(e){if(token===generation)say("画像を読み込めませんでした。",true)}finally{$("file").value="";}};
$("dataFile").onchange=async()=>{
 const file=$("dataFile").files[0];if(!file)return;
 stop();const token=generation;
 try{
  if(file.size>1024*1024)throw Error("JSONファイルは1MB以下にしてください");
  const raw=JSON.parse(await file.text());if(token!==generation)return;
  if(raw?.event==="error")throw Error("観戦データにエラーがあります。再取得してください。");
  const result=raw?.schema==="homleague.observer.v1"?importObserverData(raw):convertKansen(raw,{table:$("kansenTable").value,bottom:Number($("kansenBottom").value)});
  lastFrame=null;lastResult=null;ctx.clearRect(0,0,canvas.width,canvas.height);updatePreview();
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

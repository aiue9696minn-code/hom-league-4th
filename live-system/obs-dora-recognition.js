import {rankTileCandidates,decideTile} from "./tile-recognition-ranking.js";
import {TILES,indicatorToDora,createTile} from "./mahjong-tiles.js";
import {calculateObservedWaits,parseObservedNotation,inferMeld} from "./observed-tiles.js?v=3";
const $=id=>document.getElementById(id);
const handMode=()=> $("zone").value==="hand-custom";
let handRegionConfirmed=false;
// OBS 16:9 preview: measured from the user's supplied L-shaped overlay
// screenshot. This is the bottom player's 13 concealed tiles, not the scoreboard.
const OBS_BOTTOM_HAND=[31.26,58.67,44.58,10.15];
// Hand examples use the actual concealed-tile appearance and stay on this
// browser. They must not be mixed into the existing shared meld bank.
const HAND_KEY="hom-hand-calibration-v1";
const MAX_HAND_BATCHES=2000;
// IndexedDB stores the bank without LocalStorage's small capacity limit.
// Retain the old keys as migration fallback; never erase existing examples.
let bankDb=null;
function openBank(){
 return new Promise((resolve,reject)=>{const r=indexedDB.open("hom-tile-bank-v3",1);r.onupgradeneeded=()=>r.result.createObjectStore("banks");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("database blocked"));});
}
function bankGet(key){
 return new Promise((resolve,reject)=>{const r=bankDb.transaction("banks","readonly").objectStore("banks").get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
function bankPut(key,value){
 if(!bankDb){localStorage.setItem(key,JSON.stringify(value));return Promise.resolve();}
 return new Promise((resolve,reject)=>{const tx=bankDb.transaction("banks","readwrite");tx.objectStore("banks").put(value,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
}
async function readBank(key){
 if(bankDb){const value=await bankGet(key);if(value!==undefined)return value;}
 const old=JSON.parse(localStorage.getItem(key)||"[]");
 if(bankDb&&Array.isArray(old)&&old.length)try{await bankPut(key,old)}catch{}
 return old;
}

let handBatches=[],handFrozen=null,handExamples=[],handClassifier=[],handSaving=false;
let classificationCache=new Map();
const clearClassification=()=>classificationCache.clear();
function parseHandLabels(text){
 const value=String(text).trim().toLowerCase().replace(/[\s,、]/g,"");
 if(!/^(?:[0-9]+[mpsz])+$/.test(value))throw Error("例：456789p23789s22z の形式で入力してください。");
 const ids=[...value.matchAll(/([0-9]+)([mpsz])/g)].flatMap(m=>[...m[1]].map(n=>n+m[2]));
 if(ids.some(id=>!names.has(id)||id==="back"))throw Error("牌の種類が正しくありません。");
 return ids;
}
function rebuildHandBank(){
 handExamples=handBatches.flat();handClassifier=boundedExamples(handExamples);clearClassification();
 const n=new Set(handExamples.map(x=>x.id)).size;
 $("hand-bank").textContent="手牌専用の見本： "+n+" / 37種類・"+handExamples.length+"枚（この端末のみ・最大"+MAX_HAND_BATCHES+"回）";
 $("hand-undo").disabled=!handBatches.length;
}
function resetHandFreeze(){
 handFrozen=null;$("hand-register").disabled=true;$("hand-resume").disabled=true;$("hand-register-one").disabled=true;$("hand-one-label").disabled=true;
 $("hand-freeze").disabled=false;
}
async function saveHandBatches(next){
 try{await bankPut(HAND_KEY,next);handBatches=next;rebuildHandBank();return true}
 catch{$("hand-training-status").textContent="端末保存に失敗しました。空き容量・ブラウザ設定を確認してください。";return false}
}
function checkStatus(message){const node=$("check-status");if(node.textContent!==message)node.textContent=message;}
function handWaitPreview(ids,groupsText){
 const groups=groupsText.trim()?groupsText.split(/[;,、，；]+/).map(t=>inferMeld(parseObservedNotation(t))):[];
 const tiles=ids.map(id=>/^0[mps]$/.test(id)?"5"+id[1]:id);
 return calculateObservedWaits(tiles,groups);
}
function renderHandResult(ids){
 const result=$("hand-result");result.replaceChildren();
 if(!handRegionConfirmed){checkStatus("範囲を確認して「認識を確認」を押してください。");result.textContent="手牌の範囲と向きを調整して「認識を確認」を押してください。";return;}
 if(ids.length!==slots.length){checkStatus("認識中：確定 "+ids.length+" / "+slots.length+" 枚（未判定・安定待ちを含む）");result.textContent="未判定・確認中の牌があります（"+ids.length+"/"+slots.length+"枚）。全牌を認識するまで計算を保留します。";return;}
 try{
   const waits=handWaitPreview(ids,$("hand-melds").value);checkStatus("認識完了："+ids.length+" / "+slots.length+" 枚 ／ "+(waits.length?"形の待ち "+waits.length+" 種類":"形の待ちなし")+"（未検証）");
   const text=document.createElement("strong");
   text.textContent=waits.length?"形の待ち：全"+waits.length+"種類":"形としての待ち牌はありません";
   result.append(text);
   if(waits.length){const row=document.createElement("div");row.className="hand-wait-tiles";for(const id of waits)row.append(createTile(id,34));result.append(row);}
 }catch(e){checkStatus("計算保留："+e.message);result.textContent=e.message;}
}
const INITIAL_SAMPLES=[{"id":"9m","family":"dora","f":[-115,-18,101,-75,113,130,100,68,-4,-52,141,-37,128,-73,-15,-140,52,83,5,63,-66,136,-22,70,-21,-46,7,64,22,115,-70,160,-52,-13,19,-38,-78,34,93,-112,-10,70,113,-21,-143,28,-7,112,-32,-33,-78,59,101,98,5,167,107,-103,-17,72,-56,20,66,-81,-44,-38,48,147,-122,-17,-110,96,-65,41,19,61,-86,-251,11,-18,-7,-46,2,49,-164,148,63,-2,-51,10,-88,-57,-13,-56,132,54,-60,-13,55,-8,-44,-62,53,8,33,-27,-10,-68,-34,-87,42,-101,75,-9,92,-51,151,-62,32,-61,52,73,138,59,11,-71,-5,68,-9,108,115,135,26,-120,-70,120,-82,-151,-39,-91,79,-129,47,-13,32,64,20,6,36,2,77,-98,227,19,41,-24,55,-85,92,19,-48,25,-119,72,85,-5,-171,160,108,-14,-49,8,54,87,-23,139,59,42,-36,37,-67,8,182,-122,-1,25,-41,-8,-85,-45,-24,29]},{"id":"back","family":"dora","f":[66,-43,-90,6,88,-14,-9,6,-22,-61,-91,-7,-60,107,-38,17,-26,-26,45,27,56,-8,-14,-24,35,82,32,32,103,43,-60,11,-95,-61,59,-36,-10,-20,23,-18,16,-44,-14,-45,30,50,12,0,59,35,19,114,-69,-23,-80,-111,96,45,28,25,-24,-108,-36,-48,3,40,148,-49,49,17,-16,-14,-19,21,-14,43,-114,84,90,-34,-25,-2,-22,105,140,-22,-6,25,-89,-23,27,-78,63,15,-3,19,44,56,-28,15,34,48,25,110,85,18,-7,-41,-53,10,17,24,3,29,-27,-50,49,-3,-52,30,-4,-56,-78,3,10,-81,-46,-26,5,-11,1,-48,45,103,45,-32,113,-70,37,4,41,59,-16,-74,-32,-39,52,-38,60,-3,-14,-29,-100,2,-16,8,-40,112,-9,-83,-32,44,54,125,-68,-7,18,-97,-52,-15,60,-52,29,61,15,-30,-43,27,-3,17,-38,-29,-94,-34,8,19,-41,-9,-24,-4,-39,62]},{"id":"8p","family":"dora","f":[-114,-25,41,-14,105,-56,28,83,-64,-11,42,-50,-27,-35,-101,-89,66,114,1,2,-97,4,-15,73,14,28,-53,38,7,95,-13,162,4,-24,35,38,-50,65,86,-101,-70,92,102,-1,-134,-28,-51,78,86,-65,-51,62,-27,57,-7,166,15,-66,-96,-10,-50,13,-9,-38,-82,-62,-54,5,-11,-1,-77,-26,-36,-35,10,-33,-10,-118,-107,15,68,-33,17,-36,-73,40,71,21,-6,36,-25,0,-69,-109,20,46,-37,71,18,30,19,-90,78,-38,-55,-50,-3,0,-84,-33,10,-87,98,0,51,-6,32,-58,-19,-121,77,-37,35,74,93,-41,-22,-14,-92,83,75,101,7,-76,-34,22,-97,1,-117,-18,123,-93,38,-69,70,48,15,-80,34,-5,127,9,97,-11,53,71,54,-48,50,71,-65,33,-39,55,93,-41,-76,48,-35,-51,50,-60,67,22,-38,103,36,7,-36,47,-79,16,156,-47,-2,12,-93,-29,52,17,34,15]},{"id":"7z","family":"dora","f":[-40,-7,117,2,118,136,72,57,-14,11,192,1,19,-116,31,-151,-32,130,-92,11,-120,152,32,35,-44,-104,16,18,-26,49,64,236,-102,-15,43,-39,33,45,31,-109,-16,91,130,-2,-202,-4,-24,86,-81,108,-42,115,98,1,2,151,67,1,-134,15,12,71,50,-55,-57,-44,45,84,-11,-6,-59,6,-27,61,93,-29,-118,-238,-85,1,14,-16,48,-52,-186,159,80,4,-103,-82,-129,-30,52,-66,79,52,-153,-2,79,-21,-44,-88,108,34,37,27,35,7,-48,-11,45,-132,73,30,-2,-9,10,-96,93,-71,25,11,21,1,47,-19,64,3,45,95,97,130,119,-80,-207,124,-115,-90,-121,-27,38,-10,31,-79,12,126,34,-63,-5,-70,85,-97,183,-8,89,6,-11,-147,102,-10,-56,8,-25,19,112,31,-119,33,7,-43,-155,-7,-26,71,9,107,51,16,21,-81,-33,9,215,-65,17,40,-25,-47,-15,-20,77,1]},{"id":"back","family":"dora","f":[68,-44,-82,8,84,-17,-14,7,-25,-59,-92,-10,-64,99,-33,10,-31,-24,46,24,43,-17,-22,-20,33,83,28,34,95,36,-57,15,-96,-64,55,-34,-9,-16,24,-11,16,-53,-16,-50,28,40,20,1,59,33,22,109,-70,-18,-75,-106,98,44,34,25,-16,-108,-41,-55,1,29,153,-41,45,20,-16,-17,-19,25,-22,54,-117,89,97,-42,-30,-4,-25,102,144,-23,-8,31,-85,-30,25,-80,58,20,-10,21,41,62,-30,18,33,46,24,110,83,23,-20,-34,-55,13,27,29,1,22,-28,-49,43,1,-59,34,-2,-68,-80,1,6,-81,-56,-20,15,-7,10,-45,33,107,42,-34,112,-65,45,2,36,58,-12,-77,-36,-41,52,-36,68,4,-19,-31,-101,4,-15,9,-37,103,-18,-88,-37,49,54,130,-63,-7,22,-91,-46,-16,56,-54,21,59,22,-28,-39,18,-5,14,-43,-26,-94,-30,7,18,-34,-15,-32,-1,-46,70]}];
// Keep red-five recognition IDs separate from normal fives and avoid
// changing the live scoring engine's 34-tile catalog.
const RED_TILES=new Map([["0m","赤五萬"],["0p","赤五筒"],["0s","赤五索"]]);
const names=new Map([...TILES.flatMap(t=>t.number===5&&RED_TILES.has("0"+t.suit)?[[t.id,t.name],["0"+t.suit,RED_TILES.get("0"+t.suit)]]:[[t.id,t.name]]),["back","裏面"]]);
function recognitionDora(id){return indicatorToDora(RED_TILES.has(id)?"5"+id[1]:id)}
function recognitionTile(id){
 if(id==="back")return e("span","coverage-back","裏");
 if(!RED_TILES.has(id))return createTile(id,30);
 const files={"0m":"Man5-Dora.png","0p":"Pin5-Dora.png","0s":"Sou5-Dora.png"};
 const img=e("img","mahjong-tile");img.src="./tiles-v2/"+files[id];img.alt=names.get(id);img.title=names.get(id);img.draggable=false;return img;
}
const storageKey="hom-tile-calibration-v2";
const FEATURE_SIZE=192;
const MAX_SAMPLES=20000;
const SHARED_PATH="tileRecognitionSamples/v1";
const PARTICIPATION_KEY="hom-tile-share-consent-v1";
let sharedSamples=[],sharedKeys=new Set(),ownSlots=new Set(),shareClient=null,connected=false,received=false,syncing=false,again=false,sharedError="",joinPending=false;
const UNDO_DELAY=10000;
let selectedLocal=null,sendingSample=null,holdTimer=null;
const exactKey=s=>s.family+"|"+s.f.join(",");
const applicable=(id,f)=>f!=="wait"||(id!=="back"&&!RED_TILES.has(id));
const shareable=s=>s.f.every(Number.isInteger)&&applicable(s.id,s.family);
const canAutoShare=s=>shareable(s)&&!s.localOnly;
const pendingDelay=s=>Math.max(0,(s.shareAfter||0)-Date.now());
function uniqueSamples(list){const seen=new Set();return list.filter(s=>{const key=exactKey(s);if(seen.has(key))return false;seen.add(key);return true})}
const coverageSamples=()=>uniqueSamples([...INITIAL_SAMPLES,...sharedSamples,...samples].filter(s=>applicable(s.id,s.family)));
const family=()=> $("zone").value.startsWith("wait")?"wait":(handMode()||$("zone").value.startsWith("meld"))?"meld":"dora";
const axis=()=> $("axis")&&$("axis").value!=="auto"?$("axis").value:(Math.abs(Number($("orientation").value))===90||["meld-left","meld-right"].includes($("zone").value)?"vertical":"horizontal");
const presets={obs:[18.44,2.87,10.05,5.09],raw:[3.15,4.16,11.94,7.37],"wait-top":[68.70,6.75,2.25,2.75],"wait-bottom":[43.22,45.48,1.12,3.05],"wait-right":[91.89,30.10,1.12,2.90],"wait-custom":[43.22,45.48,1.12,3.05],"wait-left":[24.0,29.0,1.12,3.05],meld:[79.95,61.0,3.45,5.25],"meld-bottom":[79.95,61.0,3.45,5.25],"meld-left":[31.0,7.0,2.2,4.0],"meld-top":[37.5,2.0,2.2,3.0],"meld-right":[79.0,45.0,2.2,4.0],"meld-ankan":[79.95,61.0,3.45,5.25]};
let source=null,stream=null,timer=null,objectURL=null,selected=0,features=[],samples=[],stable=[],drag=null,slots=[];
const preview=$("preview"),ctx=preview.getContext("2d"),video=$("video");
const featureCanvas=document.createElement("canvas");featureCanvas.width=24;featureCanvas.height=32;
const fc=featureCanvas.getContext("2d",{willReadFrequently:true});
function validSample(x){return !!x&&names.has(x.id)&&["dora","wait","meld"].includes(x.family)&&Array.isArray(x.f)&&x.f.length===FEATURE_SIZE&&x.f.every(v=>Number.isFinite(v)&&Math.abs(v)<2000)}
function cleanSample(x){return {id:x.id,family:x.family,f:[...x.f]}}
try{bankDb=await openBank()}catch{}
try{
 const batches=await readBank(HAND_KEY);
 if(Array.isArray(batches))handBatches=batches.slice(0,MAX_HAND_BATCHES).filter(b=>Array.isArray(b)&&b.length<=13&&b.length>0&&b.every(x=>names.has(x?.id)&&x.id!=="back"&&Array.isArray(x.f)&&x.f.length===FEATURE_SIZE&&x.f.every(v=>Number.isFinite(v)&&Math.abs(v)<2000)));
}catch{}
rebuildHandBank();
try{const data=await readBank(storageKey);if(Array.isArray(data))samples=data.filter(validSample).slice(0,MAX_SAMPLES).map(s=>({...cleanSample(s),...(s.localOnly===true?{localOnly:true}:{}),...(Number.isFinite(s.shareAfter)?{shareAfter:Math.min(s.shareAfter,Date.now()+UNDO_DELAY)}:{})}));}catch{}
for(const [id,label] of names){const o=document.createElement("option");o.value=id;o.textContent=label;$("label").append(o)}
$("label").value="7z";
for(const [id,label] of names){if(id==="back")continue;const o=document.createElement("option");o.value=id;o.textContent=label;$("hand-one-label").append(o);}
if($("edit-label"))for(const [id,name] of names){const o=document.createElement("option");o.value=id;o.textContent=name;$("edit-label").append(o)}
function makeSlots(count){resetHandFreeze();$("slots").replaceChildren();slots=Array.from({length:count},(_,i)=>{const b=document.createElement("button");b.className="slot";b.type="button";const title=document.createElement("strong");title.textContent="牌 "+(i+1);const canvas=document.createElement("canvas");canvas.width=60;canvas.height=80;const status=document.createElement("small");status.textContent="未確認";b.append(title,canvas,status);b.onclick=()=>{selected=i;if(handFrozen)$("hand-one-label").value="";slots.forEach((s,j)=>s.b.classList.toggle("active",i===j));$("learn").disabled=handMode()||!features[i]};$("slots").append(b);return {b,canvas,title,status}});
selected=0;slots[0].b.classList.add("active");features=[];stable=[];}
makeSlots(5);$("zone").value="dora";$("hand-preview").hidden=true;
let writeQueue=Promise.resolve();
function save(){
 const snapshot=structuredClone(samples);
 writeQueue=writeQueue.catch(()=>{}).then(()=>bankPut(storageKey,snapshot)).then(()=>{$("storage-status").textContent=""}).catch(()=>{$("storage-status").textContent="端末への保存に失敗しました。再読み込み前に特徴データを保存してください。"});
}
const COVERAGE_FAMILIES=[["dora","ドラ"],["wait","待ち牌"],["meld","副露牌"]];
const GROUPS=[["萬子","m"],["筒子","p"],["索子","s"],["字牌","z"],["裏面","back"]];
function filterTileChoices(select,f){if(!select)return;const old=select.value;for(const option of select.options){const valid=applicable(option.value,f);option.disabled=!valid;option.hidden=!valid}if(!applicable(old,f))select.value=RED_TILES.has(old)?"5"+old[1]:"7z";}
function countMap(){
 const map=new Map();
 for(const s of coverageSamples()){const key=s.family+"|"+s.id;map.set(key,(map.get(key)||0)+1)}
 return map;
}
const e=(tag,cls,content)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(content!=null)node.textContent=content;return node};
let classifierSamples=[];
function boundedExamples(list,limit=80){
 const groups=new Map();
 for(const s of list){const k=(s.family||"hand")+"|"+s.id;const group=groups.get(k)||[];if(!groups.has(k))groups.set(k,group);group.push(s);}
 return [...groups.values()].flatMap(g=>g.length<=limit?g:Array.from({length:limit},(_,i)=>g[Math.floor(i*(g.length-1)/(limit-1))]));
}
function counts(){
 classifierSamples=boundedExamples(coverageSamples());
 clearClassification();
 $("samples").textContent="見本 "+coverageSamples().length+" 件（初期 "+INITIAL_SAMPLES.length+" 件、端末 "+samples.length+" 件、共有 "+sharedSamples.length+" 件）";
 renderCoverage();renderManage();
}
function renderCoverage(){
 const map=countMap(),ids=[...names.keys()],filter=$("coverage-family").value||"all",missing=$("coverage-missing").checked;
 const families=filter==="all"?COVERAGE_FAMILIES:COVERAGE_FAMILIES.filter(([f])=>f===filter);
 const focus=$("coverage-summary");focus.replaceChildren();
 for(const [f,label] of COVERAGE_FAMILIES){
   const relevant=ids.filter(id=>applicable(id,f)),nums=relevant.map(id=>map.get(f+"|"+id)||0);
   const item=e("div","coverage-overview");item.append(e("strong",null,label),e("b",null,nums.filter(n=>n>0).length+" / "+relevant.length),e("small",null,"登録済み種類 ｜ "+nums.reduce((s,n)=>s+n,0)+"件 ／ 5件以上 "+nums.filter(n=>n>=5).length+"種"));focus.append(item);
 }
 const groups=$("coverage-groups");groups.replaceChildren();
 for(const [label,suit] of GROUPS){
   const group=e("div","coverage-group"),grid=e("div","coverage-grid");
   const list=ids.filter(id=>suit==="back"?id==="back":id.endsWith(suit));
   for(const id of list){
     const valid=families.filter(([f])=>applicable(id,f));
     if(!valid.length||missing&&!valid.some(([f])=>!map.get(f+"|"+id)))continue;
     const item=e("button","coverage-tile");item.type="button";item.title=names.get(id)+"を見本登録欄で選択";item.classList.toggle("selected",$("label").value===id);
     item.append(recognitionTile(id));
     const numbers=e("span","coverage-numbers");
     for(const [f,label] of valid){const n=map.get(f+"|"+id)||0;const row=e("span","coverage-count "+(n===0?"zero":n<5?"some":"ready"));row.append(e("span",null,label==="待ち牌"?"待ち":label==="副露牌"?"副露":label),e("b",null,String(n)));row.setAttribute("aria-label",label+" "+n+"件");numbers.append(row)}
     item.append(numbers);item.onclick=()=>{if(!applicable(id,family())){$("result").textContent="待ち牌は通常牌のみです。赤牌・裏面はドラ表示牌または副露牌を選択してください。";return}$("label").value=id;renderCoverage()};grid.append(item);
   }
   if(grid.childElementCount){group.append(e("h3",null,label),grid);groups.append(group)}
 }
 if(!groups.childElementCount)groups.append(e("p","coverage-empty","該当する未登録牌はありません。"));
}
$("coverage-family").onchange=renderCoverage;
$("coverage-missing").onchange=renderCoverage;
$("label").onchange=renderCoverage;
function setRect(r){resetHandFreeze();handRegionConfirmed=false;["x","y","w","h"].forEach((id,i)=>$(id).value=Number(r[i]).toFixed(2));stable=[]}
function rect(){const [x,y,w,h]=["x","y","w","h"].map(id=>Number($(id).value)/100);if([x,y,w,h].some(v=>!Number.isFinite(v))||x<0||y<0||w<=0||h<=0||x+w>1||y+h>1)return null;return {x,y,w,h}}
function dims(){return source===video?[video.videoWidth,video.videoHeight]:[source?.naturalWidth||0,source?.naturalHeight||0]}
function slotRect(i,r,count=slots.length,direction=axis()){
 const vertical=direction==="vertical",w=vertical?r.w:r.w/count,h=vertical?r.h/count:r.h;
 return {x:r.x+(vertical?0:i*w),y:r.y+(vertical?i*h:0),w,h};
}
function crop(i,r,W,H){const s=slotRect(i,r),sw=s.w*W*.91,sh=s.h*H*.94;return [s.x*W+(s.w*W-sw)/2,s.y*H+(s.h*H-sh)/2,sw,sh]}
function resizeCount(n){resetHandFreeze();handRegionConfirmed=false;
 const r=rect(),old=slots.length;
 if(r&&old&&n!==old){
  if(axis()==="vertical")r.h=Math.min(1-r.y,r.h*n/old);
  else r.w=Math.min(1-r.x,r.w*n/old);
  setRect([r.x*100,r.y*100,r.w*100,r.h*100]);
 }
 $("slot-count").value=n;makeSlots(n);render();
}
// Compact random-projection descriptor; no screenshots or tile art are
// saved to the repository. Deterministic signs and bins retain distances.
function project(rgb){
 const out=new Array(FEATURE_SIZE).fill(0),counts=new Array(FEATURE_SIZE).fill(0);
 for(let i=0;i<rgb.length;i++){let x=Math.imul(i+1,2654435761)>>>0;x^=x<<13;x^=x>>>17;x^=x<<5;x>>>=0;const bin=x%FEATURE_SIZE;out[bin]+=(x&256?1:-1)*(rgb[i]-128);counts[bin]++}
 return out.map((v,i)=>Math.round(v/Math.sqrt(counts[i]||1)));
}
function feature(i,r,W,H){
 const [x,y,w,h]=crop(i,r,W,H),angle=Number($("orientation").value)*Math.PI/180;
 fc.save();fc.clearRect(0,0,24,32);fc.translate(12,16);fc.rotate(-angle);
 const rotated=Math.abs(Number($("orientation").value))===90,dw=rotated?32:24,dh=rotated?24:32;
 fc.drawImage(source,x+w*.06,y+h*.05,w*.88,h*.9,-dw/2,-dh/2,dw,dh);fc.restore();
 const pixels=fc.getImageData(0,0,24,32).data,rgb=[];for(let k=0;k<pixels.length;k+=4)rgb.push(pixels[k],pixels[k+1],pixels[k+2]);return project(rgb);
}
function distance(a,b){let sum=0;for(let i=0;i<a.length;i++){const d=a[i]-b[i];sum+=d*d}return Math.sqrt(sum/a.length)/255}
function classify(f){
 const isHand=handMode(),fType=family(),key=(isHand?"hand":fType)+"|"+f.join(",");
 if(classificationCache.has(key))return classificationCache.get(key);
 const handRank=isHand?rankTileCandidates(f,handClassifier):[];
 const handBest=decideTile(handRank,.11);
 const rank=handBest?handRank:rankTileCandidates(f,classifierSamples,s=>s.family===fType);
 // Use meld examples only when no hand-specific confident match exists.
 // Do not loosen the original decision thresholds.
 const chosen=handBest||decideTile(rank,.16),best=isHand&&chosen?.id==="back"?null:chosen;
 const result=best?{...best,text:"候補 "+names.get(best.id),rank,source:handBest?"手牌見本":isHand?"副露見本":"登録見本"}:{id:null,text:rank.length?"判定保留":"見本なし",rank:rank.length?rank:handRank};
 if(classificationCache.size>=512)classificationCache.clear();
 classificationCache.set(key,result);return result;
}
function render(){
 if(handFrozen||!source)return;const [W,H]=dims();if(!W||!H)return;
 const pw=Math.min(960,W),ph=Math.round(pw*H/W);if(preview.width!==pw||preview.height!==ph){preview.width=pw;preview.height=ph}ctx.drawImage(source,0,0,pw,ph);
 const r=rect();if(!r){if(handMode())$("hand-result").textContent="範囲が画像の外に出ています。";features=[];$("learn").disabled=true;$("result").textContent="範囲が画像の外に出ています。";return}
 ctx.strokeStyle="#fadc7e";ctx.lineWidth=2;
 for(let i=0;i<slots.length;i++){const s=slotRect(i,r);ctx.strokeRect(s.x*preview.width,s.y*preview.height,s.w*preview.width,s.h*preview.height)}
 if(drag){ctx.strokeStyle="#64e8ff";ctx.strokeRect(drag.x*preview.width,drag.y*preview.height,(drag.endX-drag.x)*preview.width,(drag.endY-drag.y)*preview.height)}
 features=[];
 const labels=[],recognized=[];
 for(let i=0;i<slots.length;i++){
  const slot=slots[i],c=slot.canvas.getContext("2d");
  c.clearRect(0,0,60,80);const area=crop(i,r,W,H),scale=Math.min(60/area[2],80/area[3]),cw=area[2]*scale,ch=area[3]*scale;c.drawImage(source,...area,(60-cw)/2,(80-ch)/2,cw,ch);
  const f=feature(i,r,W,H);features.push(f);
  const p=classify(f);const last=stable[i];stable[i]={id:p.id,count:p.id&&last?.id===p.id?Math.min(last.count+1,9):1};
  slot.title.textContent=p.id?p.text:"牌 "+(i+1);slot.status.textContent=p.id?(stream&&stable[i].count<3?"確認中":"類似度 "+Math.round((1-p.distance)*100)+"% / "+p.source):p.text;
  if(handMode()&&!p.id&&p.rank?.length)slot.status.textContent="保留："+p.rank.slice(0,3).map(x=>names.get(x.id)+" "+Math.round((1-x.distance)*100)+"%").join(" / ");
  slot.b.title=p.rank?.slice(0,3).map(x=>names.get(x.id)+" "+Math.round((1-x.distance)*100)+"%").join(" / ")||p.text;
  if(p.id&&(!stream||stable[i].count>=3)&&p.id!=="back"){recognized.push(p.id);labels.push(family()==="dora"?names.get(p.id)+" → "+names.get(recognitionDora(p.id)):names.get(p.id));}
 }
 $("learn").disabled=handMode()||!features[selected];if(handMode())renderHandResult(recognized);else checkStatus("候補 "+recognized.length+" / "+slots.length+" 枚");$("result").textContent=labels.length?(family()==="dora"?"表示牌 → ドラの候補：":"牌の候補：")+labels.join(" ／ ")+"（本番未反映）":"候補なし（見本登録または範囲調整が必要）";
}
function release(){resetHandFreeze();handRegionConfirmed=false;$("hand-result").replaceChildren();clearInterval(timer);timer=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=null;source=null;stable=[];features=[];$("stop").disabled=true;$("learn").disabled=true;$("share").disabled=false}
function clearPreview(){checkStatus("画像または観戦画面を選択してください。");ctx.clearRect(0,0,preview.width,preview.height);for(const slot of slots){slot.canvas.getContext("2d").clearRect(0,0,60,80);slot.status.textContent="未確認"}$("result").textContent=""}
$("file").onchange=()=>{const file=$("file").files[0];if(!file)return;release();clearPreview();const img=new Image();objectURL=URL.createObjectURL(file);const url=objectURL;img.onload=()=>{if(objectURL!==url)return;source=img;$("capture-status").textContent=img.naturalWidth+" × "+img.naturalHeight+" / 静止画";render()};img.onerror=()=>{$("capture-status").textContent="画像を読み込めませんでした。"};img.src=url;$("file").value=""};
$("share").onclick=async()=>{release();clearPreview();try{if(!navigator.mediaDevices?.getDisplayMedia)throw Error("このブラウザは画面共有に対応していません");stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:3,max:5}},audio:false});const activeStream=stream;video.srcObject=stream;await video.play();source=video;$("share").disabled=true;$("stop").disabled=false;$("capture-status").textContent=video.videoWidth+" × "+video.videoHeight+" / 0.6秒ごとに候補を更新";stream.getVideoTracks()[0].addEventListener("ended",()=>{if(stream===activeStream){release();clearPreview();$("capture-status").textContent="共有終了"}},{once:true});timer=setInterval(render,600);render()}catch(e){release();clearPreview();$("capture-status").textContent="画面共有を開始できません："+e.message}};
$("stop").onclick=()=>{release();clearPreview();$("capture-status").textContent="共有終了"};
function selectZone(zone){$("zone").value=zone;handRegionConfirmed=false;$("hand-preview").hidden=!handMode();$("hand-result").replaceChildren();filterTileChoices($("label"),family());renderCoverage();const n=handMode()?13:zone==="dora"?5:zone==="wait-top"?2:1;$("slot-count").value=n;makeSlots(n);$("orientation").value="0";if($("axis"))$("axis").value="auto";setRect(handMode()?OBS_BOTTOM_HAND:presets[zone]||presets.obs);checkStatus(handMode()?"下側手牌のOBS初期座標を設定しました。":"範囲を設定しました。");render()}
$("zone").onchange=()=>selectZone($("zone").value);
$("slot-count").onchange=()=>resizeCount(Math.max(1,Math.min(37,Math.round(Number($("slot-count").value)||1))));
$("orientation").onchange=()=>{resetHandFreeze();handRegionConfirmed=false;stable=[];render()};
if($("axis"))$("axis").onchange=()=>{resetHandFreeze();handRegionConfirmed=false;stable=[];render()};
$("obs").onclick=()=>{selectZone("dora");setRect(presets.obs);render()};
$("raw").onclick=()=>{selectZone("dora");setRect(presets.raw);render()};
$("check").onclick=()=>{
 resetHandFreeze();if(!source){checkStatus("画像または観戦画面を先に選択してください。");return;}
 if(!rect()){checkStatus("認識範囲が画像の外に出ています。");return;}
 stable=[];if(handMode())handRegionConfirmed=true;
 checkStatus("認識を開始しました…");render();
};
$("hand-obs").onclick=()=>{selectZone("hand-custom");checkStatus("OBS下側13枚の範囲を設定しました。牌の絵柄が合っていれば「認識を確認」を押してください。");};
$("hand-melds").onchange=()=>render();
$("hand-freeze").onclick=()=>{
 const status=$("hand-training-status");
 if(!handMode()||!source||!rect()||slots.length<1||slots.length>13||features.length!==slots.length||features.some(f=>!Array.isArray(f)||f.length!==FEATURE_SIZE)){status.textContent="手牌の範囲を設定してから固定してください。";return;}
 handFrozen=features.map(f=>[...f]);$("hand-register-one").disabled=false;$("hand-one-label").disabled=false;$("hand-one-label").value="";$("hand-register").disabled=false;$("hand-resume").disabled=false;$("hand-freeze").disabled=true;
 status.textContent="固定しました。上の牌画像を左から順に確認し、全"+handFrozen.length+"枚の牌の種類を入力してください。";
 checkStatus("手牌の画像を固定中（見本登録）");
};
$("hand-resume").onclick=()=>{resetHandFreeze();stable=[];$("hand-training-status").textContent="画像認識を再開しました。";render();};
$("hand-register").onclick=async()=>{
 const status=$("hand-training-status");
 try{
  if(handSaving)return;
  if(!handFrozen)throw Error("先に手牌画像を固定してください。");
  const ids=parseHandLabels($("hand-notation").value);
  if(ids.length!==handFrozen.length)throw Error("固定画像は"+handFrozen.length+"枚です。入力は"+ids.length+"枚です。");
  const next=ids.map((id,i)=>({id,f:handFrozen[i]}));
  if(!confirm("表示された牌の順番と入力を確認しましたか？ この端末に"+ids.length+"枚を登録します。"))return;
  if(handBatches.length>=MAX_HAND_BATCHES)throw Error("手牌見本の上限（"+MAX_HAND_BATCHES+"回）です。");
  handSaving=true;$("hand-register").disabled=true;$("hand-register-one").disabled=true;$("hand-undo").disabled=true;
  const ok=await saveHandBatches([...handBatches,next]);handSaving=false;
  if(!ok){$("hand-register").disabled=!handFrozen;$("hand-register-one").disabled=!handFrozen;$("hand-undo").disabled=!handBatches.length;return;}
  status.textContent=ids.length+"枚を手牌専用の見本に登録しました。認識を再開します。";
  resetHandFreeze();stable=[];render();
 }catch(e){status.textContent=e.message;}
};
$("hand-register-one").onclick=async()=>{
 const status=$("hand-training-status");
 if(handSaving||!handFrozen)return;
 const id=$("hand-one-label").value,f=handFrozen[selected];
 if(!f||!names.has(id)||id==="back"){status.textContent="上の牌画像を選び、正しい牌を指定してください。";return;}
 if(handBatches.length>=MAX_HAND_BATCHES){status.textContent="手牌見本の上限です。";return;}
 if(!confirm("牌 "+(selected+1)+" を "+names.get(id)+" として登録しますか？"))return;
 handSaving=true;$("hand-register-one").disabled=true;$("hand-register").disabled=true;$("hand-undo").disabled=true;
 const ok=await saveHandBatches([...handBatches,[{id,f:[...f]}]]);
 handSaving=false;$("hand-register-one").disabled=!handFrozen;$("hand-register").disabled=!handFrozen;$("hand-undo").disabled=!handBatches.length;
 if(ok){status.textContent="1枚の手牌見本を登録しました。固定解除後に再認識します。";$("hand-one-label").value="";}
};
$("hand-undo").onclick=async()=>{
 if(handSaving||!handBatches.length||!confirm("最後にまとめて登録した手牌の見本を取り消しますか？"))return;
 handSaving=true;$("hand-undo").disabled=true;const ok=await saveHandBatches(handBatches.slice(0,-1));handSaving=false;$("hand-undo").disabled=!handBatches.length;
 if(ok){$("hand-training-status").textContent="直前の手牌登録を取り消しました。";stable=[];render();}
};
for(const id of ["x","y","w","h"])$(id).onchange=()=>{resetHandFreeze();handRegionConfirmed=false;stable=[];render()};
function point(e){let b=preview.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),y:Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))}}
preview.onpointerdown=e=>{if(!source)return;resetHandFreeze();handRegionConfirmed=false;const p=point(e);drag={...p,endX:p.x,endY:p.y};preview.setPointerCapture(e.pointerId)};
preview.onpointermove=e=>{if(!drag)return;const p=point(e);drag.endX=p.x;drag.endY=p.y;render()};
preview.onpointerup=e=>{if(!drag)return;const p=point(e),x=Math.min(drag.x,p.x),y=Math.min(drag.y,p.y),w=Math.abs(drag.x-p.x),h=Math.abs(drag.y-p.y);drag=null;if(w>.008&&h>.008)setRect([x*100,y*100,w*100,h*100]);render()};
preview.onpointercancel=()=>{drag=null;render()};
$("learn").onclick=()=>{if(handMode())return;const f=features[selected],id=$("label").value;if(!f||!names.has(id)||!applicable(id,family()))return;if(samples.length>=MAX_SAMPLES){$("samples").textContent="見本の上限は"+MAX_SAMPLES+"件です。特徴データを保存してから整理してください。";return}if(samples.some(s=>s.id===id&&s.family===family()&&distance(s.f,f)<.002)){$("samples").textContent="同じ見本は登録済みです。別の画像を使用してください。";return}const sample={id,family:family(),f:[...f],shareAfter:Date.now()+UNDO_DELAY};samples.push(sample);selectedLocal=sample;save();counts();requestSync();stable=[];render();if($("edit-status"))$("edit-status").textContent="登録しました。10秒間は共有前に取り消せます。"};
$("export").onclick=()=>{const blob=new Blob([JSON.stringify({version:2,zone:$("zone").value,rect:rect(),samples:samples.map(cleanSample)})],{type:"application/json"});const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="HOM-tile-samples.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)};
// Combine contributors' version-2 exports without exposing public writes to
// the official database. Exact descriptors cannot be counted twice.
function mergeSamples(doc){
 if(!doc||doc.version!==2||!Array.isArray(doc.samples)||doc.samples.length>MAX_SAMPLES)throw Error("対応している特徴データ（v2、最大"+MAX_SAMPLES+"件）を選んでください。");
 const key=s=>s.family+"|"+s.f.join(",");
 const seen=new Map();
 for(const s of [...INITIAL_SAMPLES,...samples]){const k=key(s);if(!seen.has(k))seen.set(k,new Set());seen.get(k).add(s.id)}
 const added=[];let duplicate=0,invalid=0,conflict=0,full=0;
 for(const s of doc.samples){
   if(!validSample(s)||!applicable(s.id,s.family)){invalid++;continue}
   const k=key(s),known=seen.get(k);
   if(known){if(known.has(s.id))duplicate++;else conflict++;continue}
   if(samples.length+added.length>=MAX_SAMPLES){full++;continue}
   added.push(cleanSample(s));seen.set(k,new Set([s.id]));
 }
 return {added,duplicate,invalid,conflict,full};
}
$("import-samples").onchange=async()=>{
 const input=$("import-samples"),file=input.files?.[0];input.value="";if(!file)return;
 const status=$("import-status");
 try{
   if(file.size>6000000)throw Error("ファイルが大きすぎます。特徴データは6MB以下にしてください。");
   const result=mergeSamples(JSON.parse(await file.text()));
   samples.push(...result.added);if(result.added.length)selectedLocal=samples.at(-1);save();counts();requestSync();stable=[];render();
   status.textContent=result.added.length+"件を追加 ／ 重複 "+result.duplicate+"件 ／ 不正 "+result.invalid+"件 ／ ラベル競合 "+result.conflict+"件"+(result.full?" ／ 上限で未追加 "+result.full+"件":"")+"。既存の見本は保持しています。";
 }catch(e){status.textContent="取り込めませんでした："+e.message}
};
$("reset").onclick=()=>{if(confirm("このブラウザ内で追加した見本を削除しますか？（初期見本・共有済み見本は残ります）")){samples=[];selectedLocal=null;save();counts();stable=[];render()}};

// Local correction UI. Shared records are immutable; never write edits/deletions
// to Firebase. A short grace period protects mistakes made just after learning.
function localRisk(s){
 if(!s)return false;
 let consent=false;try{consent=localStorage.getItem(PARTICIPATION_KEY)==="yes"}catch{}
 return sharedKeys.has(exactKey(s))||sendingSample===s||(!received&&consent&&!pendingDelay(s));
}
function localState(s){
 if(s.localOnly)return "端末のみ";
 if(localRisk(s))return received?"共有済み／送信中":"共有状態未確認";
 if(pendingDelay(s))return "共有前（取り消し可能）";
 return "未共有";
}
function renderManage(){
 const list=$("manage-sample"),editId=$("edit-label"),editFamily=$("edit-family");
 if(!list||!editId||!editFamily)return;
 const oldIndex=Number(list.value),prev=samples.includes(selectedLocal)?selectedLocal:null;
 if(!prev)selectedLocal=samples.at(-1)||null;
 list.replaceChildren();
 if(!samples.length){const o=e("option",null,"登録済みの見本はありません");o.value="";list.append(o)}
 else for(let i=samples.length-1;i>=0;i--){
  const s=samples[i],o=e("option",null,`#${i+1}  ${COVERAGE_FAMILIES.find(([f])=>f===s.family)?.[1]} / ${names.get(s.id)}（${localState(s)}）`);
  o.value=String(i);list.append(o);
 }
 const i=samples.indexOf(selectedLocal);list.value=i>=0?String(i):"";
 if(selectedLocal&&(oldIndex!==i||!prev||editId.dataset.sample!==String(i))){
  editId.value=selectedLocal.id;editFamily.value=selectedLocal.family;editId.dataset.sample=String(i);
 }
 filterTileChoices(editId,editFamily.value);
 list.disabled=!selectedLocal;editId.disabled=!selectedLocal;editFamily.disabled=!selectedLocal;
 $("undo-sample").disabled=!samples.length;$("delete-sample").disabled=!selectedLocal;$("correct-sample").disabled=!selectedLocal;
}
function selectLocal(){
 selectedLocal=samples[Number($("manage-sample").value)]||null;
 if(selectedLocal){$("edit-label").value=selectedLocal.id;$("edit-family").value=selectedLocal.family;$("edit-label").dataset.sample=$("manage-sample").value;filterTileChoices($("edit-label"),$("edit-family").value)}
}
function removeLocal(s){
 if(!s||!samples.includes(s))return;
 const risk=localRisk(s);
 if(!confirm((names.get(s.id)||"この牌")+"の登録を端末から削除しますか？"+(risk?" 共有済み・送信中の見本は取り消せません。":"")))return;
 samples.splice(samples.indexOf(s),1);selectedLocal=null;save();counts();stable=[];render();requestSync();
 $("edit-status").textContent=risk?"端末から削除しました。共有分は変更されません。":"端末から削除しました。未送信の見本は共有されません。";
}
function correctLocal(){
 const s=selectedLocal, id=$("edit-label").value,f=$("edit-family").value;
 if(!s||!names.has(id)||!["dora","wait","meld"].includes(f)||!applicable(id,f)){
  $("edit-status").textContent="待ち牌に赤牌・裏面は指定できません。";return;
 }
 if(s.id===id&&s.family===f){$("edit-status").textContent="変更はありません。";return}
 const risk=localRisk(s),replacement={...s,id,family:f};
 if(risk||s.localOnly){replacement.localOnly=true;delete replacement.shareAfter}
 else replacement.shareAfter=Date.now()+UNDO_DELAY;
 if(!confirm(names.get(s.id)+" → "+names.get(id)+" に端末内の見本を訂正しますか？"+(risk?" 共有済み・送信中の見本は変更されません。":"")))return;
 const i=samples.indexOf(s);if(i<0)return;samples[i]=replacement;selectedLocal=replacement;save();counts();stable=[];render();requestSync();
 $("edit-status").textContent=risk?"端末の見本を訂正しました。共有分は変更されません。":"端末の見本を訂正しました。";
}
if($("manage-sample")){
 $("manage-sample").onchange=selectLocal;
 $("edit-family").onchange=()=>filterTileChoices($("edit-label"),$("edit-family").value);
 $("undo-sample").onclick=()=>removeLocal(samples.at(-1));
 $("delete-sample").onclick=()=>removeLocal(selectedLocal);
 $("correct-sample").onclick=correctLocal;
}
function scheduleHeld(){
 clearTimeout(holdTimer);holdTimer=null;
 const delays=samples.filter(s=>canAutoShare(s)&&!sharedKeys.has(exactKey(s))).map(pendingDelay).filter(n=>n>0);
 if(delays.length)holdTimer=setTimeout(()=>{renderManage();requestSync()},Math.min(...delays)+50);
}
// Shared samples are deliberately isolated from scoring data. Use a named
// Firebase app so joining as a contributor never changes the operator login.
function setShareStatus(){
 const status=$("shared-status"),join=$("share-samples"),retry=$("retry-samples");if(!status)return;
 if(join)join.disabled=joinPending||!!shareClient;
 if(retry)retry.hidden=!shareClient||!connected||!received||syncing;
 const pending=samples.filter(s=>canAutoShare(s)&&!sharedKeys.has(exactKey(s))&&!INITIAL_SAMPLES.some(base=>exactKey(base)===exactKey(s))).length;
 const incompatible=samples.filter(s=>!shareable(s)).length;
 const localOnly=samples.filter(s=>s.localOnly).length;
 status.textContent=sharedError?sharedError:
 joinPending?"共有に接続中…":
 !shareClient?"未接続：この端末の登録状況を表示中":
 !connected?"オフライン：端末に保存済み。接続復旧後に再同期します":
 !received?"全員の見本を取得中…":
 syncing?"同期中：共有 "+sharedSamples.length+" 件":
 "リアルタイム共有中：共有 "+sharedSamples.length+" 件"+(pending?" ／ 未同期 "+pending+" 件":" ／ この端末の同期完了")+(incompatible?" ／ 非対応の特徴 "+incompatible+" 件（端末保持）":"")+(localOnly?" ／ 端末のみ "+localOnly+" 件":"");
 renderManage();
}
function readShared(snapshot,uid){
 const list=[],entries=snapshot.val()||{},mine=new Set();
 for(const [owner,records] of Object.entries(entries)){
   if(!records||typeof records!=="object")continue;
   for(const [slot,record] of Object.entries(records)){
     if(owner===uid)mine.add(slot);
     if(!record||typeof record.f!=="string"||record.f.length>1100)continue;
     const s={family:record.family,id:record.id,f:record.f.split(",").map(Number)};
     if(validSample(s)&&shareable(s))list.push(s);
   }
 }
 ownSlots=mine;sharedSamples=uniqueSamples(list);sharedKeys=new Set(sharedSamples.map(exactKey));
}
function requestSync(){
 scheduleHeld();if(!shareClient||!connected||!received){setShareStatus();return}
 if(syncing){again=true;return}
 void syncSamples();
}
async function syncSamples(){
 syncing=true;again=false;sharedError="";setShareStatus();
 try{
   const {database,ref,runTransaction,uid}=shareClient;
   let nextSlot=0;
   for(const s of [...samples]){
     if(!connected)break;
     const key=exactKey(s);
     if(!samples.includes(s)||!canAutoShare(s)||pendingDelay(s)||sharedKeys.has(key)||INITIAL_SAMPLES.some(base=>exactKey(base)===key))continue;
     let written=false;
     for(;nextSlot<MAX_SAMPLES;nextSlot++){
       const slot=String(nextSlot);if(ownSlots.has(slot))continue;
       if(!samples.includes(s)||!canAutoShare(s))break;
       sendingSample=s;const result=await runTransaction(ref(database,SHARED_PATH+"/"+uid+"/"+slot),current=>current===null?{id:s.id,family:s.family,f:s.f.join(",")}:undefined,{applyLocally:false});sendingSample=null;
       ownSlots.add(slot);
       if(result.committed){sharedKeys.add(key);written=true;break}
       if(sharedKeys.has(key)){written=true;break}
       if(!connected)break;
     }
     if(!written&&connected&&samples.includes(s)){sharedError="共有できる見本の上限に達しました。端末の見本は保持しています。";break}
   }
 }catch(e){sharedError="共有に失敗しました（"+(e.code||"通信エラー")+"）。端末の見本は保持しています。再同期してください。"}
 finally{sendingSample=null;syncing=false;counts();setShareStatus();scheduleHeld();if(again&&!sharedError&&connected)requestSync()}
}
async function joinShared(){
 if(shareClient||joinPending)return;
 joinPending=true;sharedError="";setShareStatus();
 try{
  const [{db:mainDb},appSdk,authSdk,dbSdk]=await Promise.all([
    import("./firebase-config.js"),
    import("https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js")
  ]);
  const appName="hom-tile-samples";
  const app=appSdk.getApps().find(a=>a.name===appName)||appSdk.initializeApp(mainDb.app.options,appName);
  const auth=authSdk.getAuth(app);await auth.authStateReady();
  const user=auth.currentUser|| (await authSdk.signInAnonymously(auth)).user;
  const database=dbSdk.getDatabase(app);
  shareClient={database,ref:dbSdk.ref,runTransaction:dbSdk.runTransaction,uid:user.uid};
  dbSdk.onValue(dbSdk.ref(database,".info/connected"),snapshot=>{
    connected=snapshot.val()===true;setShareStatus();if(connected)requestSync();
  });
  dbSdk.onValue(dbSdk.ref(database,SHARED_PATH),snapshot=>{
    readShared(snapshot,user.uid);received=true;counts();setShareStatus();requestSync();
  },error=>{received=false;sharedError="共有見本を取得できません（"+(error.code||"権限エラー")+"）。この端末の見本は保持しています。";setShareStatus()});
 }catch(e){shareClient=null;sharedError="共有の接続に失敗しました（"+(e.code||"通信エラー")+"）。端末保存は利用できます。"}
 finally{joinPending=false;setShareStatus()}
}
if($("share-samples"))$("share-samples").onclick=()=>{
 try{localStorage.setItem(PARTICIPATION_KEY,"yes")}catch{}
 void joinShared();
};
if($("retry-samples"))$("retry-samples").onclick=requestSync;
window.addEventListener("pagehide",release);setRect(presets.obs);filterTileChoices($("label"),family());counts();scheduleHeld();
if($("share-samples"))try{if(localStorage.getItem(PARTICIPATION_KEY)==="yes")void joinShared()}catch{}




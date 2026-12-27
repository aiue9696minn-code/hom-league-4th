// Only synthetic server-generated mock states are accepted on this page.
import {convertKansen} from "./kansen-data.js";
import {inferSeat,SEATS} from "./analysis.js";
import {MELD_LABELS} from "./observed-tiles.js";
const $=id=>document.getElementById(id), table=new URLSearchParams(location.search).get("table")==="B"?"B":"A";
const winds=["東","南","西","北"];
const tileLabel=id=>id?(/z$/.test(id)?"東南西北白發中"[Number(id[0])-1]:(id[0]==="0"?"赤五":"一二三四五六七八九"[Number(id[0])-1])+({m:"萬",p:"筒",s:"索"}[id[1]]||"")):"?";
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function tile(id,back=false){return node("span","tile"+(id?.[0]==="0"?" red":"")+(back?" face-down":""),tileLabel(id))}
function render(raw){
 if(raw.mock!==true)throw Error("Not mock");
 const result=convertKansen(raw,{table,bottom:0}),meta=result.meta,rows=result.tiles;
 $("tag").textContent=table+"卓 ｜ 模擬対局・検証専用";
 $("round").textContent=meta.round;
 $("honba").textContent=meta.honba+"本";
 $("sticks").textContent=meta.riichiSticks+"本";
 $("dora").replaceChildren(...rows.filter(r=>r.place==="ドラ表示").map(r=>tile(r.tile)));
 const cards=SEATS.map((seat,i)=>{
  const p=meta.players[seat],d=inferSeat(rows,seat,result.explicitMelds[seat]),card=node("article","player");
  const heading=node("div","heading"),wind=(i-(Number(meta.round[1])-1)+4)%4;
  heading.append(node("span","wind",winds[wind]),node("span","",p.name));
  const score=node("div","score",p.score.toLocaleString("ja-JP")),details=node("div","details"),wait=node("div","wait");
  const hold=meta.roundFinished?"局終了":d.state!=="ready"?"判定保留":d.waits.length?"形の待ち"+(d.furiten==="discard"?"・フリテン候補":""):"形の待ちなし";
  wait.append(node("div","label",hold));
  const waitRow=node("div","row");
  if(!meta.roundFinished&&d.state==="ready")waitRow.append(...d.waits.map(t=>tile(t)));
  wait.append(waitRow);
  const melds=node("div","melds");
  for(const g of result.explicitMelds[seat]){
   const group=node("div","meld"),r=node("div","row");
   group.append(node("div","label",MELD_LABELS[g.type]));
   r.append(...g.tiles.map((id,j)=>tile(id,g.type==="ankan"&&(j===0||j===3))));
   group.append(r);melds.append(group);
  }
  details.append(wait,melds);card.append(heading,score,details);return {wind,card};
 });
 $("players").replaceChildren(...cards.sort((a,b)=>a.wind-b.wind).map(x=>x.card));
 $("stage").classList.remove("hidden");
}
function scale(){const s=Math.min(innerWidth/1920,innerHeight/1080);$("stage").style.transform="scale("+s+")"}scale();addEventListener("resize",scale);
let last="",active=true;
addEventListener("pagehide",()=>{active=false});
async function poll(){
 if(!active)return;
 const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),1500);
 try{
  const r=await fetch("/api/mock-obs?table="+table,{cache:"no-store",signal:ctrl.signal});
  if(!r.ok)throw Error("Unavailable");
  const packet=await r.json();if(packet.mock!==true||!packet.data)throw Error("No mock session");
  const serialized=JSON.stringify(packet.data);if(serialized!==last){render(packet.data);last=serialized}
 }catch{last="";$("stage").classList.add("hidden");$("players").replaceChildren()}
 finally{clearTimeout(timeout);if(active)setTimeout(poll,500)}
}
poll();

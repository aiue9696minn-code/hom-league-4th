import {art,preloadTiles} from "./tile-art.js";
import {nextDora} from "./analysis.js";
import {MELD_LABELS} from "./observed-tiles.js";
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search);
const table=q.get("table")==="B"?"B":"A",session=q.get("session")||"";
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function render(packet){
 $("tag").textContent=table+"卓 ｜ 模擬・牌譜専用";
 $("notice").textContent=!packet?"認識結果を待機中":packet.countsReady?"未確認枚数の目安（王牌を含む）":"未確認枚数は判定保留";
 $("dora").replaceChildren(...(packet?.dora??[]).map(id=>art(id)));
 $("actualDora").replaceChildren(...(packet?.dora??[]).map(nextDora).filter(Boolean).map(id=>art(id)));
 $("players").replaceChildren(...(packet?.players??Array.from({length:4},(_,i)=>({name:["下側選手","右側選手","上側選手","左側選手"][i],score:null,state:"hold",waits:[],melds:[]}))).map(p=>{
  const card=node("article","player"),heading=node("div","heading"),score=node("div","score",p.score===null?"―":p.score.toLocaleString("ja-JP")),details=node("div","details"),wait=node("div","wait"),r=node("div","row"),melds=node("div","melds");
  heading.append(node("span","",p.name));
  let status=p.state==="ready"?(p.waits.length?"形の待ち":"形の待ちなし"):p.state==="drawn"?"打牌待ち":"判定保留";
  if(p.waits.length&&p.waits.every(w=>w.count!==null))status+=" ｜ 未確認 "+p.waits.reduce((s,w)=>s+w.count,0)+"枚";
  wait.append(node("div","label",status));
  for(const w of p.waits){const c=node("div","wait-copy");c.append(art(w.id),node("span","",w.count===null?"―":w.count+"枚"));r.append(c)}
  wait.append(r);
  for(const g of p.melds){const group=node("div","meld"),tiles=node("div","row");group.append(node("div","label",g.uncertain?"槓（種類未確定）":MELD_LABELS[g.type]));for(const t of g.tiles)tiles.append(art(t.id,t.back));group.append(tiles);melds.append(group)}
  details.append(wait,melds);card.append(heading,score,details);return card;
 }));
}
function scale(){const s=Math.min(innerWidth/1920,innerHeight/1080);$("stage").style.transform="scale("+s+")"}scale();addEventListener("resize",scale);
let last="",latest=null;
render(null);
preloadTiles().then(()=>render(latest));
async function poll(){
 try{const r=await fetch("/api/rehearsal?table="+table+"&session="+encodeURIComponent(session),{cache:"no-store"});if(!r.ok)throw Error();const p=await r.json();const data=JSON.stringify(p.data);if(data!==last){latest=p.data;render(latest);last=data}}
 catch{last="";latest=null;render(null)}
 finally{setTimeout(poll,500)}
}
poll();

import {art,preloadTiles} from "./tile-art.js";
import {nextDora} from "./analysis.js";
import {MELD_LABELS,baseTile} from "./observed-tiles.js";
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search);
const table=q.get("table")==="B"?"B":"A",session=q.get("session")||"";
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const names=["下側選手","右側選手","上側選手","左側選手"];
const sig=JSON.stringify;
const motion=!matchMedia("(prefers-reduced-motion: reduce)").matches;
function animate(el,cls){if(!motion)return;el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);el.addEventListener("animationend",()=>el.classList.remove(cls),{once:true});}
function setText(el,text){if(el.textContent!==text)el.textContent=text;}
const cards=names.map(name=>{
 const card=node("article","player"),heading=node("div","heading",name),score=node("div","score","―"),details=node("div","details"),wait=node("div","wait"),label=node("div","label","判定保留"),row=node("div","row"),melds=node("div","melds");
 wait.append(label,row);details.append(wait,melds);card.append(heading,score,details);$("players").append(card);
 return {card,heading,score,label,row,melds,waitNodes:new Map(),groups:[]};
});
function tileNode(t){
 const tile=art(t.id,t.back);
 if(t.turned&&!t.back){tile.classList.add("turned");tile.title=(tile.querySelector("img")?.alt||tile.textContent)+"（横向き）";}
 return tile;
}
function meldNode(g){
 const group=node("div","meld"),r=node("div","row");
 group.append(node("div","label",g.uncertain?"槓（種類未確定）":MELD_LABELS[g.type]));
 for(let i=0;i<g.tiles.length;i++){
  const t=g.tiles[i],lower=g.tiles[i+1];
  if(t.stacked&&lower?.turned&&!lower.stacked&&baseTile(t.id)===baseTile(lower.id)){
   const stack=node("div","called-stack");stack.append(tileNode(t),tileNode(lower));r.append(stack);i++;continue;
  }
  r.append(tileNode(t));
 }
 group.append(r);return group;
}
let doraKey="",previousEpoch=null;
function render(packet,{refresh=false}={}){
 const reset=packet?.epoch!==previousEpoch;
 previousEpoch=packet?.epoch;
 setText($("tag"),table+"卓 ｜ 模擬・牌譜専用");
 setText($("notice"),!packet?"認識結果を待機中":packet.countsReady?"未確認枚数の目安（王牌を含む）":packet.countsHeld?"未確認枚数・一部前回値":"未確認枚数は判定保留");
 const dora=packet?.dora??[],key=sig(dora);
 if(refresh||reset||key!==doraKey){
  $("dora").replaceChildren(...dora.map(id=>art(id)));$("actualDora").replaceChildren(...dora.map(nextDora).filter(Boolean).map(id=>art(id)));doraKey=key;
 }
 cards.forEach((c,i)=>{
  const p=packet?.players[i]??{name:names[i],score:null,state:"hold",waits:[],melds:[],held:false};
  if(reset){c.waitNodes.clear();c.row.replaceChildren();c.groups=[];c.melds.replaceChildren();}
  setText(c.heading,p.name);setText(c.score,p.score===null?"―":p.score.toLocaleString("ja-JP"));
  let status=p.held?"更新保留・前回の表示":p.state==="ready"?(p.waits.length?"形の待ち":"形の待ちなし"):p.state==="drawn"?"打牌待ち":"判定保留";
  if(p.waits.length&&p.waits.every(w=>w.count!==null))status+=" ｜ 未確認 "+p.waits.reduce((s,w)=>s+w.count,0)+"枚";
  setText(c.label,status);c.label.classList.toggle("held",p.held);
  const wanted=new Set(p.waits.map(w=>w.id));
  for(const [id,entry] of c.waitNodes)if(!wanted.has(id)){entry.el.remove();c.waitNodes.delete(id);}
  for(const [index,w] of p.waits.entries()){
   let entry=c.waitNodes.get(w.id);
   if(!entry){
    const el=node("div","wait-copy"),n=node("span","",""),tile=art(w.id);
    el.append(tile,n);entry={el,n,tile,count:undefined};c.waitNodes.set(w.id,entry);
    if(!refresh)animate(el,"tile-arrive");
   }else if(refresh){const tile=art(w.id);entry.tile.replaceWith(tile);entry.tile=tile;}
   // Keep the original tile DOM; only mutate the number that changed.
   if(entry.count!==w.count){
    const decreased=entry.count!==undefined&&entry.count!==null&&w.count!==null&&w.count<entry.count;
    setText(entry.n,w.count===null?"―":w.count+"枚");entry.count=w.count;
    if(decreased&&!refresh)animate(entry.n,"count-tick");
   }
   if(c.row.children[index]!==entry.el)c.row.insertBefore(entry.el,c.row.children[index]??null);
  }
  while(c.groups.length>p.melds.length){c.groups.pop().el.remove();}
  p.melds.forEach((g,j)=>{
   const key=sig(g),prior=c.groups[j];
   if(prior&&prior.key===key&&!refresh)return;
   const el=meldNode(g);
   if(prior)prior.el.replaceWith(el);else c.melds.append(el);
   c.groups[j]={key,el};if(!refresh)animate(el,"meld-enter");
  });
 });
}
function scale(){const s=Math.min(innerWidth/1920,innerHeight/1080);$("stage").style.transform="scale("+s+")"}scale();addEventListener("resize",scale);
let last="",latest=null;
render(null);
preloadTiles().then(()=>render(latest,{refresh:true}));
async function poll(){
 try{const r=await fetch("/api/rehearsal?table="+table+"&session="+encodeURIComponent(session),{cache:"no-store"});if(!r.ok)throw Error();const p=await r.json();const data=sig(p.data);if(data!==last){latest=p.data;render(latest);last=data}}
 catch{if(last!==""){last="";latest=null;render(null);}}
 finally{setTimeout(poll,500)}
}
poll();

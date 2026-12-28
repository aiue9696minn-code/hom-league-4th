import {setWaitPage,advanceWaitPage,visibleWaitIds,PAGE_SIZE} from "./wait-pages.js";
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
function setText(el,text){const value=String(text);if(el.textContent!==value)el.textContent=value;}
const cards=names.map((name,i)=>{
 const card=node("article","player"),heading=node("div","heading"),team=node("div","team","チーム名"),identity=node("div","identity"),seat=node("span","seat",""),playerName=node("div","player-name",name),score=node("div","score","―"),wait=node("div","wait"),label=node("div","wait-label",""),row=node("div","row"),melds=node("div","melds");
 wait.append(label,row);identity.append(seat,playerName);heading.append(team,identity);card.append(wait,heading,score,melds);$("players").append(card);
 return {card,heading,team,seat,playerName,score,previousScore:null,wait,label,row,melds,waitNodes:new Map(),groups:[],pageState:null};
});
function fitWait(c,n){
 const cols=Math.max(1,Math.min(PAGE_SIZE,n));
 // A pair consists of the face (0.75h) and one digit (~0.62h).
 const h=Math.min(66,Math.floor((393-4*(cols-1))/(1.55*cols)));
 c.row.style.setProperty("--cols",String(cols));c.row.style.setProperty("--h",h+"px");
}
function renderPage(c,animatePage=false){
 const ids=visibleWaitIds(c.pageState),wanted=new Set(ids);
 for(const el of [...c.row.children])if(!wanted.has(el.dataset.tileId))el.remove();
 ids.forEach((id,i)=>{
  const entry=c.waitNodes.get(id);if(!entry)return;
  if(c.row.children[i]!==entry.el)c.row.insertBefore(entry.el,c.row.children[i]??null);
 });
 if(animatePage&&ids.length)animate(c.row,"tile-arrive");
}
setInterval(()=>{
 const now=performance.now();
 for(const c of cards){
  const next=advanceWaitPage(c.pageState,now);
  if(next&&next!==c.pageState){c.pageState=next;renderPage(c,true);}
 }
},250);
function fitMelds(c,groups){
 const units=groups.reduce((n,g)=>n+g.tiles.filter(t=>!t.stacked).reduce((sum,t)=>sum+(t.turned?1:.75),0),0);
 const stacked=groups.some(g=>g.tiles.some(t=>t.stacked));
 const h=Math.min(stacked?35:58,Math.floor((433-Math.max(0,groups.length-1)*5-16)/Math.max(1,units)));
 c.melds.style.setProperty("--mh",Math.max(25,h)+"px");
}
function tileNode(t){
 const tile=art(t.id,t.back);
 if(t.turned&&!t.back){tile.classList.add("turned");tile.title=(tile.querySelector("img")?.alt||tile.textContent)+"（横向き）";}
 return tile;
}
function meldNode(g){
 const group=node("div","meld"),r=node("div","row");
 group.title=g.uncertain?"槓（種類未確定）":(MELD_LABELS[g.type]||"副露");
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
function render(packet,{refresh=false,delayed=false}={}){
 const reset=packet?.epoch!==previousEpoch;
 previousEpoch=packet?.epoch;
 setText($("round"),packet?.metadata?.round??"牌譜確認");
 $("round").classList.toggle("long",!!(packet?.metadata?.round?.length>3)||!packet?.metadata);
 setText($("honba"),packet?.metadata?.honba??"―");setText($("sticks"),packet?.metadata?.sticks??"―");
 setText($("tag"),table+"卓 ｜ 模擬・牌譜専用");
 setText($("notice"),delayed?"受信遅延・再接続中":!packet?"認識結果を待機中":packet.stale?"認識更新待ち（前回値）":packet.roundPending?"局切り替え確認中":packet.metadataPending?"運営データ確認待ち":packet.doraHeld?"ドラ判定保留":packet.countsReady?"未確認枚数の目安（王牌を含む）":packet.countsHeld?"未確認枚数・一部前回値":"未確認枚数は判定保留");
 const dora=packet?.dora??[],key=sig(dora);
 if(refresh||reset||key!==doraKey){
  $("actualDora").replaceChildren(...dora.map(nextDora).filter(Boolean).map(id=>art(id)));doraKey=key;
 }
 cards.forEach((c,i)=>{
  const p=packet?.players[i]??{name:names[i],score:null,state:"hold",waits:[],melds:[],held:false};
  if(reset){c.waitNodes.clear();c.row.replaceChildren();c.pageState=null;c.groups=[];c.melds.replaceChildren();}
  setText(c.team,p.team||"チーム名");setText(c.seat,p.seat||"");setText(c.playerName,p.name);c.card.classList.toggle("dealer",p.seat==="東");
  const scoreText=p.score===null?"―":p.score.toLocaleString("ja-JP");setText(c.score,scoreText);
  c.score.classList.toggle("long",scoreText.length>=7);c.score.classList.toggle("negative",p.score!==null&&p.score<0);
  if(!reset&&!refresh&&c.previousScore!==null&&p.score!==null&&p.score!==c.previousScore)animate(c.score,"score-tick");c.previousScore=p.score;
  setText(c.label,p.waits.length?"待ち":"");c.wait.classList.toggle("held",!!(p.waitHeld&&p.state==="hold"));
  c.card.classList.toggle("stale",delayed||!!packet?.stale);
  c.wait.title=p.waitHeld?"前回の待ち表示":packet?.countsHeld?"枚数は一部前回値":"未確認枚数の目安";
  fitWait(c,p.waits.length);fitMelds(c,p.melds);
  const wanted=new Set(p.waits.map(w=>w.id));
  for(const [id,entry] of c.waitNodes)if(!wanted.has(id)){entry.el.remove();c.waitNodes.delete(id);}
  for(const w of p.waits){
   let entry=c.waitNodes.get(w.id);
   if(!entry){
    const el=node("div","wait-copy"),n=node("span","wait-num",""),tile=art(w.id);
    el.dataset.tileId=w.id;el.append(tile,n);entry={el,n,tile,count:undefined};c.waitNodes.set(w.id,entry);
    
   }else if(refresh){const tile=art(w.id);entry.tile.replaceWith(tile);entry.tile=tile;}
   // Keep the original tile DOM; only mutate the number that changed.
   if(entry.count!==w.count){
    const changed=entry.count!==undefined&&entry.count!==null&&w.count!==null&&w.count!==entry.count;
    setText(entry.n,w.count===null?"―":String(w.count));entry.count=w.count;
    if(changed&&!refresh&&entry.el.isConnected)animate(entry.n,"count-tick");
   }
     }
  const previousPage=c.pageState;c.pageState=setWaitPage(previousPage,p.waits,performance.now());
  renderPage(c,!refresh&&previousPage!==c.pageState&&!!p.waits.length);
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
let last="",latest=null,lastOK=0,lastDelay=false,lastSeq=-2;
render(null);
preloadTiles().then(()=>render(latest,{refresh:true,delayed:lastDelay}));
async function poll(){
 const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),4500);
 let retryDelay=0;
 try{
  const r=await fetch("/api/rehearsal?table="+table+"&session="+encodeURIComponent(session)+"&wait=1&since="+lastSeq,{cache:"no-store",signal:ctrl.signal});if(!r.ok)throw Error();
  const p=await r.json();lastOK=Date.now();
  if(Number.isSafeInteger(p.seq))lastSeq=p.seq;else retryDelay=300;
  const delayed=p.ageMs!==null&&p.ageMs>15000;
  const data=sig(p.data);if(data!==last||delayed!==lastDelay){latest=p.data;render(latest,{delayed});last=data;lastDelay=delayed;}
 }catch{
  const keep=latest&&Date.now()-lastOK<15000;
  if(!keep&&latest){latest=null;last="";}
  if(!lastDelay||!keep)render(latest,{delayed:true});
  lastDelay=true;retryDelay=1000;
 }finally{
  clearTimeout(timeout);
  // The server waits for a new sequence; no periodic 300 ms wait needed.
  if(retryDelay)setTimeout(poll,retryDelay);else poll();
 }
}
poll();

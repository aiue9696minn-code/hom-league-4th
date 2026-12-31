import {createConditionsPanel} from "./conditions-panel.js?v=138";
import {allLastConditions} from "./match-conditions.js";
import {RESULT_TIMING,resultFrame,resultDelay} from "./presentation-timing.js";
import {setWaitPage,advanceWaitPage,visibleWaitIds,PAGE_SIZE} from "./wait-pages.js";
import {art,preloadTiles} from "./tile-art.js?v=1470";
import {nextDora} from "./analysis.js";
import {MELD_LABELS,baseTile} from "./observed-tiles.js";
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search);
const table=q.get("table")==="B"?"B":"A",session=q.get("session")||"";
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const names=["下側選手","右側選手","上側選手","左側選手"];
const sig=JSON.stringify;
const motion=!matchMedia("(prefers-reduced-motion: reduce)").matches;
const animations=new WeakMap();
function animate(el,cls,duration=1500){if(!motion&&cls!=="active")return;let timers=animations.get(el);if(!timers){timers=new Map();animations.set(el,timers);}clearTimeout(timers.get(cls));if(el.classList.contains(cls)){el.classList.remove(cls);cancelAnimationFrame(timers.get(cls+"-frame")||0);timers.set(cls+"-frame",requestAnimationFrame(()=>{el.classList.add(cls);timers.delete(cls+"-frame");}));}else el.classList.add(cls);timers.set(cls,setTimeout(()=>{el.classList.remove(cls);timers.delete(cls);},duration));}
function setText(el,text){const value=String(text);if(el.textContent!==value)el.textContent=value;}
const cards=names.map((name,i)=>{
 const card=node("article","player"),heading=node("div","heading"),team=node("div","team","チーム名"),identity=node("div","identity"),seat=node("span","seat",""),playerName=node("div","player-name",name),score=node("div","score","―"),wait=node("div","wait"),label=node("div","wait-label",""),row=node("div","row"),melds=node("div","melds");
 const teamLine=node("div","team-line"),flag=node("span","status-flag",""),scoreWrap=node("div","score-wrap"),delta=node("span","score-delta","");
 const announcement=node("div","riichi-announcement","立直"),waitContent=node("div","wait-content");
 waitContent.append(label,row);wait.append(waitContent,delta);identity.append(seat,playerName);teamLine.append(team,flag);heading.append(teamLine,identity);scoreWrap.append(score);card.append(wait,heading,scoreWrap,melds,announcement);$("players").append(card);
 return {card,heading,team,seat,playerName,score,scoreWrap,delta,flag,announcement,previousFlag:"",previousScore:null,id:null,wait,label,row,melds,waitNodes:new Map(),emptyTimer:0,groups:[],pageState:null};
});
function fitWait(c,n){
 const cols=Math.max(1,Math.min(PAGE_SIZE,n));
 // A pair consists of the face (0.75h) and one digit (~0.62h).
 const available=c.wait.classList.contains("furiten")||c.wait.classList.contains("no-yaku")?373:393;
 const h=Math.min(70,Math.floor((available-6*(cols-1)-2)/(1.45*cols)));
 c.row.style.setProperty("--cols",String(cols));c.row.style.setProperty("--h",h+"px");
}
function renderPage(c,animatePage=false){
 const ids=visibleWaitIds(c.pageState),wanted=new Set(ids);
 for(const el of [...c.row.children])if(!wanted.has(el.dataset.tileId))el.remove();
 ids.forEach((id,i)=>{
  const entry=c.waitNodes.get(id);if(!entry)return;
  if(c.row.children[i]!==entry.el)c.row.insertBefore(entry.el,c.row.children[i]??null);
 });
 // Only new tile nodes fade in; no whole-row flash on count/status updates.
}
setInterval(()=>{
 const now=performance.now();
 for(const c of cards){
  const next=advanceWaitPage(c.pageState,now);
  if(next&&next!==c.pageState){c.pageState=next;renderPage(c,true);}
 }
},500);
function fitMelds(c,groups){
 const units=groups.reduce((n,g)=>n+g.tiles.filter(t=>!t.stacked).reduce((sum,t)=>sum+(t.turned?1:.75),0),0);
 const stacked=groups.some(g=>g.tiles.some(t=>t.stacked));
 const h=Math.min(stacked?43:64,Math.floor((433-Math.max(0,groups.length-1)*5-16)/Math.max(1,units)));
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
   const stack=node("div","called-stack");stack.append(tileNode({...t,turned:true}),tileNode(lower));r.append(stack);i++;continue;
  }
  r.append(tileNode(t));
 }
 group.append(r);return group;
}
let doraKey="",previousEpoch=null,previousRound="",previousMatch=null,recentPacket=null;
const fmt=n=>n==null?"―":n.toLocaleString("ja-JP");
function displayScore(c,n){const text=fmt(n);setText(c.score,text);c.score.classList.toggle("long",text.length>=7);c.score.classList.toggle("negative",n!==null&&n<0);}
function clearTransfer(c){c.wait.classList.remove("result-hide");c.delta.className="score-delta";setText(c.delta,"");}
let activeEvent=null,eventTimer=0,seenEvents=new Set(),phaseWin=false;
function showWin(show){
 if(phaseWin===show)return;
 phaseWin=show;
 const win=$("winView");
 win.classList.toggle("visible",show);
 win.setAttribute("aria-hidden",String(!show));
}
const showConditions=createConditionsPanel(document.getElementById("conditionsPanel"));
function renderRound(packet,refresh=false){
 const matchKey=packet?.metadata?.key??null,roundKey=packet?.metadata?sig([packet.metadata.round,packet.metadata.honba]):"";
 const sameMatch=!!matchKey&&matchKey===previousMatch;
 if(!refresh&&sameMatch&&previousRound&&roundKey&&previousRound!==roundKey){
  const prior=JSON.parse(previousRound);
  setText($("roundOld"),prior[0]+(prior[1]?" "+prior[1]+"本場":""));
  setText($("roundNext"),packet.metadata.round);
  setText($("roundNextHonba"),packet.metadata.honba+"本場");
  animate($("roundBanner"),"active",3000);animate(document.querySelector(".info-panel"),"round-enter",3000);
 }
 const isAllLast=String(packet?.metadata?.round||"").replace("４","4")==="南4局";
 if(isAllLast){
  const meta=packet.metadata;
  let rows=meta.conditions;
  // Old or incomplete packets may omit computed conditions. Calculate
  // the individual conditions locally from the authoritative scores.
  if(!Array.isArray(rows)||rows.length!==4){
   try{rows=allLastConditions({players:packet.players,honba:meta.honba,kyotaku:meta.kyotaku??meta.sticks});}catch{rows=[];}
  }
  showConditions(matchKey+roundKey,rows);
 }else if(packet?.metadata||!packet?.metadataPending)showConditions(null);
 previousRound=roundKey;previousMatch=matchKey;
 setText($("round"),packet?.metadata?.round??"牌譜確認");
 $("round").classList.toggle("long",!!(packet?.metadata?.round?.length>3)||!packet?.metadata);
 setText($("honba"),packet?.metadata?.honba??"―");setText($("sticks"),packet?.metadata?.sticks??"―");
 const dora=packet?.dora??[],key=sig(dora);
 if(refresh||key!==doraKey){$("actualDora").replaceChildren(...dora.map(nextDora).filter(Boolean).map(id=>art(id)));doraKey=key;}
}
function stopEvent(){
 if(eventTimer){clearTimeout(eventTimer);eventTimer=0;}
 activeEvent=null;showWin(false);
 for(const c of cards){clearTransfer(c);displayScore(c,c.previousScore);const p=recentPacket?.players.find(p=>p.id===c.id);if(p){setText(c.seat,p.seat||"");c.card.classList.toggle("dealer",p.seat==="東");}}
 renderRound(recentPacket);
}
function eventTick(){
 const e=activeEvent;if(!e)return;
 if(eventTimer){clearTimeout(eventTimer);eventTimer=0;}
 const ms=Date.now()-e.start-350,frame=resultFrame(e.kind,ms);
 if(frame.done){stopEvent();return;}
 showWin(frame.showWin);
 for(const c of cards){
  const row=e.rows.find(r=>r.id===c.id);if(!row)continue;
  const diff=row.to-row.from,show=!frame.restore&&diff!==0&&(diff>0?frame.gains:frame.losses);
  // The 70px score never moves; the transfer lives in the reserved wait row.
  displayScore(c,Math.round(row.from+diff*frame.progress));
  c.wait.classList.toggle("result-hide",frame.waitHidden);
  c.delta.classList.toggle("visible",show);
  c.delta.classList.toggle("gain",diff>0);c.delta.classList.toggle("loss",diff<0);
  if(show)setText(c.delta,(diff>0?"+":"")+fmt(diff));
  
 }
 if(activeEvent)eventTimer=setTimeout(eventTick,resultDelay(e.kind,ms));
}
function fitResultTags(el){
 const tags=[...el.children];for(const t of tags)t.style.fontSize="";
 if(!tags.length||!el.clientHeight)return;
 const start=parseFloat(getComputedStyle(tags[0]).fontSize);
 for(let f=start;el.scrollHeight>el.clientHeight+1&&f>15;){
  f-=2;for(const t of tags)t.style.fontSize=f+"px";
 }
}
function receiveEvent(packet,delayed){
 const e=packet?.metadata?.event,match=packet?.metadata?.key||"",key=e?match+"|"+e.key:"";
 if(delayed||!match||!e){if(activeEvent)stopEvent();return;}
 if(activeEvent&&(activeEvent.key!==e.key||activeEvent.match!==match))stopEvent();
 if(activeEvent){eventTick();return;}
 if(seenEvents.has(key))return;
 seenEvents.add(key);if(seenEvents.size>80)seenEvents.delete(seenEvents.values().next().value);
 const age=Date.now()-e.at;if(age< -5000||age>=(e.kind==="win"?RESULT_TIMING.end+350:RESULT_TIMING.drawEnd+350))return;
 if(!cards.every(c=>e.rows.some(r=>r.id===c.id)))return;
 activeEvent={...e,start:age<=5000?Date.now():e.at};
 for(const c of cards){c.announcement.classList.remove("active");c.card.classList.remove("riichi-enter");}
 if(e.kind==="win"){
  $("winWinner").style.setProperty("--team-color",e.color);
  setText($("winRound"),e.round);setText($("winTeam"),e.team);setText($("winName"),e.name);setText($("winPoints"),fmt(e.base)+"点");setText($("winPayment"),e.payment);setText($("winTotal"),"本場・供託込み："+fmt(e.total)+"点");setText($("winValue"),e.value);
  $("winYaku").replaceChildren(...e.yaku.map(y=>node("span","yaku-tag",y)));$("winYaku").classList.toggle("many",e.yaku.length>10);$("winYaku").classList.toggle("dense",e.yaku.length>18);fitResultTags($("winYaku"));
 }
 eventTick();
}
function render(packet,{refresh=false,delayed=false}={}){
 const reset=packet?.epoch!==previousEpoch||!!packet?.roundPending;
 const incoming=packet?.metadata?.event,match=packet?.metadata?.key;
 const age=incoming?Date.now()-incoming.at:Infinity;
 const freshEvent=incoming&&!delayed&&age>=-5000&&age<(incoming.kind==="win"?RESULT_TIMING.end+350:RESULT_TIMING.drawEnd+350)&&!seenEvents.has(match+"|"+incoming.key)?incoming:null;
 const freeze=activeEvent?.match===match?activeEvent:freshEvent;
 previousEpoch=packet?.epoch;
 recentPacket=packet;
 setText($("tag"),table+"卓 ｜ 模擬・牌譜専用");
 setText($("notice"),delayed?"受信遅延・再接続中":!packet?"認識結果を待機中":packet.stale?"認識更新待ち（前回値）":packet.roundPending?"局切り替え確認中":packet.metadataPending?"運営データ確認待ち":packet.doraHeld?"ドラ判定保留":packet.countsReady?"未確認枚数の目安（王牌を含む）":packet.countsHeld?"未確認枚数・一部前回値":"未確認枚数は判定保留");
 cards.forEach((c,i)=>{
  const p=packet?.players[i]??{name:names[i],score:null,state:"hold",waits:[],melds:[],held:false};
  if(reset||c.id!==null&&c.id!==p.id){clearTimeout(c.emptyTimer);c.emptyTimer=0;c.row.classList.remove("wait-leave");c.waitVisual=null;c.waitNodes.clear();c.row.replaceChildren();c.pageState=null;c.groups=[];c.melds.replaceChildren();}
  const seat=freeze?.rows.find(r=>r.id===p.id)?.seat||p.seat||"";setText(c.team,p.team||"チーム名");setText(c.seat,seat);setText(c.playerName,p.name);c.card.classList.toggle("dealer",seat==="東");
  const samePlayer=c.id!==null&&c.id===p.id;
  c.id=p.id??null;
  const color=/^#[0-9a-f]{6}$/i.test(p.teamColor||"")?p.teamColor:"#354761";
  if(c.color!==color){c.color=color;c.card.style.setProperty("--team-color",color);}
  const hasOpen=p.open===true||p.melds.some(g=>g.type!=="ankan"),flag=p.riichi===true?"riichi":hasOpen?"open":"";
  c.flag.classList.toggle("riichi",flag==="riichi");c.flag.classList.toggle("open",flag==="open");setText(c.flag,flag==="riichi"?"立直":flag==="open"?"副露":"");c.card.classList.toggle("riichi",flag==="riichi");
  if(!refresh&&flag&&flag!==c.previousFlag&&samePlayer&&!activeEvent){
   if(flag==="riichi"){animate(c.announcement,"active",3000);animate(c.card,"riichi-enter",3000);}
   else if(!reset)animate(c.flag,"status-flag-enter",1200);
  }
  if(flag!=="riichi")c.announcement.classList.remove("active");
  c.previousFlag=flag;
  if(!freeze)displayScore(c,p.score);
  if(!freeze&&!reset&&!refresh&&c.previousScore!==null&&p.score!==null&&p.score!==c.previousScore&&samePlayer)animate(c.score,"score-tick");c.previousScore=p.score;
  const validStatus=!packet?.roundPending;
  const key=sig([packet?.epoch,packet?.metadata?.key,packet?.metadata?.round,packet?.metadata?.honba,p.id??i,p.waits.map(w=>w.id),p.melds]);
  const canReuse=validStatus&&(p.waitHeld||delayed||packet?.stale)&&c.waitVisual?.key===key;
  const priorVisual=c.waitVisual?.key===key?c.waitVisual:null;
  const visual=canReuse?c.waitVisual:{key,furiten:validStatus&&p.waits.length>0&&(p.furiten==="yes"||p.furiten==="unknown"&&!!priorVisual?.furiten),
   gray:validStatus?p.waits.filter(w=>p.yakuStatus==="no"||w.role==="no"||w.role==="unknown"&&p.yakuStatus!=="yes"&&priorVisual?.gray.includes(w.id)).map(w=>w.id):[]};
  if(!validStatus||!p.waits.length)c.waitVisual=null;
  else if(!p.waitHeld)c.waitVisual=visual;
  const furiten=visual.furiten,noYaku=p.waits.length>0&&visual.gray.length===p.waits.length;
  c.wait.classList.toggle("furiten",furiten);
  // The background/label has one state only; individual tiles carry their
  // independent gray status, so both cannot compete for the same label.
  c.wait.classList.toggle("no-yaku",noYaku&&!furiten);
  setText(c.label,p.waits.length?(furiten?"フリテン":noYaku?"役なし":"待ち"):"");
  c.wait.classList.toggle("held",!!p.waitHeld);
  c.card.classList.toggle("stale",delayed||!!packet?.stale);
  c.wait.title=furiten&&p.missedRiichi?"立直後の見逃しフリテン（牌譜の進行から推定）":p.waitHeld?"前回の待ち表示":packet?.countsHeld?"枚数は一部前回値":"未確認枚数の目安";
  fitWait(c,p.waits.length);fitMelds(c,p.melds);
  const wanted=new Set(p.waits.map(w=>w.id));
  if(c.emptyTimer&&wanted.size){clearTimeout(c.emptyTimer);c.emptyTimer=0;c.row.classList.remove("wait-leave");}
  const fadeEmpty=!reset&&!wanted.size&&c.waitNodes.size>0;
  if(fadeEmpty&&!c.emptyTimer){
   c.row.classList.add("wait-leave");
   c.emptyTimer=setTimeout(()=>{c.emptyTimer=0;c.row.replaceChildren();c.waitNodes.clear();c.row.classList.remove("wait-leave");c.pageState=null;},180);
  }
  c.wait.classList.toggle("has-tiles",wanted.size>0);
  for(const [id,entry] of c.waitNodes)if(!fadeEmpty&&!wanted.has(id)){entry.el.remove();c.waitNodes.delete(id);}
  for(const w of p.waits){
   let entry=c.waitNodes.get(w.id);
   if(!entry){
    const el=node("div","wait-copy"),n=node("span","wait-num",""),tile=art(w.id);
    el.dataset.tileId=w.id;el.append(tile,n);if(!refresh&&!reset)el.classList.add("wait-new");entry={el,n,tile,count:undefined};c.waitNodes.set(w.id,entry);
    
   }else if(refresh){const tile=art(w.id);entry.tile.replaceWith(tile);entry.tile=tile;}
   entry.el.classList.toggle("no-yaku",visual.gray.includes(w.id));
   entry.el.title=visual.gray.includes(w.id)?"通常のロン役なし（門前ツモ・偶然役は別）":"";
   // Keep the original tile DOM; only mutate the number that changed.
   if(entry.count!==w.count){
    const changed=entry.count!==undefined&&entry.count!==null&&w.count!==null&&w.count!==entry.count;
    setText(entry.n,w.count===null?"―":String(w.count));entry.count=w.count;
    // A changed number is immediately visible, without flashing or rescaling.
   }
     }
  if(!fadeEmpty){const previousPage=c.pageState;c.pageState=setWaitPage(previousPage,p.waits,performance.now());
  renderPage(c,false);if(!refresh&&!reset&&previousPage&&previousPage.key!==c.pageState.key&&p.waits.length)animate(c.row,"wait-swap",240);}
  while(c.groups.length>p.melds.length){c.groups.pop().el.remove();}
  p.melds.forEach((g,j)=>{
   const key=sig(g),prior=c.groups[j];
   if(prior&&prior.key===key&&!refresh)return;
   const el=meldNode(g);
   if(prior)prior.el.replaceWith(el);else c.melds.append(el);
   c.groups[j]={key,el,type:g.type};if(!refresh){animate(el,"meld-enter");if(flag==="open"&&g.type!=="ankan"&&(!prior||prior.type==="pon"&&g.type==="kakan")&&!reset)animate(c.flag,"status-flag-enter",1200);}
  });
 });
 receiveEvent(packet,delayed);
 if(!activeEvent||!previousRound)renderRound(packet,refresh);
}
function scale(){const s=Math.min(innerWidth/1920,innerHeight/1080);$("stage").style.transform=s===1?"none":"scale("+s+")"}scale();addEventListener("resize",scale);
let last="",latest=null,lastOK=0,lastDelay=false,lastSeq=-2,sourceIdentity=null;
render(null);
preloadTiles().then(()=>render(latest,{refresh:true,delayed:lastDelay}));
async function poll(){
 const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),4500);
 let retryDelay=0;
 try{
  const r=await fetch("/api/rehearsal?table="+table+(session?"&session="+encodeURIComponent(session):"")+"&wait=1&since="+lastSeq,{cache:"no-store",signal:ctrl.signal});if(!r.ok)throw Error();
  const p=await r.json();lastOK=Date.now();
  const identity=sig([p.instance,p.session]);
  if(identity!==sourceIdentity){
   sourceIdentity=identity;recentPacket=null;previousRound="";previousMatch=null;
   stopEvent();seenEvents.clear();previousEpoch=null;latest=null;last="";
   render(null,{refresh:true});
  }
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

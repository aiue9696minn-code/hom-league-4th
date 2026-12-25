import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {renderObsRoundSvg} from "./obs-round-format.js?v=2";
import {matchCardPosition} from "./match-card-format.js?v=3";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {startPublicFeed} from "./public-stats-feed.js?v=4";
import {SEASON3_TEAMS} from "./standings-engine.js?v=2";
import {isMatchSummary,readDetail} from "./match-detail-engine.js?v=1";
import {CUES} from "./obs-ranking-cues.js?v=2";
const $=id=>document.getElementById(id),canvas=$("canvas"),q=new URLSearchParams(location.search);
const demo=!REHEARSAL&&q.get("demo")==="1",trend=q.get("view")==="trend",resultOnly=q.get("view")==="result",lifecycle=window.homObsLifecycle,sceneMode=!!window.obsstudio&&q.get("trigger")!=="load"&&!!lifecycle;
let onAir=!sceneMode||lifecycle.isOnAir(),current=null,played=false,timer,serial=0;
const browserDemo=demo&&!window.obsstudio;
const cue=new Audio(CUES.intro);cue.preload="auto";cue.muted=false;cue.volume=.72;
const fmt=v=>Number.isFinite(v)?Math.round(v).toLocaleString("ja-JP"):"—";
const pt=v=>(v>0?"+":"")+(v/10).toFixed(1)+" pt";
const rate=(v,n)=>Number.isFinite(v)&&Number.isFinite(n)&&n>0?(v/n*100).toFixed(1)+"%":"—";
const avg=(v,n)=>Number.isFinite(v)&&Number.isFinite(n)&&n>0?fmt(v/n):"—";
const elem=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
const color=(p,i)=>/^#[0-9a-f]{6}$/i.test(p.teamColor||"")?p.teamColor:SEASON3_TEAMS[p.teamName]?.color||["#f5bc64","#81d1ed","#d48bfb","#68d7a7"][i];
function logo(p){if(p.teamLogo){try{const u=new URL(p.teamLogo,location.href);if(["http:","https:"].includes(u.protocol))return u.href}catch{}}const key=SEASON3_TEAMS[p.teamName]?.logo;return key?"https://homleague-3rd-season.kind-rook-9169.chatgpt.site/team-logos/"+key+".webp":null}
function scale(){canvas.style.setProperty("--scale",Math.min(innerWidth/1920,innerHeight/1080))}
addEventListener("resize",scale);scale();
function stop(){++serial;clearTimeout(timer);canvas.classList.remove("intro");cue.pause();cue.currentTime=0;played=false}
function visual(){void canvas.offsetWidth;canvas.classList.add("intro");timer=setTimeout(()=>canvas.classList.remove("intro"),2600)}
function intro(){
  if(!onAir||!current)return;
  stop();played=true;const token=serial;
  cue.muted=false;cue.volume=.72;
  const gate=$("audio-start-overlay"),button=$("audio-start-button"),recovery=$("sound-button");
  if(button)button.disabled=true;
  const blocked=()=>{
    if(token!==serial||!onAir)return;
    if(button)button.disabled=false;
    if(browserDemo&&gate){gate.hidden=false;recovery.hidden=true;button?.focus?.();}
    else if(!window.obsstudio)recovery.hidden=false;
  };
  const allowed=()=>{
    if(token!==serial||!onAir)return;
    if(gate)gate.hidden=true;if(button)button.disabled=false;
    recovery.hidden=true;
    if(browserDemo)visual();
  };
  // In OBS start the visual immediately; in browser test mode synchronize it with valid audio playback.
  if(!browserDemo)visual();
  try{Promise.resolve(cue.play()).then(allowed,blocked)}catch{blocked()}
}
if(sceneMode)lifecycle.subscribe(active=>{onAir=active;if(active)intro();else stop()});
$("sound-button").hidden=true;
$("sound-button").onclick=intro;
if($("audio-start-button"))$("audio-start-button").onclick=intro;
function select(records){return records.filter(isMatchSummary).filter(m=>(!q.has("season")||m.season===Number(q.get("season")))&&(!q.has("stage")||m.stage===q.get("stage"))&&(!q.has("table")||String(m.table).replace("卓","")===q.get("table").replace("卓",""))&&(!q.has("match")||m.matchId===q.get("match")||String(m.matchNumber)===q.get("match"))).sort((a,b)=>(Number(b.finishedAt)||0)-(Number(a.finishedAt)||0)||b.season-a.season||["regular","semifinal","final"].indexOf(b.stage)-["regular","semifinal","final"].indexOf(a.stage)||b.matchNumber-a.matchNumber)[0]||null}
function seasonText(n){return n+(n%100>=11&&n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th"))+" SEASON"}
function matchLabel(m){const p=matchCardPosition(m),stage={regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"}[m.stage];return stage+" ／ "+p.sectionLabel+" "+p.gameLabel+(m.table?" "+String(m.table).replace("卓","")+"卓":"")}
function svg(tag,attrs,txt){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(txt!=null)n.textContent=txt;return n}
function chart(m){const panel=elem("div","trend-panel"),d=readDetail(m);if(!d){panel.append(elem("div","trend-empty","局ごとの持ち点データが未収録です"));return panel}
const w=1680,h=550,l=105,r=40,top=22,bot=85,all=d.steps.flatMap(s=>s.scores),min=Math.floor(Math.min(...all)/10000)*10000,max=Math.max(min+10000,Math.ceil(Math.max(...all)/10000)*10000),x=i=>l+(w-l-r)*i/(d.steps.length-1),y=v=>top+(h-top-bot)*(max-v)/(max-min),g=svg("svg",{viewBox:"0 0 "+w+" "+h,role:"img","aria-label":"局別持ち点推移"});
let tick=Math.max(10000,Math.ceil((max-min)/80000)*10000);for(let v=min;v<=max;v+=tick){g.append(svg("line",{x1:l,x2:w-r,y1:y(v),y2:y(v),stroke:"#44566e"}),svg("text",{x:l-9,y:y(v)+7,"text-anchor":"end",fill:"#b9c6db","font-size":22,"font-family":"Orbitron"},fmt(v)))}
d.steps.forEach((s,i)=>{if(d.steps.length>23&&i%2&&i!==d.steps.length-1)return;g.append(svg("line",{x1:x(i),x2:x(i),y1:top,y2:h-bot,stroke:"#273a52"}),renderObsRoundSvg(svg("text",{x:x(i),y:h-bot+16,transform:"rotate(-48 "+x(i)+" "+(h-bot+16)+")","text-anchor":"end",fill:"#c7d4e9","font-size":20}),s.label))});
d.playerIds.forEach((id,i)=>{const p=m.players.find(p=>p.id===id),c=color(p,i);g.append(svg("polyline",{points:d.steps.map((s,j)=>x(j)+","+y(s.scores[i])).join(" "),stroke:c,"stroke-width":5,fill:"none","stroke-linejoin":"round"}));d.steps.forEach((s,j)=>g.append(svg("circle",{cx:x(j),cy:y(s.scores[i]),r:4,fill:c})))});
panel.append(g);return panel}
function render(m){const board=$("match-board");if(!m){board.replaceChildren(elem("p",null,"確定試合がありません"));board.firstChild.id="empty";$("phase").textContent="待機中";return}
$("season").textContent=$("intro-season").textContent=seasonText(m.season);$("match-label").textContent=matchLabel(m);$("phase").textContent=trend?"持ち点推移":resultOnly?"最終結果":"試合結果 ・ スタッツ";
const grid=elem("div","stats-grid"+(resultOnly?" result-only":"")),players=[...m.players].sort((a,b)=>a.rank-b.rank||b.score-a.score);
if(!resultOnly)grid.append(elem("div","stat-label-top",trend?"最終成績":"STATS"));
players.forEach((p,i)=>{const c=elem("article","stat-card"+(p.teamName==="Mavericks"?" light":""));c.style.setProperty("--accent",color(p,i));c.style.setProperty("--order",i);const url=logo(p);if(url){const img=elem("img","ghost");img.alt="";img.src=url;img.onerror=()=>img.remove();c.append(img)}c.append(elem("span","card-rank"+(p.rank===1?" first":""),p.rank+"位"),elem("div","card-name",p.name),elem("div","card-team",p.teamName||"—"),elem("div","card-score",fmt(p.score)+" 点"),elem("div","card-point"+(p.points10<0?" negative":""),pt(p.points10)));grid.append(c)});
if(trend)grid.append(chart(m));else if(!resultOnly){const fields=[["和了",p=>fmt(p.wins),p=>rate(p.wins,p.rounds)],["放銃",p=>fmt(p.deals),p=>rate(p.deals,p.rounds)],["立直",p=>fmt(p.riichiCount),p=>rate(p.riichiCount,p.rounds)],["副露",p=>fmt(p.openRounds),p=>rate(p.openRounds,p.rounds)],["平均和了打点",p=>avg(p.winPointsRecorded,p.wins)],["平均放銃打点",p=>avg(p.dealPoints,p.deals)]];
fields.forEach(([label,value,ratio],i)=>{const row=elem("div","stat-row");const head=elem("div","stat-label",label);head.style.setProperty("--order",i);row.append(head);players.forEach((p,j)=>{const cell=elem("div");cell.style.setProperty("--accent",color(p,j));cell.style.setProperty("--order",i);cell.append(elem("span","stat-value",value(p)));if(ratio)cell.append(elem("span","stat-rate",ratio(p)));row.append(cell)});grid.append(row)})}
board.replaceChildren(grid)}
function update(records,live){const m=select(records),changed=current?.matchId!==m?.matchId;const same=JSON.stringify(current)===JSON.stringify(m);current=m;if(!same||!played)render(m);$("status").textContent=REHEARSAL?"模擬対局 ・ 同期中":demo?"テストデータ":live?"公式成績 ・ リアルタイム同期":"公式成績";if(m&&onAir&&(changed||!played))intro();else if(!m)stop()}
if(trend||resultOnly){const title=trend?"SCORE TREND":"MATCH RESULT";document.querySelector("h1").textContent=title;document.querySelector(".hud-title").textContent=title;}
if(demo){$("demo-label").hidden=false;const teams=["ツキMAKURI","The Unstoppables","Mavericks","Resurge"];const scores=[42000,30000,19000,9000],players=teams.map((teamName,i)=>({id:"d"+i,name:"DEMO "+(i+1),teamName,rank:i+1,score:scores[i],points10:[620,100,-210,-510][i],rounds:10,wins:[4,3,2,1][i],deals:[1,2,3,4][i],riichiCount:[4,3,4,2][i],openRounds:[2,3,1,4][i],winPointsRecorded:[24000,15000,8800,3900][i],dealPoints:[3900,8800,15000,24000][i]}));update([{official:true,season:Number(q.get("season"))||4,stage:q.get("stage")||"regular",matchNumber:1,matchId:"demo",table:q.get("table")||"A",players,detail:{playerIds:players.map(p=>p.id),steps:[{label:"開始前",scores:[25000,25000,25000,25000]},{label:"東1局",scores:[33000,25000,25000,17000]},{label:"東2局",scores:[30000,28000,25000,17000]},{label:"南1局",scores:[39000,28000,16000,17000]},{label:"南4局",scores}]}}],false)}
else startPublicFeed({keys:["results"],onData(key,records,live){update(records,live)},onError(){ $("status").textContent="再接続中";if(!current)$("empty").textContent="公式成績の接続待ち…";}});

if(REHEARSAL){markRehearsal({badge:false});$("demo-label").hidden=false;$("demo-label").textContent="REHEARSAL / 模擬対局";}

watchObsCue({target:resultOnly?"match-result":trend?"score-trend":"match-stats",table:q.get("table")==="B"?"B":"A",context:()=>current&&String(current.table||"").replace("卓","")===(q.get("table")==="B"?"B":"A")?{season:current.season,stage:current.stage}:null,onCue:()=>intro(),onError:e=>console.warn("OBS cue:",e.message)});

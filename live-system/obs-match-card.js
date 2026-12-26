import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {sortObsPlayers,matchCardPosition} from "./match-card-format.js?v=3";
import {startPublicFeed} from "./public-stats-feed.js?v=4";
import {SEASON3_TEAMS} from "./standings-engine.js?v=2";
import {CUES} from "./obs-ranking-cues.js?v=2";
const $=id=>document.getElementById(id),canvas=$("canvas"),q=new URLSearchParams(location.search);
const demo=!REHEARSAL&&q.get("demo")==="1",lifecycle=window.homObsLifecycle,sceneMode=!!window.obsstudio&&q.get("trigger")!=="load"&&!!lifecycle;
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
function visual(){void canvas.offsetWidth;canvas.classList.add("intro");window.homReleaseRankingStartup?.();timer=setTimeout(()=>canvas.classList.remove("intro"),2800)}
function intro(){
  if(!onAir||!current)return;
  stop();played=true;const token=serial;
  cue.muted=false;cue.volume=.72;
  const gate=$("audio-start-overlay"),button=$("audio-start-button"),recovery=$("sound-button");
  if(button)button.disabled=true;
  const blocked=()=>{
    if(token!==serial||!onAir)return;
    if(button)button.disabled=false;
    if(browserDemo&&gate){window.homReleaseRankingStartup?.();gate.hidden=false;recovery.hidden=true;button?.focus?.();}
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
if(sceneMode)lifecycle.subscribe(active=>{onAir=active;if(active){if(current)intro();else if(schedule!==null&&results!==null)window.homReleaseRankingStartup?.();}else{window.homHoldRankingStartup?.();stop()}});
$("sound-button").hidden=true;
$("sound-button").onclick=intro;
if($("audio-start-button"))$("audio-start-button").onclick=intro;

const stages=["regular","semifinal","final"];
const labels={regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"};
const today=()=>{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const get=k=>p.find(x=>x.type===k)?.value;return get("year")+"-"+get("month")+"-"+get("day")};
const key=m=>[m.season,m.stage,m.matchNumber,m.table].join("|");
function valid(m){return m?.official===true&&Number.isInteger(m.season)&&stages.includes(m.stage)&&Number.isInteger(m.matchNumber)&&["A","B"].includes(m.table)&&/^\d{4}-\d{2}-\d{2}$/.test(m.date||"")&&Array.isArray(m.players)&&m.players.length===4&&m.players.every(p=>typeof p?.name==="string"&&p.name&&typeof p.teamName==="string"&&p.teamName)}
function select(schedule,results){
 const finished=new Set(results.filter(m=>m?.official===true).map(key)),pinned=q.has("match")||q.has("date");
 const list=schedule.filter(valid).filter(m=>(!q.has("season")||m.season===Number(q.get("season")))&&(!q.has("stage")||m.stage===q.get("stage"))&&(!q.has("table")||m.table===q.get("table").replace("卓",""))&&(!q.has("date")||m.date===q.get("date"))&&(!q.has("match")||m.matchId===q.get("match")||String(m.matchNumber)===q.get("match"))&&(pinned||m.date>=today()&&!finished.has(key(m))));
 return list.sort((a,b)=>a.date.localeCompare(b.date)||(a.time||"99:99").localeCompare(b.time||"99:99")||a.matchNumber-b.matchNumber||a.table.localeCompare(b.table))[0]||null;
}
function seasonText(n){return n+(n%100>=11&&n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th"))+" SEASON"}
function portraitUrl(id){
  try{const u=new URL(portraits.get(id)||"");return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}
}
function show(m){
 const board=$("match-board");if(!m){const msg=elem("p",null,"次の対戦カードを待っています");msg.id="empty";board.replaceChildren(msg);$("match-label").textContent="対戦カード";$("phase").textContent="待機中";return}
 $("season").textContent=$("intro-season").textContent=seasonText(m.season)+" ／ "+labels[m.stage];
 const pos=matchCardPosition(m);
 $("match-label").textContent=pos.sectionLabel;
 $("phase").textContent=pos.gameLabel+" "+m.table+"卓";
 const grid=elem("div","match-lineup");
 sortObsPlayers(m.players).forEach((p,i)=>{
  const card=elem("article","lineup-card"+(p.teamName==="Mavericks"?" light":""));card.style.setProperty("--accent",color(p,i));card.style.setProperty("--order",i);
  const fallback=()=>elem("div","lineup-logo-placeholder",p.teamName.slice(0,2).toUpperCase());
  const url=logo(p),brand=url?elem("img","lineup-logo"):fallback();
  if(url){brand.alt=p.teamName;brand.src=url;brand.onerror=()=>brand.replaceWith(fallback())}
  const media=elem("div","lineup-media");media.append(brand);
  const photo=portraitUrl(p.id);
  if(photo){
    const img=elem("img","lineup-portrait");img.alt=p.name+"の紹介画像";img.referrerPolicy="no-referrer";
    img.onload=()=>media.classList.add("has-portrait");
    img.onerror=()=>{media.classList.remove("has-portrait");img.remove()};
    img.src=photo;media.append(img);
  }
  const info=elem("div","lineup-info"),team=elem("div","lineup-team",p.teamName);
  if(url){const mark=elem("img","lineup-team-mark");mark.alt="";mark.src=url;mark.onerror=()=>mark.remove();team.prepend(mark)}
  info.append(elem("h2","lineup-name"+(p.name.length>12?" long":""),p.name));
  card.append(team,media,info);grid.append(card)
 });board.replaceChildren(grid)
}
let schedule=null,results=null,portraits=new Map();
function update(live){if(schedule===null||results===null)return;
 const m=select(schedule,results),changed=JSON.stringify(m)!==JSON.stringify(current);current=m;
 if(changed||!played)show(m);
 $("status").textContent=demo?"テストデータ":live?"対戦カード ・ リアルタイム同期":"公式対戦カード";
 if(m&&onAir&&(changed||!played))intro();else if(!m){stop();if(onAir)window.homReleaseRankingStartup?.();}
}
if(demo){
 $("demo-label").hidden=false;
 const teams=["ツキMAKURI","The Unstoppables","Mavericks","Resurge"];
 schedule=[{official:true,season:Number(q.get("season"))||4,stage:stages.includes(q.get("stage"))?q.get("stage"):"regular",matchNumber:1,table:q.get("table")==="B"?"B":"A",date:q.get("date")||today(),time:"20:00",players:teams.map((teamName,i)=>({name:"DEMO "+(i+1),teamName}))}];results=[];update(false);
}else startPublicFeed({keys:["schedule","results","portraits"],onData(k,records,live){
  if(k==="portraits"){
    const next=new Map(records.filter(p=>typeof p?.id==="string"&&typeof p.url==="string").map(p=>[p.id,p.url]));
    const changed=current?.players.some(p=>next.get(p.id)!==portraits.get(p.id));
    portraits=next;
    if(changed&&current)show(current);
    return;
  }
  if(k==="schedule")schedule=records;else results=records;update(live)
},onError(k){if(k==="portraits")return; $("status").textContent="対戦カードを再取得中…";if(!current&&$("empty")){$("empty").textContent="接続待ち…";if(onAir)window.homReleaseRankingStartup?.();}}});

if(REHEARSAL){markRehearsal({badge:false});$("demo-label").hidden=false;$("demo-label").textContent="REHEARSAL / 模擬対局";}

watchObsCue({target:"match-card",table:q.get("table")==="B"?"B":"A",context:()=>current&&String(current.table||"").replace("卓","")===(q.get("table")==="B"?"B":"A")?{season:current.season,stage:current.stage}:null,onCue:()=>intro(),onError:e=>console.warn("OBS cue:",e.message)});

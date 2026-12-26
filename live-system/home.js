import {syncPinnedRank} from "./table-layout.js";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {sortPublicPlayers,matchCardPosition} from "./match-card-format.js?v=1";
import {stageProgress,teamProgress,progressText} from "./match-progress.js?v=1";
import {metricHighlights,decorateMetricCell} from "./stat-highlights.js?v=2";
import {
  OFFICIAL_STAGES, STAGE_LABELS, getCompetitionSettings, teamRankTier
} from "./competition-config.js?v=4";
import {
  SEASON3_TEAMS, SEASON3_REGULAR_URL, readSeason3Regular,
  finalCarry, aggregateStage, regularStageRows
} from "./standings-engine.js?v=3";

import {startPublicFeed,readRegularLive} from "./public-stats-feed.js?v=4";
import {createRecordsView} from "./records-view.js?v=2";
import {STAGE_METRICS} from "./records-engine.js?v=1";
import {createTeamTrendView} from "./team-trend-view.js?v=2";
const $ = id => document.getElementById(id);
const teamTrend=createTeamTrendView();
let recordTeams=[];
const recordsView=createRecordsView($("stage-records"),STAGE_METRICS,{theme:(node,p)=>applyTeamTheme(node,playerBrand(p,recordTeams))});
const params = new URLSearchParams(location.search);
const validSeason=n=>Number.isInteger(n)&&n>=1&&n<=99;
const selectionKey="homleague-stage-selection-v1"+(REHEARSAL?"-rehearsal":"");
let remembered={};
try{remembered=JSON.parse(sessionStorage.getItem(selectionKey)||"{}")||{};}catch{}
const qSeason=Number(params.get("season"));
const explicitSeason=validSeason(qSeason);
const selectedSeason=REHEARSAL?4:explicitSeason?qSeason:validSeason(remembered.season)?remembered.season:3;
const rememberedStage=remembered.season===selectedSeason?remembered.stage:null;
const state = {
  season:selectedSeason,
  stage:OFFICIAL_STAGES.includes(params.get("stage"))?params.get("stage"):OFFICIAL_STAGES.includes(rememberedStage)?rememberedStage:null,
  date:null, schedule:null, records:null, settings:{}, regular:null,
  errors:{}, refreshing:false, playerSort:"points10"
};
state.stage ||= state.season===3?"final":"regular";

function element(tag, text, className) {
  const e=document.createElement(tag);
  if(text!==null&&text!==undefined)e.textContent=String(text);
  if(className)e.className=className;
  return e;
}
function empty(container,text){container.replaceChildren(element("p",text,"empty"));}
function isNum(x){return typeof x==="number"&&Number.isFinite(x);}
function pt(n){return isNum(n)?(n>0?"+":"")+(n/10).toFixed(1)+" pt":"—";}
function percent(n){return isNum(n)?(n*100).toFixed(1)+"%":"—";}
function integer(n){return isNum(n)?Math.round(n).toLocaleString("ja-JP"):"—";}
function tone(n){return n>0?"positive":n<0?"negative":"";}
function seasonLabel(n){if(REHEARSAL)return "模擬対局";const tail=n===1?"st":n===2?"nd":n===3?"rd":"th";return n+tail+" Season";}
function todayJST(){
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Tokyo",
    year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const get=t=>parts.find(p=>p.type===t)?.value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
function dayLabel(date){
  const d=new Date(date+"T00:00:00+09:00");
  return Number.isNaN(d.getTime())?date:new Intl.DateTimeFormat("ja-JP",{
    timeZone:"Asia/Tokyo",month:"long",day:"numeric",weekday:"short"
  }).format(d);
}
function teamStyle(p) {
  const name=p.teamName||p.team||p.name;
  const base=state.season===3?SEASON3_TEAMS[name]:null;
  const validColor=c=>typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c);
  const fallbackLogo=base?.logo?
    "https://homleague-3rd-season.kind-rook-9169.chatgpt.site/team-logos/"+base.logo+".webp":"";
  return {
    color:validColor(p.teamColor)?p.teamColor:validColor(base?.color)?base.color:"#637998",
    logo:resolveLogo(p.teamLogo)||resolveLogo(fallbackLogo)
  };
}
function resolveLogo(url) {
  if(typeof url!=="string"||!url.trim())return "";
  try{
    const resolved=new URL(url,new URL("./live-system/",location.href));
    return ["https:","http:"].includes(resolved.protocol)?resolved.href:"";
  }catch{return "";}
}
function logo(p,cls) {
  const {logo:url}=teamStyle(p);
  if(!url)return element("span",null,cls);
  const img=element("img",null,cls);
  img.alt="";img.loading="lazy";img.src=url;
  img.onerror=()=>img.replaceWith(element("span",null,cls));
  return img;
}
// Make team hues dark enough for white text, including pale team colors.
function brandShades(color){
  const rgb=color.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
  const base=[11,19,34];
  const mix=amount=>rgb.map((v,i)=>Math.round(base[i]+(v-base[i])*amount));
  const light=v=>v<=10?v/3294.6:Math.pow((v/255+.055)/1.055,2.4);
  const lum=values=>values.reduce((sum,v,i)=>sum+light(v)*[.2126,.7152,.0722][i],0);
  let amount=.58;
  while(lum(mix(amount))>.092&&amount>.15)amount-=.025;
  const front=mix(amount),back=mix(amount*.64);
  return {front,back};
}
function applyTeamTheme(node,p,animated=false){
  const theme=teamStyle(p);
  const out=p.eliminated===true;
  const white=!out&&String(p.teamName||p.team||p.name||"").trim().toLowerCase()==="mavericks";
  const {front,back}=out?{front:[48,49,53],back:[29,30,33]}:
    white?{front:[243,245,248],back:[204,211,222]}:brandShades(theme.color);
  node.classList.add(animated?"team-themed":"player-themed");
  node.style.setProperty("--team",out?"#595c63":white?"#f8f9fa":theme.color);
  if(out)node.classList.add("eliminated");
  if(white)node.classList.add("light-team");
  node.style.setProperty("--team-bg",`rgb(${front.join(",")})`);
  node.style.setProperty("--team-deep",`rgb(${back.join(",")})`);
  node.style.setProperty("--team-front-rgb",front.join(","));
  node.style.setProperty("--team-back-rgb",back.join(","));
  if(animated&&theme.logo){
    node.classList.add("has-flow-logo");
    node.style.setProperty("--team-logo",`url(${JSON.stringify(theme.logo)})`);
    // All team logos share the same animation phase and position.
  }
}
function playerBrand(p,teams){
  // Official standings store team branding separately from the player summary.
  // Legacy regular-season rows identify the team by name.
  return teams.find(t=>p.teamId&&t.id===p.teamId)||
    teams.find(t=>t.name===p.team)||{teamName:p.team,teamColor:p.teamColor,teamLogo:p.teamLogo};
}
function setQuery(){
  const u=new URL(location.href);
  u.searchParams.set("season",state.season);
  u.searchParams.set("stage",state.stage);
  if(u.href!==location.href)history.replaceState(null,"",u);
  try{sessionStorage.setItem(selectionKey,JSON.stringify({season:state.season,stage:state.stage}));}catch{}
  // Historical filtering has its own season; keep the return destination independent.
  document.querySelectorAll('a[href*="historical-stats.html"]').forEach(a=>{
    const target=new URL(a.href,location.href);
    if(target.origin!==location.origin)return;
    target.searchParams.set("returnSeason",state.season);
    target.searchParams.set("returnStage",state.stage);
    a.href=target.href;
  });
}
function renderSelectors(){
  const seasons=new Set(REHEARSAL?[4]:[3,4,state.season]);
  for(const x of [...(state.schedule||[]),...(state.records||[])])
    if(Number.isInteger(x?.season)&&x.season>=1&&x.season<=99)seasons.add(x.season);
  for(const k of Object.keys(state.settings||{})){
    const n=Number(k);if(Number.isInteger(n)&&n>=1&&n<=99)seasons.add(n);
  }
  $("season-select").replaceChildren(...[...seasons].filter(n=>!REHEARSAL||n===4).sort((a,b)=>a-b).map(n=>new Option(seasonLabel(n),n)));
  $("season-select").value=String(state.season);$("season-select").disabled=REHEARSAL;
  let config;
  try{config=getCompetitionSettings(state.season,state.settings?.[state.season]);}
  catch{config=getCompetitionSettings(state.season);}
  const stages=OFFICIAL_STAGES.filter(s=>config.stages[s].enabled||
    (state.records||[]).some(r=>r?.season===state.season&&r.stage===s&&r.official));
  if(!stages.includes(state.stage))state.stage=state.season===3?"final":"regular";
  $("stage-select").replaceChildren(...stages.map(s=>new Option(STAGE_LABELS[s],s)));
  $("stage-select").value=state.stage;
  $("season-label").textContent="HOM.LEAGUE "+seasonLabel(state.season).toUpperCase()+" · "+STAGE_LABELS[state.stage];
  setQuery();
}
function renderView(){
  const requested=location.hash.slice(1);
  const view=["home","team-ranking","player-stats","records"].includes(requested)?requested:"home";
  for(const id of ["home","team-ranking","player-stats","records"])if($(id))$(id).hidden=id!==view;
  document.querySelectorAll("[data-view]").forEach(a=>{
    if(a.dataset.view===view)a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  });
  $("page-title").textContent={home:"HOME","team-ranking":"TEAM RANKING","player-stats":"PLAYER STATS",records:"RECORD"}[view];
}
function renderSchedule(){
  const container=$("match-cards");
  const items=(state.schedule||[]).filter(x=>x?.official===true&&
    x.season===state.season&&x.stage===state.stage&&
    ["A","B"].includes(x.table)&&Number.isInteger(x.matchNumber)&&
    Array.isArray(x.players)&&x.players.length===4&&
    x.players.every(p=>p&&typeof p.name==="string"&&typeof p.teamName==="string")&&
    /^\d{4}-\d{2}-\d{2}$/.test(x.date||""));
  const sections=[...new Set(items.map(x=>matchCardPosition(x).section))].sort((a,b)=>a-b);
  $("date-field").hidden=!sections.length;
  if(!sections.length){
    empty(container,state.schedule===null?(state.errors.schedule||"出場選手を読み込み中…"):"対戦カードが公開されると、ここに出場選手を表示します。");return;
  }
  if(!sections.includes(Number(state.date))){
    const upcoming=items.filter(x=>x.date>=todayJST()).sort((a,b)=>a.date.localeCompare(b.date)||a.matchNumber-b.matchNumber)[0];
    state.date=String(upcoming?matchCardPosition(upcoming).section:sections.at(-1));
  }
  $("date-select").replaceChildren(...sections.map(s=>new Option("第"+s+"節",String(s))));
  $("date-select").value=String(state.date);
  const cards=items.filter(x=>matchCardPosition(x).section===Number(state.date)).sort((a,b)=>matchCardPosition(a).game-matchCardPosition(b).game||a.table.localeCompare(b.table)||a.matchNumber-b.matchNumber);
  container.replaceChildren(...cards.map(x=>{
    const card=element("article",null,"match-card");
    const head=element("div",null,"match-header");
    const title=element("div",null,"match-title");
    const pos=matchCardPosition(x);
    title.append(element("span",pos.sectionLabel+" "+pos.gameLabel),element("span",x.table+"卓","table-label"));
    head.append(title);
    const grid=element("div",null,"player-grid");
    sortPublicPlayers(x.players,x.season).forEach((p)=>{
      const b=element("div",null,"player-card");
      b.style.setProperty("--team",teamStyle(p).color);
      b.append(logo(p,"player-logo"),element("span",p.teamName,"team-label"),
        element("strong",p.name,"player-name"));
      grid.append(b);
    });
    card.append(head,grid);
    return card;
  }));
}
function getStandings(){
  if(state.season===3&&state.stage==="regular"){
    if(!state.regular)return {teamError:state.errors.regular||"レギュラー成績を取得中…",playerError:state.errors.regular||"レギュラー成績を取得中…",teams:[],players:[]};
    return {...regularStageRows(state.regular),legacyRegular:true};
  }
  if(state.records===null){
    const msg=state.errors.results||"公式成績を読み込み中…";
    return {teamError:msg,playerError:msg,teams:[],players:[]};
  }
  let carry=null,teamError="";
  if(state.season===3&&state.stage==="final"){
    try{carry=finalCarry(state.regular);}
    catch(error){teamError=state.errors.regular||(state.regular?error.message:"レギュラー成績の持ち越しを確認中…");}
  }
  try{
    const data=aggregateStage({season:state.season,stage:state.stage,
      records:state.records,schedule:state.schedule||[],carry,teamRoster:state.settings?.[state.season]?.teamRoster});
    if(carry&&state.regular){
      data.teams.push(...state.regular.order.slice(4).map(([name,total10],i)=>({
        id:name,name,rank:i+5,total10,carry10:null,points10:null,games:null,eliminated:true
      })));
    }
    return {...data,teamError};
  }catch(e){return {teams:[],players:[],teamError:e.message,playerError:e.message};}
}
function matchProgressForTeam(team){
  const p=teamProgress({...state,team});
  return team.eliminated?"—":progressText(p.done,p.total);
}
function rankTier(t){return "rank-tier-"+teamRankTier(t.rank,{...state,eliminated:t.eliminated});}
function renderTeamPreview(data){
  const c=$("team-preview");
  if(data.teamError||!data.teams.length){empty(c,data.teamError||"公式成績・対戦カードの登録後に表示します。");return;}
  const shown=data.teams.some(t=>t.eliminated)?data.teams:data.teams.slice(0,5);
  c.replaceChildren(...shown.map(t=>{
    const r=element("div",null,"team-row");
    applyTeamTheme(r,t,true);
    const title=element("span",t.name,"team-title");
    if(!t.eliminated&&state.season===3&&state.stage==="final")
      title.append(element("small","持ち越し "+pt(t.carry10)+" ／ FINAL "+pt(t.points10)+" ／ "+matchProgressForTeam(t)+" 試合","team-sub"));
    else if(!t.eliminated)title.append(element("small",matchProgressForTeam(t)+" 試合","team-sub"));
    r.append(element("span",t.rank??"—","rank "+rankTier(t)),title,
      element("strong",pt(t.eliminated?null:t.total10),"points "+(t.eliminated?"":tone(t.total10))));
    return r;
  }));
}
function awardRows(players,key){
  const list=players.filter(p=>isNum(p[key]));
  list.sort((a,b)=>b[key]-a[key]||
    (key==="points10"?a.games-b.games:key==="fourthAvoidance"?b.games-a.games:0)||
    (key==="points10"?(b.rankCounts?.[0]??0)-(a.rankCounts?.[0]??0):0));
  const equal=(a,b)=>a[key]===b[key]&&
    (key==="highestScore"||a.games===b.games)&&
    (key!=="points10"||(a.rankCounts?.[0]??0)===(b.rankCounts?.[0]??0));
  let rank=0;
  return list.map((p,i)=>{if(i===0||!equal(p,list[i-1]))rank=i+1;return {...p,awardRank:rank};})
    .filter(p=>p.awardRank<=3);
}
function renderAwards(data){
  const c=$("award-preview");
  if(data.playerError||!data.players.length){empty(c,data.playerError||"公式試合終了後に個人賞ランキングを表示します。");return;}
  c.replaceChildren(...[
    ["総ポイント","points10",pt],["4着回避率","fourthAvoidance",percent],
    ["最高スコア","highestScore",v=>integer(v)+" 点"]
  ].map(([label,key,format])=>{
    const box=element("article",null,"award-card");box.append(element("h3",label));
    const list=awardRows(data.players,key);
    if(!list.length){box.append(element("p","対象データなし","hint"));return box;}
    for(const p of list.slice(0,3)){
      const row=element("div",null,"award-row");applyTeamTheme(row,playerBrand(p,data.teams));const name=element("span",p.name,"award-name");
      name.append(element("small",p.team,"award-team"));
      row.append(element("span",p.awardRank,"rank"),name,element("strong",format(p[key]),"award-value"));box.append(row);
    }
    if(list.length>3)box.append(element("p","ほか"+(list.length-3)+"名が3位以内","hint"));
    return box;
  }));
}
function table(container,headers,rows,cls="",themes=[],animated=false,highlights=[]){
  const t=element("table",null,cls);
  const head=element("thead"),tr=element("tr");
  headers.forEach(x=>{const th=element("th",x);th.scope="col";tr.append(th);});
  head.append(tr);const body=element("tbody");
  rows.forEach((row,index)=>{
    const tr=element("tr");
    if(themes[index])applyTeamTheme(tr,themes[index],animated);
    row.forEach((v,i)=>{const td=element("td",null,i===0?"rank":(cls==="team-ranking-table"?i>=2:i>2)?"numeric":"");
      if(v instanceof Node)td.append(v);else td.textContent=String(v??"—");
      decorateMetricCell(td,highlights[index]?.[i]);
      if(cls==="team-ranking-table"&&i===0&&themes[index])td.classList.add(rankTier(themes[index]));
      tr.append(td);});
    body.append(tr);
  });
  t.append(head,body);container.replaceChildren(t);
  if(cls==="player-table")syncPinnedRank(container,t);
}
function renderTeams(data){
  const c=$("team-full");
  $("team-note").textContent=state.season===3&&state.stage==="final"
    ?"レギュラーポイントの半分を持ち越し、小数第2位は切り上げ。グレー行はFINAL対象外。"
    :state.season===3&&state.stage==="regular"?"レギュラー全112試合の結果。":
      "公式試合と公開対戦カードから集計。未登録チームは表示されません。";
  if(data.teamError||!data.teams.length){empty(c,data.teamError||"公式成績・対戦カードの登録後に表示します。");return;}
  table(c,["順位","チーム","総ポイント","持ち越し","ステージpt","消化/全試合数"],
    data.teams.map(t=>{
      const n=element("span",null,"table-team");n.append(element("span",t.name));
      return [t.rank??"—",n,element("strong",pt(t.eliminated?null:t.total10),"team-total"),
        pt(t.eliminated?null:t.carry10),pt(t.eliminated?null:t.points10),matchProgressForTeam(t)];
    }),"team-ranking-table",data.teams,true);
}
function renderPlayers(data){
  const c=$("player-full");
  $("player-note").textContent=data.legacyRegular
    ?(state.regular?.fullStats?"公開REGULAR試合・局データ（第28節まで）。未確定項目は —。":"公開REGULAR試合結果のみ取得済み。詳細は既存のレギュラー成績サイトを参照してください。")
    :"公式戦の終局から集計。打点は本場込み・供託除外。pt順位は並び替え後も維持します。";
  if(data.playerError||!data.players.length){empty(c,data.playerError||"公式試合終了後に個人成績を表示します。");return;}
  const key=state.playerSort;
  const sorted=[...data.players].sort((a,b)=>{
    const av=a[key],bv=b[key];
    if(!isNum(av))return isNum(bv)?1:0;if(!isNum(bv))return -1;
    return key==="dealRate"?av-bv:bv-av;
  });
  const metricKeys=["rank",null,null,"points10","games","firstCount","secondCount","thirdCount","fourthCount","averageRank","fourthAvoidance","winRate","dealRate","riichiRate","averageWinPoints","averageDealPoints","highestScore"];
  const countKeys=["firstCount","secondCount","thirdCount","fourthCount"];
  const heat=metricHighlights(data.players,metricKeys.filter(Boolean).map(key=>({key,read:r=>countKeys.includes(key)?r.rankCounts?.[countKeys.indexOf(key)]:r[key]})));
  table(c,["pt順位","選手","チーム","総pt","出場試合数","1着","2着","3着","4着",
    "平均順位","4着回避率","和了率","放銃率","立直率","平均和了打点","平均放銃打点","最高スコア"],
    sorted.map(p=>[p.rank,p.name,p.team,pt(p.points10),p.games,
      ...(p.rankCounts||["—","—","—","—"]),isNum(p.averageRank)?p.averageRank.toFixed(2):"—",
      percent(p.fourthAvoidance),percent(p.winRate),percent(p.dealRate),percent(p.riichiRate),
      integer(p.averageWinPoints),integer(p.averageDealPoints),integer(p.highestScore)]),"player-table",sorted.map(p=>playerBrand(p,data.teams)),false,sorted.map(p=>metricKeys.map(k=>heat.get(p)?.get(k))));
}
function render(){
  renderSelectors();renderView();renderSchedule();
  const stats=getStandings();renderTeamPreview(stats);renderAwards(stats);renderTeams(stats);teamTrend.update(state,stats);renderPlayers(stats);
  recordTeams=stats.teams;recordsView.update(stats.players,{label:seasonLabel(state.season)+" "+STAGE_LABELS[state.stage],error:stats.playerError||""});
  const issues=Object.entries(state.errors)
    .filter(([key])=>key!=="regular"||state.season===3).map(([,value])=>value).filter(Boolean);
  const progress=stageProgress({...state,records:stats.games??state.records});
  $("match-progress").textContent=progressText(progress.done,progress.total);
  $("data-status").textContent=issues.length?
    (state.refreshing?"更新中…":"取得できないデータあり："+issues.join(" ／ ")):
    state.refreshing?"更新中…":(state.records===null?"データ取得中…":
      (state.resultsLive?"公式成績 · リアルタイム":"公式成績を表示中"));
}

let feed=null;
let regularBusy=false;
async function refresh(){
  if(regularBusy)return;
  regularBusy=true;state.refreshing=true;$("refresh").disabled=true;
  feed?.refresh();
  try{
    if(state.season===3){
      state.regular=await readRegularLive();delete state.errors.regular;
      if(state.regular.regularMeta?.detailUnavailable)state.errors.regular="3期詳細成績の一部を取得できませんでした";
      else if(state.regular.regularMeta?.partialHandData)state.errors.regular="3期第28節の局データに未確認項目があります";
    }
  }catch{state.errors.regular="3期レギュラーを取得できませんでした";}
  finally{regularBusy=false;state.refreshing=false;$("refresh").disabled=false;render();}
}
const feedLabels={schedule:"対戦カード",results:"公式成績",settings:"大会設定"};
function connectPublicFeed(){
  feed=startPublicFeed({
    onData(key,value,live){
      state[key==="results"?"records":key]=value;delete state.errors[key];
      if(key==="results")state.resultsLive=live;
      render();
    },
    onError(key){state.errors[key]=feedLabels[key]+"を取得できませんでした";render();}
  });
}
$("season-select").onchange=()=>{
  state.season=Number($("season-select").value);
  state.stage=state.season===3?"final":"regular";state.date=null;
  setQuery();render();if(state.season===3&&!state.regular)refresh();
};
$("stage-select").onchange=()=>{state.stage=$("stage-select").value;state.date=null;setQuery();render();};
$("date-select").onchange=()=>{state.date=$("date-select").value;renderSchedule();};
$("player-sort").onchange=()=>{state.playerSort=$("player-sort").value;renderPlayers(getStandings());};
$("refresh").onclick=refresh;
window.addEventListener("hashchange",()=>{renderView();window.scrollTo({top:0});});
render();connectPublicFeed();refresh();
setInterval(()=>{if(!document.hidden&&state.season===3)refresh();},60000);

markRehearsal();
if(REHEARSAL)document.querySelectorAll('a[href*="homleague-3rd-season"]').forEach(a=>a.style.display="none");

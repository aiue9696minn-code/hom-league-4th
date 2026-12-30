import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {SEASON3_TEAMS,SEASON3_REGULAR_URL,readSeason3Regular} from "./standings-engine.js";
import {pregameConditions} from "./match-conditions.js?v=1";
import {OFFICIAL_STAGES,STAGE_LABELS,teamRankTier,getCompetitionSettings} from "./competition-config.js?v=5";
import {buildRanking,rowDeltas,rankingSignature,matchSignature,sampleInputs,samplePlayerInputs,rankChanges,rankingPage,rankingContext,seasonLabel} from "./obs-ranking-engine.js?v=6";
import {stageProgress,progressText} from "./match-progress.js?v=2";
import {playAligned} from "./obs-cue-playback.js?v=1";
import {CUES} from "./obs-ranking-cues.js?v=2";
import {applyBroadcastDisplaySettings} from "./obs-display-settings.js?v=1";
await applyBroadcastDisplaySettings();
let readPublic,readRegularLive;

const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const demo=!REHEARSAL&&query.get("demo")==="1";
const browserDemo=demo&&!window.obsstudio;
const kind=$("canvas").dataset.ranking==="player"?"player":"team";
const pageValue=Number(query.get("page"));
const fixedPage=kind==="player"&&Number.isInteger(pageValue)&&pageValue>=1&&pageValue<=999?pageValue:null;
const autoPage=kind==="player"&&fixedPage===null;
let page=fixedPage||1,pageTimer=null;
const PAGE_MS=12000;
const viewRows=rows=>rankingPage(rows,kind,page);
const lifecycle=window.homObsLifecycle;
// Ordinary browser demos still start at load. Inside OBS, wait for the program activation event.
const sceneMode=!!window.obsstudio&&query.get("trigger")!=="load"&&!!lifecycle;
let onAir=!sceneMode||lifecycle.isOnAir(),enterPending=sceneMode&&onAir;
const seasonValue=Number(query.get("season"));
const pinnedSeason=REHEARSAL?4:Number.isInteger(seasonValue)&&seasonValue>=1&&seasonValue<=99?seasonValue:null;
const pinnedStage=OFFICIAL_STAGES.includes(query.get("stage"))?query.get("stage"):REHEARSAL?"regular":null;
let season=pinnedSeason||(demo&&kind==="player"?4:3);
let stage=pinnedStage||(season===3?"final":"regular");
const matchValue=Number(query.get("match"));
const matchNumber=!demo&&Number.isInteger(matchValue)&&matchValue>0?matchValue:null;
const staticMode=query.get("mode")==="static";
const pregame=kind==="team"&&staticMode;
if(pregame)$("canvas").dataset.mode="static";
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const data={season,stage,records:null,schedule:null,regular:null,settings:null,matchNumber,kind};
// Preload each short effect once, rather than decoding a new data URL at every cue.
const cuePlayers=new Map(Object.entries(CUES).map(([name,src])=>{
  const audio=new Audio();audio.preload="auto";audio.src=src;audio.load();return [name,audio];
}));
let cuePlayer=null;
const lightweight=query.get("quality")!=="full";
if(lightweight)$("canvas").classList.add("obs-lightweight");
let audioBlocked=false,playSerial=0,introPrimed=false,demoStarting=false,demoStarted=false;
function playCue(name){
  if(!CUES[name]||!onAir)return Promise.resolve(false);
  const serial=++playSerial;
  const blocked=()=>{if(serial!==playSerial)return false;audioBlocked=true;$("sound-button").hidden=false;$("sound-button").textContent=animating?"音を有効にする":"音ありで再生";return false;};
  try{
    cuePlayer?.pause();cuePlayer=cuePlayers.get(name);cuePlayer.volume=name==="count"?.86:name==="lock"?.65:.72;cuePlayer.currentTime=0;
    return playAligned(cuePlayer,{isCurrent:()=>serial===playSerial&&onAir}).then(ok=>{if(serial!==playSerial)return false;if(!ok)return blocked();audioBlocked=false;$("sound-button").hidden=true;return true;}).catch(blocked);
  }catch{return Promise.resolve(blocked());}

}
// Sound is always enabled. Only show a recovery button if autoplay is blocked.
$("sound-button").hidden=true;
const errors={};
let latest=null, displayed=null, animating=false, queued=false, feedLive=false, initialRegularBusy=false, introSerial=0, replayQueued=false, animationSerial=0;
const mapNodes=new Map();
function updateSeasonLabel(){
  const label=(REHEARSAL?"REHEARSAL":seasonLabel(season))+" · "+STAGE_LABELS[stage];
  $("season").textContent=label;$("intro-season").textContent=label;
}
updateSeasonLabel();
$("demo-label").hidden=!(demo||REHEARSAL);updateProgress(null);
function fit(){ $("canvas").style.setProperty("--scale",Math.min(innerWidth/1920,innerHeight/1080)); }
fit();addEventListener("resize",fit);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
function safeLogo(value){
  if(typeof value!=="string"||!value.trim())return "";
  try{const u=new URL(value,location.href);return ["http:","https:"].includes(u.protocol)?u.href:"";}catch{return "";}
}
function branding(t){
  const base=season===3||demo?SEASON3_TEAMS[t.teamName||t.name]:null;
  const color=/^#[0-9a-f]{6}$/i.test(t.teamColor||"")?t.teamColor:base?.color||"#637998";
  const fallback=base?.logo?"https://homleague-3rd-season.kind-rook-9169.chatgpt.site/team-logos/"+base.logo+".webp":"";
  return {color,logo:safeLogo(t.teamLogo)||safeLogo(fallback),fallback:safeLogo(fallback)};
}
function image(cls,theme){
  const img=el("img",cls);img.alt="";img.decoding="async";
  if(theme.logo){
    img.src=theme.logo;
    img.onerror=()=>{if(theme.fallback&&img.src!==theme.fallback){img.src=theme.fallback;}else{img.removeAttribute("src");img.style.visibility="hidden";img.onerror=null;}};
  }else img.style.visibility="hidden";
  return img;
}
function blend(color,strength){
  return "rgb("+color.slice(1).match(/../g).map((v,i)=>Math.round([12,20,34][i]*(1-strength)+parseInt(v,16)*strength)).join(",")+")";
}
function setNumber(container,value){
  const n=container.firstElementChild,u=container.lastElementChild;
  const valid=Number.isFinite(value);
  const label=valid?(value>0?"+":value<0?"−":"")+(Math.abs(value)/10).toFixed(1):"—";
  if(n.textContent!==label)n.textContent=label;
  const tone=!valid?"muted":value>0?"positive":value<0?"negative":"zero";
  if(container.dataset.tone!==tone){container.classList.remove("positive","negative","zero","muted");container.classList.add(tone);container.dataset.tone=tone;}
  if(u.hidden===valid)u.hidden=!valid;
}
function numberBox(cls){const p=el("div",cls);p.append(el("span"),el("span","unit","pt"));setNumber(p,null);return p;}
let conditionRows=new Map();
function makeRow(t){
  const node=el("article","team-row no-move");
  const rank=el("span","rank",t.rank??"—");
  const rankCell=el("div","rank-cell"),change=el("span","rank-change");
  rankCell.append(rank);if(kind==="team"&&!pregame)rankCell.append(change);
  const info=el("div","team-brand");
  const theme=branding(t);
  const title=el("span","team-name"+(t.name.length>22?" long":""),t.name);
  const logo=image("team-logo",theme),ghost=image("ghost-logo",theme);
  if(kind==="player"){
    const identity=el("div","player-identity");identity.append(el("span","player-name"+(t.name.length>22?" long":""),t.name),el("span","player-team",t.teamName));
    info.append(logo,identity);
  }else info.append(logo,title);
  const delta=numberBox("delta"),total=numberBox("total");
  if(kind==="player"){
    const games=el("div","player-games",Number.isInteger(t.games)?t.games:"—");
    node.append(ghost,rankCell,info,total,games);
  }else if(pregame){node.append(ghost,rankCell,info,total);if(conditionRows.size){const cell=el("div","qualification");for(const line of conditionRows.get(t.id)||[])cell.append(el("div",null,line));node.append(cell);}}
  else node.append(ghost,rankCell,info,delta,total);
  const light=!t.eliminated&&(t.teamName||t.name).toLowerCase()==="mavericks";
  node.classList.toggle("light",light);node.classList.toggle("eliminated",!!t.eliminated);
  node.style.setProperty("--team-accent",light?"#fff":theme.color);
  node.style.setProperty("--team-front",light?"#f7f8fa":blend(theme.color,.61));
  node.style.setProperty("--team-back",light?"#cbd2dd":blend(theme.color,.27));
  const item={node,rank,change,total,delta,team:t};
  setRankTier(item,t.rank);
  return item;
}
function setRankTier(item,rank){
  if(kind!=="team")return;
  item.shownRank=rank;
  item.rank.classList.remove("rank-tier-final","rank-tier-semi","rank-tier-out");
  item.rank.classList.add("rank-tier-"+teamRankTier(rank,{season,stage,settings:data.settings,eliminated:item.team.eliminated}));
}
function rowHeight(count){return Math.min(98,Math.floor((805-5*(count-1))/Math.max(count,1)));}
function position(item,index,h){item.node.style.setProperty("--position",index*(h+5)+"px");}
function setRankChange(item,change){
  item.change.className="rank-change";
  item.change.replaceChildren();
  if(!Number.isInteger(change))return;
  if(change===0){item.change.classList.add("same");item.change.textContent="—";item.change.setAttribute("aria-label","順位変動なし");return;}
  const up=change>0;
  item.change.classList.add(up?"up":"down");
  item.change.append(el("span","triangle"),el("span","rank-shift",Math.abs(change)));
  item.change.setAttribute("aria-label",Math.abs(change)+"位"+(up?"上昇":"下降"));
}
function updateProgress(model,done=null){
  const progress=stageProgress({...data,records:model?.games??data.records});
  $("match-progress").textContent=progressText(done??progress.done,progress.total);
}
function pageStatus(rows){
  const label=$("page-label"),pages=Math.max(1,Math.ceil(rows.length/10));
  label.hidden=kind!=="player";
  if(kind==="player"){
    const first=(page-1)*10+1,last=Math.min(page*10,rows.length);
    label.textContent=first<=last?first+"–"+last+" / "+rows.length+"人  ·  "+page+"/"+pages+"ページ":page+"/"+pages+"ページ";
  }
}
function mountRows(before,after){
  // The complete rankings drive points and rank changes; only the chosen page is rendered.
  const old=new Map(before.map(t=>[t.id,t])),next=new Map(after.map(t=>[t.id,t]));
  const prior=viewRows(before),target=viewRows(after);
  const list=kind==="team"?prior.filter(t=>next.has(t.id)):prior.slice();
  const ids=new Set(list.map(t=>t.id)),capacity=Math.max(list.length,target.length);
  for(const t of target){
    if(!ids.has(t.id)&&list.length<capacity){list.push(old.get(t.id)||{...t,total10:t.eliminated?null:0,rank:null});ids.add(t.id);}
  }
  const h=rowHeight(capacity);
  $("ranking").style.setProperty("--row-height",h+"px");
  mapNodes.clear();$("ranking").replaceChildren();
  function add(t,i,hidden=false){
    const item=makeRow(next.get(t.id)||t);
    item.rank.textContent=t.rank??"—";setRankTier(item,t.rank);setNumber(item.total,t.eliminated?null:t.total10);
    item.start=t.eliminated?null:t.total10;item.node.style.setProperty("--entry-order",i);
    item.node.hidden=hidden;
    mapNodes.set(t.id,item);position(item,i,h);$("ranking").append(item.node);
  }
  for(const [i,t] of list.entries())add(t,i);
  // Incoming players not previously in this page stay outside the reveal until ranks lock.
  for(const [i,t] of target.entries()){
    if(!mapNodes.has(t.id))add(old.get(t.id)||{...t,total10:t.eliminated?null:0,rank:null},i,true);
  }
  return h;
}
function setPhase(text){$("phase").textContent=text;}
function matchLabel(model){
  if(model.waiting)return "第"+matchNumber+"試合";
  return model.target?"第"+model.target.matchNumber+"試合":"公式成績";
}
function updateStatus(model){
  updateProgress(model);
  for(const item of mapNodes.values())setRankTier(item,item.shownRank);
  if(demo){$("status").textContent="演出確認用の架空ポイント · 実際の記録には反映されません";return;}
  const issues=Object.values(errors);
  $("status").textContent=issues.length?"公式成績 · "+issues.join(" ／ "):
    "公式成績 · "+(feedLive?"リアルタイム":"最新データ取得済み");
}
function showEmpty(message){
  $("ranking").replaceChildren(el("p",null,message));$("ranking").firstElementChild.id="empty";mapNodes.clear();
  setPhase("データ待機中");$("status").textContent=message;
}
function staticView(model,enter=false){
  conditionRows=new Map();
  if(pregame){try{
   const config=getCompetitionSettings(season,data.settings?.[season]),max=config.stages[stage].maxMatches;
   const done=new Set(model.games.map(m=>m.matchNumber));let next=matchNumber??1;while(matchNumber==null&&done.has(next))next++;
   if(query.get("conditions")==="1"||(!REHEARSAL&&data.settings?.[season]&&max&&next<=max&&Math.ceil(next/2)===Math.ceil(max/2)))conditionRows=pregameConditions(model.after,stage,config.stages.semifinal.enabled);
  }catch{}}
  $("canvas").dataset.conditions=conditionRows.size?"1":"0";
  if(conditionRows.size)setPhase("進出・優勝条件（他チーム変動なし）");
  if(autoPage)page=Math.min(page,Math.max(1,Math.ceil(model.after.length/10)));
  $("match-label").textContent=(kind==="player"||pregame)&&matchNumber===null?"公式成績":matchLabel(model);
  setPhase(conditionRows.size?"進出・優勝条件（他チーム変動なし）":model.waiting?"結果確定待ち":kind==="player"||pregame?"現在の順位":model.target?"終了時点":season===3&&stage==="final"?"持ち越しポイント":"現在の順位");
  pageStatus(model.after);
  if(!viewRows(model.after).length){showEmpty(model.after.length?"このページに該当する選手はいません":"公式成績・対戦カードの公開をお待ちください");updateProgress(model);if(onAir)window.homReleaseRankingStartup?.();return;}
  mountRows(model.after,model.after);
  updateStatus(model);
  if(enter)return intro();
  if(onAir)window.homReleaseRankingStartup?.();
}
// Keep both ranking types in memory while off air. Never mount finished rows
// in the inactive OBS browser buffer before the next entrance.
function showRankingStandby(model){
  showEmpty("ランキング演出待機中");
  setPhase("演出待機中");
  $("match-label").textContent=(kind==="player"||pregame)&&matchNumber===null?"公式成績":matchLabel(model);
  $("status").textContent="データ取得済み · シーン切り替え待ち";
  updateProgress(model);
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function startIntroCue(){
  if(introPrimed){introPrimed=false;return Promise.resolve(true);}
  return playCue("intro");
}
async function intro(){
  const serial=++introSerial,canvas=$("canvas");canvas.classList.remove("intro");
  await startIntroCue();if(serial!==introSerial||!onAir)return;
  if(reduced){window.homReleaseRankingStartup?.();return;}
  canvas.classList.add("intro");window.homReleaseRankingStartup?.();
  await sleep(1800+[...mapNodes.values()].filter(item=>!item.node.hidden).length*75);
  if(serial===introSerial)canvas.classList.remove("intro");
}
async function countPoints(after,duration,serial){
  const moving=after.filter(t=>{const item=mapNodes.get(t.id);return item&&!t.eliminated&&item.start!==t.total10;});
  if(!duration){for(const t of moving)setNumber(mapNodes.get(t.id).total,t.total10);return Promise.resolve();}
  if(!moving.length)return Promise.resolve();
  if(moving.some(t=>!mapNodes.get(t.id).node.hidden))await playCue("count");
  if(serial!==animationSerial||!onAir)return;
  for(const t of moving)mapNodes.get(t.id).node.classList.add("counting");
  return new Promise(resolve=>{
    const start=performance.now();let lastPaint=-Infinity;const interval=lightweight?100:33;
    function tick(now){
      if(serial!==animationSerial||!onAir){resolve();return;}
      const p=Math.min(1,(now-start)/duration),ease=1-Math.pow(1-p,2);
      if(p===1||now-lastPaint>=interval){
        lastPaint=now;
        for(const t of moving){
          const item=mapNodes.get(t.id);
          if(item.node.hidden&&p<1)continue;
          setNumber(item.total,Math.round(item.start+(t.total10-item.start)*ease));
          item.total.style.setProperty("--tally-progress",String(p));
        }
      }
      if(p<1)setTimeout(()=>tick(performance.now()),interval);
      else{
        for(const t of moving)mapNodes.get(t.id).node.classList.remove("counting");
        resolve();
      }
    }
    tick(performance.now());
  });
}
function stopPageRotation(){
  if(pageTimer!==null)clearTimeout(pageTimer);
  pageTimer=null;$("ranking").classList.remove("page-reveal");
}
function armPageRotation(){
  const pages=Math.ceil((latest?.after.length||0)/10);
  if(!autoPage||!onAir||animating||pages<=1){stopPageRotation();return;}
  if(pageTimer!==null)return;
  pageTimer=setTimeout(()=>{
    pageTimer=null;
    if(!onAir||animating||!latest)return;
    const count=Math.ceil(latest.after.length/10);
    if(count<=1){page=1;return;}
    page=page%count+1;
    staticView(latest);displayed=latest;
    if(!reduced){const board=$("ranking");board.classList.remove("page-reveal");void board.offsetWidth;board.classList.add("page-reveal");}
    armPageRotation();
  },PAGE_MS);
}
function cancelAnimation(){
  stopPageRotation();
  animationSerial++;introSerial++;playSerial++;
  cuePlayer?.pause();
  $("canvas").classList.remove("intro");
  animating=false;queued=false;replayQueued=false;
  $("sound-button").textContent="音ありで再生";
}
async function animate(before,model,label,enter=false,doneBefore=null){
  if(!viewRows(model.after).length){staticView(model);displayed=model;return;}
  const serial=++animationSerial,valid=()=>serial===animationSerial&&onAir;
  animating=true;$("sound-button").textContent="音を有効にする";
  introSerial++;$("canvas").classList.remove("intro");
  const h=mountRows(before,model.after),deltas=rowDeltas(before,model.after),changes=rankChanges(before,model.after);
  const beforeMap=new Map(before.map(t=>[t.id,t])),afterMap=new Map(model.after.map(t=>[t.id,t])),beforeIds=new Set(beforeMap.keys()),target=viewRows(model.after),targetIds=new Set(target.map(t=>t.id));
  pageStatus(before.length?before:model.after);
  $("match-label").textContent=label;setPhase(label==="公式成績更新"?"更新前ポイント":"試合前ポイント");updateStatus(model);
  updateProgress(model,doneBefore);
  if(enter)await intro();
  if(!valid())return;
  await sleep(reduced?100:2200);
  if(!valid())return;
  await playCue("click");if(!valid())return;setPhase("獲得ポイント");
  for(const [id,item] of mapNodes){
    const raw=deltas.get(id),d=kind==="player"&&raw===0&&beforeMap.get(id)?.games===afterMap.get(id)?.games?null:raw;
    setNumber(item.delta,d);
    item.node.classList.toggle("changed",Number.isFinite(d)&&d!==0);
    item.node.classList.toggle("gain",Number.isFinite(d)&&d>0);
    item.node.classList.toggle("loss",Number.isFinite(d)&&d<0);
  }
  await sleep(reduced?100:1300);
  if(!valid())return;
  setPhase("総ポイント加算");
  await countPoints(model.after,reduced?0:1800,serial);
  if(!valid())return;
  for(const item of mapNodes.values())item.node.classList.remove("no-move");
  await sleep(reduced?0:70);
  if(!valid())return;
  await playCue("lock");if(!valid())return;updateProgress(model);pageStatus(model.after);
  for(const [id,item] of mapNodes){
    if(!targetIds.has(id))item.node.classList.add("rank-leaving");
  }
  for(const [i,t] of target.entries()){
    const item=mapNodes.get(t.id),change=changes.get(t.id);
    if(item.node.hidden){item.node.hidden=false;item.node.classList.add("rank-entering");}
    if(change)item.node.classList.add("rank-moving",change>0?"up-lock":"down-lock");
    position(item,i,h);item.rank.textContent=t.rank??"—";setRankTier(item,t.rank);setRankChange(item,change);
    if(kind==="player"&&!beforeIds.has(t.id)&&t.rank!=null){
      item.change.classList.add("new");item.change.textContent="NEW";item.change.setAttribute("aria-label","初登場");
    }
  }
  setPhase("順位確定");
  await sleep(reduced?0:1000);
  if(!valid())return;
  for(const [id,item] of mapNodes)if(!targetIds.has(id)){item.node.remove();mapNodes.delete(id);}
  for(const t of target){
    const item=mapNodes.get(t.id);item.node.classList.remove("rank-moving","up-lock","down-lock","rank-entering");$("ranking").append(item.node);
  }
  setPhase("終了時点");animating=false;$("sound-button").textContent="音ありで再生";displayed=model;
  if(replayQueued){replayQueued=false;queued=false;present(true);}
  else if(queued){queued=false;present();}
}
function changeLabel(previous,model){
  const prior=new Map(previous.games.map(m=>[m.matchId,matchSignature(m)]));
  const next=new Map(model.games.map(m=>[m.matchId,matchSignature(m)]));
  const added=model.games.filter(m=>!prior.has(m.matchId));
  const revised=previous.games.some(m=>next.get(m.matchId)!==prior.get(m.matchId));
  if(!revised&&added.length===1)return "第"+added[0].matchNumber+"試合";
  if(!revised&&added.length>1)return added.length+"試合分の結果";
  return "公式成績更新";
}
function present(force=false){
  if(!latest){
    if(onAir&&Object.keys(errors).length){showEmpty(Object.values(errors).join(" ／ "));window.homReleaseRankingStartup?.();}
    return;
  }
  if(!onAir){
    window.homHoldRankingStartup?.();
    stopPageRotation();
    if(animating)cancelAnimation();
    showRankingStandby(latest);
    displayed=latest;return;
  }
  if(enterPending){force=true;enterPending=false;}
  if(animating){queued=true;return;}
  const model=latest,previous=displayed;
  if(!force&&previous&&rankingSignature(previous)===rankingSignature(model)){updateStatus(model);window.homReleaseRankingStartup?.();if(kind==="player")armPageRotation();return;}
  // Both current-rank views reveal only on entry, never count points or
  // restart the entrance on a live-data refresh.
  if(kind==="player"||staticMode){
    const enter=(!previous||force||!viewRows(previous.after).length)&&viewRows(model.after).length>0;
    if(enter){
      stopPageRotation();
      window.homHoldRankingStartup?.();
      const serial=++animationSerial;
      animating=true;$("sound-button").textContent="音を有効にする";
      const entrance=staticView(model,true);displayed=model;
      // Keep live changes queued until the actual entrance has finished.
      void Promise.resolve(entrance).then(()=>{
        if(serial!==animationSerial||!onAir)return;
        animating=false;$("sound-button").textContent="音ありで再生";
        const replay=replayQueued,refresh=queued;
        replayQueued=false;queued=false;
        if(replay||refresh)present(replay);
        if(kind==="player")armPageRotation();
      }).catch(fail);
    }else{staticView(model,false);displayed=model;if(kind==="player")armPageRotation();}
    return;
  }
  if(model.waiting||(!model.target&&!previous)||!viewRows(model.after).length){
    staticView(model,!previous||force);displayed=model;return;
  }
  if(!previous||force){
    if(model.target)void animate(model.before,model,matchLabel(model),true,Math.max(0,model.games.length-1)).catch(fail);
    else{void staticView(model,!previous||force);displayed=model;}
    return;
  }
  const a=new Map(previous.after.map(t=>[t.id,t.total10]));
  const changed=model.after.some(t=>a.get(t.id)!==t.total10)||previous.after.length!==model.after.length||JSON.stringify(previous.after.map(t=>[t.id,t.rank]))!==JSON.stringify(model.after.map(t=>[t.id,t.rank]));
  if(changed&&!(season===3&&stage==="regular")){
    void animate(previous.after,model,changeLabel(previous,model),false,previous.games.length).catch(fail);
  }else{staticView(model,!previous||force);displayed=model;}
}
function fail(error){
  cancelAnimation();
  showEmpty(error?.message||"成績表示に失敗しました");if(onAir)window.homReleaseRankingStartup?.();
}
function todayJST(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}
function refreshModel(){
  if(!demo&&data.records!==null&&data.schedule!==null&&data.settings!==null){
    const next=rankingContext({season:pinnedSeason,stage:pinnedStage,records:data.records,schedule:data.schedule,settings:data.settings,today:todayJST()});
    if(next.season!==season||next.stage!==stage){
      cancelAnimation();if(autoPage)page=1;latest=null;displayed=null;enterPending=onAir;
      season=data.season=next.season;stage=data.stage=next.stage;data.regular=null;delete errors.regular;
      updateSeasonLabel();showEmpty("公式成績を読み込み中…");
      if(season===3)void loadRegular();
    }
  }
  if(data.records===null||data.schedule===null||data.settings===null||season===3&&!data.regular){
    updateProgress(null);
    if(!latest&&Object.keys(errors).length){showEmpty(Object.values(errors).join(" ／ "));if(onAir)window.homReleaseRankingStartup?.();}
    return;
  }
  try{latest=buildRanking(data);present();}
  catch(e){if(!latest){showEmpty(e.message);if(onAir)window.homReleaseRankingStartup?.();}else $("status").textContent="更新確認中 · "+e.message+"（前回の表示を維持）";}
}
async function loadRegular(){
  if(initialRegularBusy||season!==3)return;initialRegularBusy=true;
  const requestedStage=stage;
  try{const regular=kind==="player"&&requestedStage==="regular"&&readRegularLive?await readRegularLive():readSeason3Regular(await readPublic(SEASON3_REGULAR_URL,true));
    if(season===3&&stage===requestedStage){data.regular=regular;delete errors.regular;}}
  catch{if(season===3&&stage===requestedStage)errors.regular="レギュラー成績を取得できません";}
  finally{initialRegularBusy=false;refreshModel();if(season===3&&stage!==requestedStage&&!data.regular)void loadRegular();}
}
function setOnAir(active){
  if(active===onAir)return;
  onAir=active;
  if(!active){
    window.homHoldRankingStartup?.();
    cancelAnimation();
    if(latest){showRankingStandby(latest);displayed=latest;}
    return;
  }
  if(autoPage)page=1;
  enterPending=true;present(true);
}
if(sceneMode){
  lifecycle.subscribe(setOnAir);
  // A cold-loaded pregame browser can miss the initial OBS active event.
  // Only pregame is allowed this fallback; never reveal player/postgame early.
  if(pregame){
    const recover=()=>{
      if(!lifecycle.hasActiveEvent?.()&&lifecycle.isVisible?.())setOnAir(true);
    };
    setTimeout(recover,650);
    document.addEventListener("visibilitychange",()=>{
      if(!lifecycle.hasActiveEvent?.()){
        if(document.hidden)setOnAir(false);else recover();
      }
    });
    window.addEventListener("obsSourceVisibleChanged",()=>{
      if(!lifecycle.hasActiveEvent?.())setOnAir(!!lifecycle.isVisible?.());
    });
    window.addEventListener("obsSourceActiveChanged",()=>{
      if(lifecycle.hasActiveEvent?.())setOnAir(lifecycle.isOnAir());
    });
  }
}
// In a normal browser the first audible cue must be allowed before the demo animation.
async function beginBrowserDemo(){
  if(demoStarting||demoStarted||!latest)return;
  demoStarting=true;
  const overlay=$("audio-start-overlay"),button=$("audio-start-button");
  if(button)button.disabled=true;
  const allowed=await playCue("intro");
  demoStarting=false;
  if(!allowed){
    if(overlay)overlay.hidden=false;window.homReleaseRankingStartup?.();
    if(button){button.disabled=false;button.focus?.();}
    $("sound-button").hidden=!!overlay;
    staticView(latest,false);
    return;
  }
  demoStarted=true;introPrimed=true;
  if(overlay)overlay.hidden=true;
  $("sound-button").hidden=true;
  present(true);
}
const startButton=$("audio-start-button");
if(startButton)startButton.onclick=()=>void beginBrowserDemo();
addEventListener("keydown",e=>{
  if(e.key.toLowerCase()!=="r"||animating||!onAir)return;
  if(browserDemo&&!demoStarted)void beginBrowserDemo();else present(true);
});
$("sound-button").onclick=()=>{
  // Browser autoplay permission is acquired from this direct user interaction.
  if(!onAir)return;
  if(browserDemo&&!demoStarted){void beginBrowserDemo();return;}
  if(!animating)present(true);
  else{if(audioBlocked)playCue(kind==="player"?"intro":"click");if(kind==="team"){replayQueued=true;$("sound-button").textContent="音あり再生待ち";}}
};
if(demo){
  const sample=kind==="player"?samplePlayerInputs():sampleInputs();
  // Demonstration data can preview a future season without publishing any results.
  if(season!==3||stage!=="final"){
    sample.records=sample.records.map(m=>({...m,season,stage,matchId:`S${season}-${stage.toUpperCase()}-${m.matchNumber}`}));
    sample.season=season;sample.stage=stage;
  }
  if(season===3&&stage==="regular"){
    // The historical regular aggregation takes CSV-shaped player rows; keep demo in a supported stage.
    stage=sample.stage="final";sample.records=sample.records.map(m=>({...m,stage,matchId:`S3-FINAL-${m.matchNumber}`}));
    data.stage=stage;updateSeasonLabel();
  }
  if(kind==="team"&&season>3&&stage==="regular"){
    // Eight fictional team rows make both qualification cutoffs previewable.
    const extra=sample.regular.order.slice(4,8).map(([name],i)=>({
      id:"demo-extra-"+i,name:"DEMO "+(i+5),teamId:name,teamName:name,teamColor:SEASON3_TEAMS[name].color,
      rank:i+1,score:[41000,32000,26000,21000][i],points10:[410,120,-140,-390][i]
    }));
    sample.records.push({season,stage,official:true,matchNumber:2,matchId:`S${season}-REGULAR-2`,table:"A",players:extra});
  }
  Object.assign(data,sample);
  const demoSemi=stage==="semifinal"||query.get("semi")==="1";
  if(season>3)data.settings={[season]:{version:1,season,stages:{regular:{enabled:true,maxMatches:80},semifinal:{enabled:demoSemi,maxMatches:demoSemi?16:null},final:{enabled:true,maxMatches:16}}}};
  latest=buildRanking(data);if(browserDemo)void beginBrowserDemo();else present();
}else{
  const feed=await import("./public-stats-feed.js?v=4").catch(()=>null);
  if(!feed){showEmpty("公式成績の読み込みモジュールを取得できません");if(onAir)window.homReleaseRankingStartup?.();}
  else {
  readPublic=feed.readPublic;readRegularLive=feed.readRegularLive;
  if(pinnedSeason===3&&pinnedStage==="regular"){data.records=[];data.schedule=[];data.settings={};void loadRegular();setInterval(loadRegular,60000);}
  else {
  feed.startPublicFeed({keys:["schedule","results","settings"],onData(key,value,isLive){
    data[key==="results"?"records":key]=value;delete errors[key];
    if(key==="results")feedLive=isLive;
    refreshModel();
  },onError(key){
    errors[key]=key==="schedule"?"対戦カードを取得できません":key==="settings"?"大会設定を取得できません":"公式成績を取得できません";
    if(key==="schedule"&&data.schedule===null)data.schedule=[];
    if(key==="settings"&&data.settings===null)data.settings={};
    if(key==="results")feedLive=false;
    refreshModel();if(latest&&!animating)updateStatus(latest);
  }});
  if(season===3)void loadRegular();
  setInterval(()=>{if(season===3)void loadRegular();else if(!pinnedStage)refreshModel();},60000);
  }
  }
}

if(REHEARSAL){markRehearsal({badge:false});$("demo-label").hidden=false;$("demo-label").textContent="REHEARSAL / 模擬対局";}

watchObsCue({target:kind==="player"?"player-ranking":pregame?"team-pre":"team-post",
 context:()=>latest?{season,stage}:null,
 onCue:()=>{if(!latest||!onAir)return;cancelAnimation();if(autoPage)page=1;present(true);},
 onError:e=>console.warn("OBS cue:",e.message)});


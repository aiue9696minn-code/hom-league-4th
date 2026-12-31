import {watchAiOpen,publishAiOpen,publishAiOverride,mergeSharedOpen} from "./ai-open-sync.js?v=1";
import {sameHand} from "./concurrent-operations.js";
import {winBlockReason} from "./observed-tiles.js?v=3";
import {getDisplayYakuNames} from "./yaku-display.js?v=2";
import {recoverOperationLock} from "./operation-lock.js?v=5";
import {sendObsCue} from "./obs-cue-sync.js?v=1";
import {OBS_CUE_TARGETS} from "./obs-cue-scope.js?v=1";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {matchCardPosition} from "./match-card-format.js?v=2";
// HOM.LEAGUE
// Control Panel v3.5

import {
  saveMatch,saveMatchOperation,
  loadAllMatches,
  loadFinishedMatch,
  clearActiveMatch,
  cancelActiveMatch,
  subscribeConnection,subscribeMatch,forceStopRehearsalMatch,resetRehearsalData,openArchivedCorrection,exportMatchBackup
} from "./firebase-sync.js?v=18";

import { auth } from "./firebase-config.js";
import { renderDoraPanel } from "./control-dora.js?v=147";
import {openObservedTiles} from "./control-observed-tiles.js?v=147";

import {
  resetCompetitionSetup,
  readCompetitionSetup
} from "./competition-setup.js?v=6";

import {
  createRosterFields
} from "./control-roster.js?v=4";

import {
  buildScheduledMatch,
  matchesScheduledRoster,
  loadScheduledMatch,
  saveScheduledMatch,
  removeScheduledMatch
} from "./schedule-sync.js?v=7";

import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  WINDS,
  createMatch,
  getRoundName,
  getRoundWind,
  getDealer,
  checkTotalScore,
  toggleRiichi,
  toggleOpen,
  applyWin,
  applyDraw,
  correctMatch,
  undo
} from "./match-engine.js?v=5";

import {
  calculateWin,
  calculateDraw
} from "./mahjong-engine.js";

import {
  calculateYaku,
  getYakuButtons,
  getYakumanButtons,
  toggleYaku,
  toggleYakuman,
  normalizeYaku
} from "./yaku-engine.js?v=2";

const $ = id => document.getElementById(id);
// Only rehearsal hides display-only inputs by default. The official
// workflow is unaffected until the new observer source is validated.
const aiHideManual=()=>REHEARSAL&&$("obs-ai-hide-manual")?.checked===true;
$("obs-ai-input-mode").hidden=false;
if(!REHEARSAL){$("obs-ai-hide-manual").closest("label").hidden=true;}
// AI candidates remain optional and are only committed with the hand result.
try{$("obs-ai-open").checked=localStorage.getItem("hom-ai-open-"+(REHEARSAL?"rehearsal":"official"))!=="off";}catch{}
$("obs-ai-hide-manual").addEventListener("change",()=>{if(REHEARSAL)render();});

let currentTable = new URLSearchParams(location.search).get("table")==="B"?"B":"A";
// Read only confirmed open-meld flags from the local spectator service.
// Show the confirmed candidate as an active operator button; commit at operator confirmation.
let aiOpenScope=null,aiOpenIds=new Set(),aiOpenOverrides=new Set(),sharedOpenIds=new Set(),sharedOverrides=new Set(),sharedStop=null,sharedScope=null,sharedStatus="waiting",sharedPublishing=false,sharedError=false,sharedRetryAt=0,aiOpenConnected=false,aiOpenPolling=false,aiOpenPacket="waiting",aiOpenLastCheck=0,aiOpenTimer=0;
const aiMode=REHEARSAL?"rehearsal":"official";
const aiOpenEnabled=()=>$("obs-ai-open")?.checked===true;
const aiHandScope=m=>m?.status==="playing"&&!m.correctionMode?JSON.stringify([aiMode,currentTable,m.matchId,m.startedAt,getRoundName(m),m.honba,m.handNumber]):null;
function clearAiOpen(){sharedStop?.();sharedStop=null;sharedScope=null;sharedStatus="waiting";sharedOpenIds.clear();sharedOverrides.clear();sharedError=false;sharedRetryAt=0;aiOpenScope=null;aiOpenIds.clear();aiOpenOverrides.clear();aiOpenConnected=false;aiOpenPacket="waiting";aiOpenLastCheck=0;}
function aiOpenFor(m){
 return aiOpenEnabled()&&aiOpenScope===aiHandScope(m)&&aiOpenScope!==null?new Set([...aiOpenIds,...sharedOpenIds].filter(id=>!aiOpenOverrides.has(id)&&!sharedOverrides.has(id))):new Set();
}
function applyAiOpen(m,ids,scope){
 if(scope!==aiHandScope(m)){if(ids.size)throw Error("局が変更されました。もう一度確認してください");return m;}
 for(const p of m.players)if(ids.has(String(p.id))&&!p.riichi)p.open=true;
 return m;
}
function updateAiOpenStatus(){
 const m=getMatch(),ids=aiOpenFor(m),names=m?.players?.filter(p=>ids.has(String(p.id))&&!p.riichi).map(p=>p.name)||[];
 const connectionNote=!aiOpenEnabled()?"手動入力":names.length?"AI副露："+names.join("・"):aiOpenConnected&&aiOpenPacket==="matched"?"AI接続中・確定副露なし":aiOpenConnected?"AI接続中・卓／局情報の一致待ち":"別PCのAI認識結果待ち";
 $("obs-ai-open-status").textContent=connectionNote+(aiOpenEnabled()?(sharedError||sharedStatus==="error"?" ／ 共有エラー（手動入力可）":sharedStatus==="ready"?" ／ PC間同期中":" ／ 共有接続待ち"):"")+(aiOpenEnabled()&&aiOpenLastCheck?" ／ 最終確認 "+new Date(aiOpenLastCheck).toLocaleTimeString("ja-JP",{hour12:false}):"");
 const win=$("win-ai-open-status"),p=m?.players?.[selectedWinner];
 win.hidden=!p||!ids.has(String(p.id))||p.riichi;
 win.textContent=win.hidden?"":"AI副露確認済み：喰い下がりを反映";
}
function scheduleAiOpen(delay=1000){
 clearTimeout(aiOpenTimer);aiOpenTimer=setTimeout(()=>void pollAiOpen(),delay);
}
function aiOpenCardsNeedRefresh(m){
 if(!m)return false;
 const buttons=$("player-cards").querySelectorAll(".open-btn"),ids=aiOpenFor(m);
 return buttons.length!==m.players.length||m.players.some((p,i)=>{
  const candidate=!p.riichi&&ids.has(String(p.id));
  return buttons[i].classList.contains("active")!==Boolean(p.open||candidate)||buttons[i].classList.contains("ai-open")!==Boolean(candidate&&!p.open);
 });
}
// Only authenticated controls subscribe. The recognizing PC publishes
// positive flags; another operator never needs a localhost AI service.
function ensureSharedOpen(m,scope){
 if(!scope||!auth.currentUser||!connected||!ready||!aiOpenEnabled())return;
 if(sharedScope===scope)return;
 sharedStop?.();sharedScope=scope;sharedStatus="waiting";
 try{
  sharedStop=watchAiOpen(currentTable,scope,packet=>{
   if(scope!==aiHandScope(getMatch())||scope!==sharedScope||!aiOpenEnabled())return;
   const {flags,overrides}=mergeSharedOpen(packet,getMatch().players);
   sharedOpenIds=flags;sharedOverrides=overrides;sharedStatus="ready";
   if(!busy&&aiOpenCardsNeedRefresh(getMatch()))refreshAiOpenCards();else updateAiOpenStatus();
  },()=>{if(sharedScope===scope){sharedStatus="error";updateAiOpenStatus();}});
 }catch{sharedStatus="error";}
}
async function shareLocalOpen(m,scope){
 if(sharedPublishing||Date.now()<sharedRetryAt||!aiOpenEnabled()||!connected||!ready||!auth.currentUser||scope!==sharedScope||scope!==aiHandScope(getMatch()))return;
 const missing=m.players.flatMap((p,i)=>aiOpenIds.has(String(p.id))&&!sharedOpenIds.has(String(p.id))&&!p.riichi?[i]:[]);
 if(!missing.length)return;
 sharedPublishing=true;
 try{await publishAiOpen(currentTable,scope,missing);if(sharedScope===scope)sharedError=false;}
 catch{if(sharedScope===scope){sharedError=true;sharedRetryAt=Date.now()+5000;}}
 finally{sharedPublishing=false;updateAiOpenStatus();}
}
async function pollAiOpen(){
 if(aiOpenPolling)return;
 clearTimeout(aiOpenTimer);
 if(!aiOpenEnabled()){clearAiOpen();updateAiOpenStatus();scheduleAiOpen();return;}
 const m=getMatch(),scope=aiHandScope(m);
 if(aiOpenScope!==scope){clearAiOpen();aiOpenScope=scope;}
 if(!scope){updateAiOpenStatus();scheduleAiOpen();return;}
 ensureSharedOpen(m,scope);
 aiOpenPolling=true;
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),2500);
 const before=JSON.stringify([...aiOpenFor(m)]);
 try{
  const r=await fetch("http://127.0.0.1:8796/api/control-open?table="+currentTable+"&mode="+aiMode+"&_="+Date.now(),{cache:"no-store",signal:ctrl.signal});
  if(!r.ok)throw Error();
  const data=(await r.json()).data;
  if(scope!==aiHandScope(getMatch())||!aiOpenEnabled())return;
  aiOpenConnected=true;aiOpenLastCheck=Date.now();
  const matched=data&&data.key===JSON.stringify([currentTable,m.matchId,m.startedAt])&&data.round===getRoundWind(m)+(m.kyoku%4+1)+"局"&&data.honba===m.honba&&data.mode===aiMode&&data.handNumber===m.handNumber&&Array.isArray(data.openIds);
  aiOpenPacket=matched?"matched":data?"mismatch":"waiting";
  if(matched){
   for(const id of data.openIds)if(m.players.some(p=>String(p.id)===id&&!p.riichi))aiOpenIds.add(id);
   void shareLocalOpen(m,scope);
  }
 }catch{if(scope===aiHandScope(getMatch())){aiOpenConnected=false;}}finally{
  clearTimeout(timer);aiOpenPolling=false;
  // Keep polling even if a UI refresh throws; compare actual buttons too.
  scheduleAiOpen(750);
  updateAiOpenStatus();
  if(!busy&&scope===aiHandScope(getMatch())&&(before!==JSON.stringify([...aiOpenFor(getMatch())])||aiOpenCardsNeedRefresh(getMatch())))refreshAiOpenCards();
 }
}
function refreshAiOpenCards(){
 const m=getMatch();if(m){renderPlayers(m);refreshLock();}
 updateAiOpenStatus();
 if($("win-dialog").open){renderYakuButtons();updateWinPreview();}
}
$("obs-ai-open").addEventListener("change",()=>{try{localStorage.setItem("hom-ai-open-"+aiMode,aiOpenEnabled()?"on":"off");}catch{}clearAiOpen();refreshAiOpenCards();if(aiOpenEnabled())void pollAiOpen();});
window.addEventListener("focus",()=>void pollAiOpen());
window.addEventListener("pageshow",()=>void pollAiOpen());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void pollAiOpen();});
scheduleAiOpen(0);

let busy = false;
let ready = false;
let connected = false;
let stopConnection = null;
let stopMatches=[];
const pendingRemote=new Map();
let authGeneration = 0;
let connectionVersion=0;
let reconnectPending=false;

const connectionLabel = document.createElement("p");

connectionLabel.setAttribute("role", "status");

$("control-panel").prepend(connectionLabel);

// ====================
// 接続・操作制御
// ====================

function refreshLock() {
  connectionLabel.textContent =
    !connected
      ? "Firebase：未接続"
      : busy
        ? "Firebase：処理中…"
        : ready
          ? "Firebase：接続中"
          : "Firebase：復元待ち";

  $("control-panel").inert = busy;

  document.querySelectorAll("dialog").forEach(d => {
    d.inert = busy;
  });
}

function requireReady() {
  if (!auth.currentUser || !ready || !connected || busy) {
    throw new Error("接続・復元完了を待ってください");
  }
}

function setBusy(value) {
  busy = value;
  refreshLock();
  if(!busy&&reconnectPending)queueMicrotask(recoverLatest);
  if(!busy&&pendingRemote.size)queueMicrotask(flushRemote);
}

document.querySelectorAll("dialog").forEach(d => {
  d.addEventListener("cancel", e => {
    if (busy) e.preventDefault();
  });
});

const matches = {
  A: null,
  B: null
};

let winMethod = "ron";
let selectedWinner = -1;
let selectedLoser = -1;
let selectedYaku = [];
let selectedYakuman = [];
let tenpai = [false, false, false, false];
let correctionBaseline=null;

function status(message, type = "") {
  $("status").textContent = message;
  $("status").className = type;
}

function getMatch() {
  return matches[currentTable];
}

function formatScore(score) {
  return score.toLocaleString("ja-JP");
}

function signed(value) {
  return (value > 0 ? "+" : "") + formatScore(value);
}

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) node.className = className;

  if (text !== undefined) {
    node.textContent = text;
  }

  return node;
}

// ====================
// ログイン
// ====================

$("login-btn").onclick = async () => {
  $("login-btn").disabled = true;

  try {
    await signInWithEmailAndPassword(
      auth,
      $("email").value.trim(),
      $("password").value
    );

    $("password").value = "";

  } catch (error) {

    status(error.message, "error");

  } finally {

    $("login-btn").disabled = false;

  }
};

$("logout-btn").onclick = async () => {
  try {

    await signOut(auth);

    status("ログアウトしました");

  } catch (error) {

    status(error.message, "error");

  }
};

onAuthStateChanged(auth, async user => {

  const generation = ++authGeneration;

  stopConnection?.();
  stopMatches.forEach(stop=>stop());stopMatches=[];pendingRemote.clear();clearAiOpen();

  ready = false;
  connected = false;
  reconnectPending=false;
  connectionVersion++;

  matches.A = null;
  matches.B = null;

  $("login-panel").hidden = !!user;
  $("control-panel").hidden = !user;

  document.querySelectorAll("dialog[open]").forEach(d => {
    d.close();
  });

  setBusy(false);

  if (!user) {

    $("match-id").value = "";

    createSetupFields();

    return;

  }

  stopConnection = subscribeConnection(value => {
    if(generation!==authGeneration)return;
    if(connected!==value)connectionVersion++;
    if(!value&&(connected||ready)){
      reconnectPending=true;
      ready=false;
      status("接続が切れました。再接続後に最新の試合状態を取得します。","error");
    }
    connected=value;
    refreshLock();
    if(connected&&reconnectPending)queueMicrotask(recoverLatest);
  });

  setBusy(true);

  try {

    const loaded = await loadAllMatches();

    if (generation !== authGeneration) return;

    Object.assign(matches, loaded);
    stopMatches=["A","B"].map(table=>subscribeMatch(table,value=>{
      if(generation!==authGeneration)return;
      pendingRemote.set(table,value);if(!busy)queueMicrotask(flushRemote);
    },()=>{if(generation===authGeneration){reconnectPending=true;if(!busy)queueMicrotask(recoverLatest);}}));

    ready = connected && !reconnectPending;
    if(!connected)reconnectPending=true;

    createSetupFields();

    render();

    status(ready?"試合データを復元しました":"接続確認中。再接続後に最新の試合状態を取得します。", ready?"success":"");

  } catch (error) {

    if(generation!==authGeneration)return;
    if(!connected)reconnectPending=true;
    status(
      "復元失敗：" + error.message + " ／ 再読み込みしてください",
      "error"
    );

  } finally {

    if (generation === authGeneration) {
      setBusy(false);
    }

  }
});

// ====================
// 卓切り替え
// ====================

function switchTable(table) {
  if(busy)return;
  document.querySelectorAll("dialog[open]").forEach(d=>d.close());

  const changed = currentTable !== table;

  currentTable = table;
  if(changed){clearAiOpen();scheduleAiOpen(0);}
  const u=new URL(location.href);u.searchParams.set("table",table);history.replaceState(null,"",u);

  $("table-a").classList.toggle(
    "active",
    table === "A"
  );

  $("table-b").classList.toggle(
    "active",
    table === "B"
  );

  if (changed) {

    $("match-id").value = "";

    createSetupFields();

  }

  render();

}

for(const t of ["A","B"]){const link=$("table-tab-"+t.toLowerCase());if(link){const u=new URL(location.href);u.searchParams.set("table",t);link.href=u.href;}}
$("table-a").classList.toggle("active",currentTable==="A");$("table-b").classList.toggle("active",currentTable==="B");
$("table-a").onclick = () => switchTable("A");

$("table-b").onclick = () => switchTable("B");

// ====================
// 試合設定
// ====================

let rosterFields = null;
const todayJST=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function refreshRosterKey(){if(rosterFields?.keyChanged()){$("schedule-status").textContent="試合設定を変更しました。選手は保持されています。新しい試合として公開確定してください";$("schedule-panel").open=true;}}
let rosterListeners=false;

function createSetupFields() {

  resetCompetitionSetup(currentTable);

  rosterFields = createRosterFields(
    $("setup-players"), WINDS, $("setup-seats"), {
      getMatchId:()=>$("match-id").value,
      onUpdate:state=>{$("schedule-save").disabled=state.selected!==4||state.fetching;$("schedule-load").disabled=state.fetching;$("start-btn").hidden=!state.canStart;const link=$("schedule-preview");link.hidden=!state.published;if(state.published){const url=new URL("./obs-match-card.html",location.href);url.searchParams.set("table",currentTable);url.searchParams.set("match",$("match-id").value);if(REHEARSAL)url.searchParams.set("rehearsal","1");link.href=url.href;}}
    }
  );
  if(!rosterListeners){rosterListeners=true;for(const id of ["competition-season","competition-stage","competition-section","competition-game"]){for(const event of ["input","change"])$(id).addEventListener(event,refreshRosterKey);}}

  $("schedule-date").value = todayJST();
  $("schedule-panel").open=true;
  $("schedule-time").value = "";
  $("schedule-status").textContent = "";

}

// ====================
// 対戦カード・日程
// ====================

async function assertScheduleEditable(matchId) {
  const latest = await loadAllMatches();

  if (Object.values(latest).some(m => m?.matchId === matchId) ||
      await loadFinishedMatch(matchId)) {
    throw new Error("開始済み・終了済みの試合は事前登録を変更できません");
  }
}

function verifyScheduleConnection(generation) {
  if (generation !== authGeneration || !auth.currentUser || !connected) {
    throw new Error("接続状態が変更されました");
  }
}

async function runScheduleOperation(operation) {
  const generation = authGeneration;
  let locked = false;

  try {
    requireReady();

    if (getMatch()) throw new Error("試合が設定済みです");

    const table = currentTable;
    const competition = readCompetitionSetup(table);

    if (!competition.official) {
      throw new Error("事前登録する公式戦のステージを選択してください");
    }

    setBusy(true);
    locked = true;
    $("schedule-status").textContent = "処理中…";

    const message = await operation({
      competition, table, generation, roster: rosterFields
    });

    if (generation === authGeneration) {
      $("schedule-status").textContent = message || "";
    }
  } catch (error) {
    if (generation === authGeneration) {
      $("schedule-status").textContent = "処理できませんでした：" + error.message;
    }
  } finally {
    if (locked && generation === authGeneration) setBusy(false);
  }
}

$("schedule-save").onclick = () => runScheduleOperation(async ({
  competition, table, generation, roster
}) => {
  const date = $("schedule-date").value;
  const time = $("schedule-time").value;
  const players = await roster.readPlayers({matchId:competition.matchId});
  const record = buildScheduledMatch(competition, table, date, time, players);

  await assertScheduleEditable(competition.matchId);
  const old = await loadScheduledMatch(competition.matchId);

  if (old && !window.confirm("同じ試合の公開対戦カードを上書きしますか？")) {
    return "上書きを取りやめました";
  }

  verifyScheduleConnection(generation);
  await saveScheduledMatch(record,old);
  verifyScheduleConnection(generation);
  roster.confirmPublished(record);
  return `${competition.matchId} の出場選手を公開確定しました。実際の席順が決まり次第、下のボタンで設定してください`;
});

$("schedule-load").onclick = () => runScheduleOperation(async ({
  competition, table, generation, roster
}) => {
  const card = await loadScheduledMatch(competition.matchId);
  if (!card) throw new Error("この試合は事前登録されていません");
  if (card.table !== table) {
    throw new Error(`${card.table}卓で登録されています。操作する卓を切り替えてください`);
  }

  verifyScheduleConnection(generation);
  await roster.applySelections(card);

  verifyScheduleConnection(generation);
  $("schedule-date").value = card.date;
  $("schedule-time").value = card.time || "";
  return "公開済みの4選手を読み込みました。実際の席順をボタンで設定してください";
});

$("schedule-remove").onclick = () => runScheduleOperation(async ({
  competition, generation, roster
}) => {
  await assertScheduleEditable(competition.matchId);
  const old = await loadScheduledMatch(competition.matchId);

  if (!old) throw new Error("この試合は事前登録されていません");

  if (!window.confirm("この公開対戦カードを取り消しますか？ 試合成績は変更されません。")) {
    return "取り消しを中断しました";
  }

  verifyScheduleConnection(generation);
  await removeScheduledMatch(competition.matchId,old);
  roster.resetPublication();
  return "対戦カードの登録を取り消しました";
});

$("start-btn").onclick = async () => {

  let locked = false;

  const generation = authGeneration;

  try {

    if (!auth.currentUser) {
      throw new Error("ログインしてください");
    }

    requireReady();

    if (getMatch()) {
      throw new Error("試合が設定済みです");
    }

    const table = currentTable;

    const competition = readCompetitionSetup(table);

    const matchId = competition.matchId;

    if (!matchId) {
      throw new Error("試合IDを入力してください");
    }

    if (!/^[A-Za-z0-9_-]{1,80}$/.test(matchId)) {

      throw new Error(
        "試合IDは半角英数字・ハイフン・アンダースコアで入力してください"
      );

    }

    setBusy(true);

    locked = true;

    const players = await rosterFields.readPlayers({seatOrder:true,matchId});

    if (competition.official) {
      const scheduled = await loadScheduledMatch(matchId);

      if (!scheduled || !matchesScheduledRoster(scheduled, table, players)) {
        throw new Error(
          "登録済みの対戦カードと卓・出場選手が一致しません。カードを読み込むか事前登録を修正してください"
        );
      }
    }

    if(competition.official&&!window.confirm("実際の席順を確認してください。\n"+players.map((p,i)=>WINDS[i]+"家："+p.name).join("\n")+"\nこの席順で試合を開始しますか？"))return;
    const match = createMatch(players);

    Object.assign(match, competition, {rehearsal:REHEARSAL});

    match.table = table;

    match.players.forEach((player, i) => {

      player.teamName = players[i].teamName;

      player.teamColor = players[i].teamColor;

      player.teamLogo = players[i].teamLogo;

    });

    const latest = await loadAllMatches();

    if (
      latest[table] ||
      Object.values(latest).some(
        m => m?.matchId === matchId
      ) ||
      await loadFinishedMatch(matchId)
    ) {

      throw new Error(
        "試合ID重複または卓が設定済みです"
      );

    }

    if (
      generation !== authGeneration ||
      !auth.currentUser ||
      !connected
    ) {

      throw new Error(
        "接続状態が変更されました"
      );

    }

    await saveMatch(table, match, null);

    if (generation !== authGeneration) return;

    matches[table] = match;

    render();

    status(
      `${table}卓の試合を開始しました`,
      "success"
    );

  } catch (error) {

    if (generation === authGeneration) {
      status(error.message, "error");
    }

  } finally {

    if (locked && generation === authGeneration) {
      setBusy(false);
    }

  }
};

// ====================
// 操作実行
// ====================

async function execute(operation,target=null) {

  let locked = false;
  const generation=authGeneration;
  const table = currentTable;

  try {

    requireReady();

    if (!auth.currentUser) {
      throw new Error("ログインしてください");
    }

    if (!getMatch()) {
      throw new Error("試合がありません");
    }

    const expected = getMatch();
    setBusy(true);
    locked = true;
    const next=await saveMatchOperation(table,expected,draft=>{
      const result=operation(draft);
      if(!checkTotalScore(result).valid)throw Error("合計点数が一致しません");
      return result;
    },target);
    if(generation!==authGeneration)return false;
    matches[table] = next;

    render();

    status(
      "操作を反映・保存しました",
      "success"
    );

    return true;

  } catch (error) {

    if(generation===authGeneration){status(error.message, "error");if(locked)reconnectPending=true;}

    return false;

  } finally {

    if (locked&&generation===authGeneration) setBusy(false);

  }
}

// ====================
// 選手カード
// ====================

function renderPlayers(match) {

  $("player-cards").replaceChildren();

  match.players.forEach((player, i) => {

    const card = element("div", "player-card");

    card.classList.toggle(
      "dealer",
      match.status === "playing" &&
      i === getDealer(match)
    );

    card.classList.toggle(
      "riichi",
      player.riichi
    );

    card.innerHTML = `
      <div class="player-header">
        <div class="player-seat"></div>
        <div>
          <div class="player-name"></div>
          <div class="player-team"></div>
        </div>
      </div>
      <div class="player-score"></div>
      <div class="player-actions">
        <button class="riichi-btn">立直</button>
        <button class="open-btn">副露</button>
        <button class="observed-btn" type="button">待ち・副露牌</button>
      </div>
      <p class="observed-card-status" hidden></p>
    `;

    card.querySelector(".player-seat").textContent =
      player.seat;

    card.querySelector(".player-name").textContent =
      player.name;

    card.querySelector(".player-team").textContent =
      player.teamName ||
      player.teamId ||
      "";

    const score = card.querySelector(".player-score");

    score.textContent = formatScore(player.score);

    score.classList.toggle(
      "negative",
      player.score < 0
    );

    const riichiBtn = card.querySelector(".riichi-btn");

    const openBtn = card.querySelector(".open-btn");

    riichiBtn.classList.toggle(
      "active",
      player.riichi
    );

    const aiCandidate=!player.riichi&&aiOpenFor(match).has(String(player.id)),effectiveOpen=player.open||aiCandidate;
    openBtn.classList.toggle("active",effectiveOpen);
    openBtn.classList.toggle("ai-open",aiCandidate&&!player.open);
    openBtn.setAttribute("aria-pressed",String(effectiveOpen));
    openBtn.title=aiCandidate&&!player.open?"AI副露認識済み（クリックで手動解除）":"副露を手動で切り替える";

    riichiBtn.disabled =
      effectiveOpen ||
      match.status !== "playing";

    openBtn.disabled =
      player.riichi ||
      match.status !== "playing";

    riichiBtn.onclick = () => {

      execute(match => toggleRiichi(match, i),{kind:"player",index:i});

    };

    openBtn.onclick = () => {

      const id=String(player.id);
      if(aiCandidate){
       aiOpenOverrides.add(id);
       const scope=aiHandScope(match);
       if(scope&&scope===sharedScope&&auth.currentUser&&connected){
        void publishAiOverride(currentTable,scope,i).catch(()=>{if(sharedScope===scope){sharedError=true;updateAiOpenStatus();}});
       }
       if(!player.open){refreshAiOpenCards();return;}
      }
      execute(match => toggleOpen(match, i),{kind:"player",index:i});

    };

    const ob=card.querySelector(".observed-btn"),summary=card.querySelector(".observed-card-status");
    ob.hidden=aiHideManual();ob.disabled=match.status!=="playing";ob.onclick=()=>openObservedTiles(match,i,execute);
    const waits=Object.values(player.waits||{}),melds=Object.values(player.melds||{});
    summary.hidden=aiHideManual()||!waits.length&&!melds.length;summary.textContent=[waits.length?"待ち "+waits.length+"種"+(player.furiten==="yes"?"（フリテン）":"")+(player.yakuStatus==="no"?"（役なし）":""):"",melds.length?"副露 "+melds.length+"組":""].filter(Boolean).join(" ／ ");
    $("player-cards").appendChild(card);

  });

}

// ====================
// 和了者・放銃者選択
// ====================

function resetWinDetails() {

  selectedYaku = [];

  selectedYakuman = [];

  $("dora").value = "0";

  $("aka").value = "0";

  $("ura").value = "0";

  $("fu").value = "30";

}

function createPlayerSelectButton(player, index, type) {

  const isWinner = type === "winner";

  const active = isWinner
    ? selectedWinner === index
    : selectedLoser === index;

  const blocked=isWinner?winBlockReason(player,winMethod):"";
  const disabled = !!blocked || !isWinner && (
    selectedWinner < 0 ||
    selectedWinner === index
  );

  const button = element(
    "button",
    "player-select-btn"
  );

  button.type = "button";

  button.disabled = disabled;if(blocked)button.title=blocked;

  button.classList.toggle("active", active);

  button.setAttribute(
    "aria-pressed",
    String(active)
  );

  button.appendChild(
    element(
      "span",
      "select-seat",
      `${player.seat}家`
    )
  );

  button.appendChild(
    element(
      "span",
      "select-name",
      player.name
    )
  );

  if (active) {

    button.appendChild(
      element(
        "span",
        "select-label",
        isWinner
          ? "✓ 和了者"
          : "✓ 放銃者"
      )
    );

  } else if (
    blocked || (disabled &&
    selectedWinner === index)
  ) {

    button.appendChild(
      element(
        "span",
        "select-label",
        blocked||"選択不可"
      )
    );

  }

  button.onclick = () => {
    if(disabled)return;
    if (isWinner) {

      if (selectedWinner === index) {

        selectedWinner = -1;

        selectedLoser = -1;

      } else {

        selectedWinner = index;

        if (selectedLoser === index) {
          selectedLoser = -1;
        }

      }

      resetWinDetails();

      renderPlayerSelectButtons();

      renderYakuButtons();

    } else {

      if (
        selectedWinner < 0 ||
        selectedWinner === index
      ) {

        return;

      }

      selectedLoser =
        selectedLoser === index
          ? -1
          : index;

      renderPlayerSelectButtons();

      updateWinPreview();

    }

  };

  return button;

}

function renderPlayerSelectButtons() {

  const match = getMatch();

  $("winner-buttons").replaceChildren();

  $("loser-buttons").replaceChildren();

  match.players.forEach((player, i) => {

    $("winner-buttons").appendChild(
      createPlayerSelectButton(
        player,
        i,
        "winner"
      )
    );

    $("loser-buttons").appendChild(
      createPlayerSelectButton(
        player,
        i,
        "loser"
      )
    );

  });

  updateSelectionSummary();

}

function updateSelectionSummary() {

  const match = getMatch();

  if (selectedWinner < 0) {

    $("selection-summary").textContent =
      "和了者を選択してください";

    return;

  }

  const winner =
    match.players[selectedWinner].name;

  if (winMethod === "tsumo") {

    $("selection-summary").textContent =
      `${winner} ツモ`;

    return;

  }

  if (selectedLoser < 0) {

    $("selection-summary").textContent =
      `${winner} 和了 ／ 放銃者を選択してください`;

    return;

  }

  const loser =
    match.players[selectedLoser].name;

  $("selection-summary").textContent =
    `${loser} → ${winner} ロン`;

}

// ====================
// 和了入力
// ====================

function getWinContext() {

  const match = getMatch();

  if (selectedWinner < 0) return null;

  const player =
    match.players[selectedWinner];

  return {

    open: player.open||(!player.riichi&&aiOpenFor(match).has(String(player.id))),

    riichi: player.riichi,

    method: winMethod,

    roundWind: getRoundWind(match),

    seatWind: player.seat

  };

}

function openWinDialog(method) {

  if (getMatch()?.status !== "playing") {
    return;
  }

  winMethod = method;

  selectedWinner = -1;

  selectedLoser = -1;

  resetWinDetails();

  $("win-title").textContent =
    method === "ron"
      ? "ロン入力"
      : "ツモ入力";

  $("loser-field").hidden =
    method !== "ron";

  $("winner").replaceChildren();

  $("loser").replaceChildren();

  renderPlayerSelectButtons();

  renderYakuButtons();

  $("win-dialog").showModal();

}

$("ron-btn").onclick = () => {
  openWinDialog("ron");
};

$("tsumo-btn").onclick = () => {
  openWinDialog("tsumo");
};

// ====================
// 手役ボタン
// ====================

function renderYakuButtons() {
  updateAiOpenStatus();

  const context = getWinContext();

  const ready = context !== null;

  const displayContext = context || {

    open: false,

    riichi: false,

    method: winMethod,

    roundWind: getRoundWind(getMatch()),

    seatWind: "東"

  };

  if (ready) {

    selectedYaku = normalizeYaku(
      selectedYaku,
      context
    );

  }

  const baseYakumanButtons =
    getYakumanButtons(displayContext);

  selectedYakuman = selectedYakuman.filter(
    id => baseYakumanButtons.some(
      y => y.id === id && y.baseAvailable
    )
  );

  const yakumanButtons = getYakumanButtons(
    displayContext,
    selectedYakuman
  );

  $("win-context").textContent = ready
    ? [
        `${context.roundWind}場`,
        `${context.seatWind}家`,
        context.open
          ? "副露あり"
          : "門前",
        context.riichi
          ? "立直中"
          : "立直なし"
      ].join(" / ")
    : "和了者を選択すると手役を入力できます";

  $("yaku-buttons").replaceChildren();

  getYakuButtons(
    displayContext,
    selectedYaku
  ).forEach(yaku => {

    const button = element(
      "button",
      "",
      `${yaku.name} ${yaku.han || "―"}翻`
    );

    button.type = "button";

    const automatic =
      yaku.id === "tsumo" ||
      yaku.id === "riichi";

    const active =
      ready &&
      yaku.active &&
      selectedYakuman.length === 0;

    button.disabled =
      !ready ||
      selectedYakuman.length > 0 ||
      automatic ||
      (!active && !yaku.available);

    button.classList.toggle(
      "active",
      active
    );

    button.setAttribute(
      "aria-pressed",
      String(active)
    );

    button.title = !ready
      ? "和了者を選択してください"
      : selectedYakuman.length > 0
        ? "役満選択中"
        : automatic && active
          ? "自動追加役"
          : yaku.conflictNames.length
            ? `${yaku.conflictNames.join("・")}と複合不可`
            : yaku.disabledReason;

    button.onclick = () => {

      try {

        selectedYaku = toggleYaku(
          selectedYaku,
          yaku.id,
          context
        );

        renderYakuButtons();

      } catch (error) {

        $("point-preview").textContent =
          error.message;

      }

    };

    $("yaku-buttons").appendChild(button);

  });

  $("yakuman-buttons").replaceChildren();

  yakumanButtons.forEach(yaku => {

    const button = element(
      "button",
      "",
      yaku.name
    );

    button.type = "button";

    const active =
      selectedYakuman.includes(yaku.id);

    button.disabled =
      !ready ||
      (!active && !yaku.available);

    button.classList.toggle(
      "active",
      active
    );

    button.setAttribute(
      "aria-pressed",
      String(active)
    );

    button.title = yaku.conflictNames.length
      ? `${yaku.conflictNames.join("・")}と複合不可`
      : yaku.disabledReason;

    button.onclick = () => {

      try {

        selectedYakuman = toggleYakuman(
          selectedYakuman,
          yaku.id,
          context
        );

        renderYakuButtons();

      } catch (error) {

        $("point-preview").textContent =
          error.message;

      }

    };

    $("yakuman-buttons").appendChild(button);

  });

  const hasYakuman =
    selectedYakuman.length > 0;

  $("dora").disabled =
    !ready || hasYakuman;

  $("aka").disabled =
    !ready || hasYakuman;

  $("ura").disabled =
    !ready ||
    hasYakuman ||
    !context?.riichi;

  if (!context?.riichi) {

    $("ura").value = "0";

  }

  updateWinPreview();

}

// ====================
// 和了計算
// ====================

function readNumber(id) {

  if ($(id).value.trim() === "") {

    throw new Error(
      "数値を入力してください"
    );

  }

  const value = Number($(id).value);

  if (!Number.isInteger(value)) {

    throw new Error(
      "整数を入力してください"
    );

  }

  return value;

}

function getWinInput() {
  const blocked=winBlockReason(getMatch()?.players?.[selectedWinner],winMethod);if(blocked)throw Error(blocked);


  const context = getWinContext();

  if (!context) {

    throw new Error(
      "和了者を選択してください"
    );

  }

  if (winMethod === "ron") {

    if (selectedLoser < 0) {

      throw new Error(
        "放銃者を選択してください"
      );

    }

    if (selectedWinner === selectedLoser) {

      throw new Error(
        "和了者と放銃者が重複しています"
      );

    }

  }

  const hasYakuman =
    selectedYakuman.length > 0;

  const calculation = calculateYaku({

    selected: selectedYaku,

    yakuman: selectedYakuman,

    dora: hasYakuman
      ? 0
      : readNumber("dora"),

    aka: hasYakuman
      ? 0
      : readNumber("aka"),

    ura: hasYakuman || !context.riichi
      ? 0
      : readNumber("ura"),

    fu: Number($("fu").value)

  }, context);

  return {

    ...calculation,

    method: winMethod,

    winner: selectedWinner,

    loser: winMethod === "ron"
      ? selectedLoser
      : null

  };

}

function updateWinPreview() {

  const match = getMatch();

  $("win-confirm").disabled = true;

  if (selectedWinner < 0) {

    $("fu").disabled = true;

    $("han-preview").textContent = "―";

    $("point-preview").textContent =
      "和了者を選択してください";

    return;

  }

  $("fu").disabled = false;

  if (selectedYaku.includes("chiitoitsu")) {

    $("fu").value = "25";

    $("fu").disabled = true;

  } else if (selectedYaku.includes("pinfu")) {

    $("fu").value =
      winMethod === "tsumo"
        ? "20"
        : "30";

    $("fu").disabled = true;

  }

  if (
    !selectedYaku.includes("chiitoitsu") &&
    !selectedYaku.includes("pinfu") &&
    ["20", "25"].includes($("fu").value)
  ) {

    $("fu").value = "30";

  }

  if (selectedYakuman.length > 0) {

    $("fu").disabled = true;

  }

  try {

    const input = getWinInput();

    const points = calculateWin({

      ...input,

      dealer:
        input.winner === getDealer(match),

      honba: match.honba,

      kyotaku: match.kyotaku

    });

    if (input.yakuman > 0) {

      $("han-preview").textContent =
        input.yakuman === 1
          ? "役満"
          : `${input.yakuman}倍役満`;

      $("fu").disabled = true;

    } else {

      $("han-preview").textContent =
        `${input.han}翻` +
        (input.fu
          ? ` ${input.fu}符`
          : "");

      if (input.han >= 5) {

        $("fu").disabled = true;

      }

    }

    let description;

    if (winMethod === "ron") {

      description =
        `${formatScore(points.ron)}点`;

    } else if (
      input.winner === getDealer(match)
    ) {

      description =
        `${formatScore(points.each)}点オール`;

    } else {

      description =
        `${formatScore(points.child)} / ` +
        `${formatScore(points.parent)}点`;

    }

    $("point-preview").textContent =
      `${points.limit || ""} ${description}` +
      ` ／ 総受取 ${formatScore(points.total)}点`;

    $("win-confirm").disabled = false;

  } catch (error) {

    $("han-preview").textContent = "―";

    $("point-preview").textContent =
      error.message;

  }

}

["dora", "aka", "ura", "fu"].forEach(id => {

  $(id).oninput = updateWinPreview;

});

$("win-confirm").onclick = async () => {

  try {

    const input = getWinInput(),scope=aiHandScope(getMatch()),ids=aiOpenFor(getMatch());

    if (
      await execute(
        match => applyWin(applyAiOpen(match,ids,scope), input)
      )
    ) {

      $("win-dialog").close();

    } else {

      $("point-preview").textContent =
        $("status").textContent;

    }

  } catch (error) {

    $("point-preview").textContent =
      error.message;

  }

};

$("win-cancel").onclick = () => {

  $("win-dialog").close();

};

// ====================
// 流局入力
// ====================

function renderTenpaiButtons() {

  const match = getMatch();

  $("tenpai-buttons").replaceChildren();

  match.players.forEach((player, i) => {

    const button = element(
      "button",
      "",
      `${player.seat}家 ${player.name}：` +
      (tenpai[i]
        ? "聴牌"
        : "ノーテン")
    );

    button.classList.toggle(
      "active",
      tenpai[i]
    );

    button.disabled = player.riichi;

    button.onclick = () => {

      tenpai[i] = !tenpai[i];

      renderTenpaiButtons();

    };

    $("tenpai-buttons").appendChild(button);

  });

  const changes = calculateDraw(tenpai);

  $("draw-preview").replaceChildren();

  match.players.forEach((player, i) => {

    $("draw-preview").appendChild(
      element(
        "div",
        "",
        `${player.name}：${signed(changes[i])}点`
      )
    );

  });

  $("draw-preview").appendChild(
    element(
      "div",
      "",
      tenpai[getDealer(match)]
        ? "親聴牌：連荘"
        : "親ノーテン：次局へ"
    )
  );

}

$("draw-btn").onclick = () => {

  tenpai = getMatch().players.map(
    player => player.riichi
  );

  renderTenpaiButtons();

  $("draw-dialog").showModal();

};

$("draw-confirm").onclick = async () => {
  const scope=aiHandScope(getMatch()),ids=aiOpenFor(getMatch());
  if (
    await execute(
      match => applyDraw(applyAiOpen(match,ids,scope), tenpai)
    )
  ) {

    $("draw-dialog").close();

  } else {

    $("draw-preview").textContent =
      $("status").textContent;

  }

};

$("draw-cancel").onclick = () => {

  $("draw-dialog").close();

};

// ====================
// 取り消し
// ====================

$("undo-btn").onclick = () => {
  const current=getMatch();if(current?.status==="finished"&&!window.confirm(current.correctionMode?"訂正後の終局を取り消し、再入力します。公開済み成績は次の確定まで維持されます。よろしいですか？":"終局を取り消し、直前の状態に戻します。公開成績とランキングも取り下げられます。よろしいですか？"))return;

  execute(match => undo(match));

};

// ====================
// 手動訂正
// ====================

$("correct-btn").onclick = () => {

  const match = getMatch();
  correctionBaseline=match;

  $("correct-kyoku").value =
    match.kyoku;

  $("correct-honba").value =
    match.honba;

  $("correct-kyotaku").value =
    match.kyotaku;

  $("correct-scores").replaceChildren();

  match.players.forEach((player, i) => {

    const label = element(
      "label",
      "",
      `${player.name}の持ち点`
    );

    const input = element("input");

    input.id = `correct-score-${i}`;

    input.type = "number";

    input.step = "100";

    input.value = player.score;

    label.htmlFor = input.id;

    input.oninput = updateCorrectTotal;

    $("correct-scores").append(
      label,
      input
    );

  });

  updateCorrectTotal();

  $("correct-dialog").showModal();

};

function readCorrection() {

  return {

    kyoku: readNumber("correct-kyoku"),

    honba: readNumber("correct-honba"),

    kyotaku: readNumber("correct-kyotaku"),

    scores: WINDS.map((wind, i) =>
      readNumber(`correct-score-${i}`)
    )

  };

}

function updateCorrectTotal() {

  try {

    const correction = readCorrection();

    const total = correction.scores.reduce(
      (sum, score) => sum + score,
      0
    ) + correction.kyotaku * 1000;

    const valid =
      total === 100000 &&
      correction.honba >= 0 &&
      correction.kyotaku >= 0 &&
      correction.kyoku >= 0 &&
      correction.kyoku <= 7 &&
      correction.kyotaku >= getMatch().players
        .filter(p => p.riichi).length &&
      correction.scores.every(
        s => s % 100 === 0
      );

    $("correct-total").textContent =
      `合計：${formatScore(total)}点`;

    $("correct-total").classList.toggle(
      "error",
      !valid
    );

    $("correct-confirm").disabled = !valid;

  } catch (error) {

    $("correct-total").textContent =
      error.message;

    $("correct-total").classList.add(
      "error"
    );

    $("correct-confirm").disabled = true;

  }

}

[
  "correct-kyoku",
  "correct-honba",
  "correct-kyotaku"
].forEach(id => {

  $(id).oninput = updateCorrectTotal;

});

$("correct-confirm").onclick = async () => {

  try {

    const correction = readCorrection();
    if(!equalRevision(correctionBaseline,getMatch()))throw Error("別の担当者が更新しました。手動訂正を閉じて最新の点数から入力してください。");

    if (
      await execute(
        match => correctMatch(
          match,
          correction
        )
      )
    ) {

      $("correct-dialog").close();

    } else {

      $("correct-total").textContent =
        $("status").textContent;

    }

  } catch (error) {

    $("correct-total").textContent =
      error.message;

  }

};

$("correct-cancel").onclick = () => {

  $("correct-dialog").close();

};

// ====================
// 対局履歴
// ====================

function createHistoryRow(hand) {

  const row = element(
    "div",
    "hand-record"
  );

  row.appendChild(
    element(
      "div",
      "hand-round",
      hand.round
    )
  );

  const result = hand.result;

  if (result.type === "win") {

    const winner =
      hand.players[result.winner].name;

    const method =
      result.method === "ron"
        ? "ロン"
        : "ツモ";

    row.appendChild(
      element(
        "div",
        "",
        `${winner} ${method} ` +
        `${formatScore(result.points.total)}点`
      )
    );

    if (result.method === "ron") {

      row.appendChild(
        element(
          "div",
          "",
          `放銃：${hand.players[result.loser].name}`
        )
      );

    }

    const yakuNames = getDisplayYakuNames(result);

    row.appendChild(
      element(
        "div",
        "",
        yakuNames.join("・")
      )
    );

    row.appendChild(
      element(
        "div",
        "",
        result.yakuman
          ? (
              result.yakuman === 1
                ? "役満"
                : `${result.yakuman}倍役満`
            )
          : `${result.han}翻` +
            (result.fu
              ? ` ${result.fu}符`
              : "") +
            ` ${result.limit || ""}`
      )
    );

  } else {

    const names = hand.players
      .filter((p, i) => result.tenpai[i])
      .map(p => p.name);

    row.appendChild(
      element(
        "div",
        "",
        `流局 ／ 聴牌：${names.join("・") || "なし"}`
      )
    );

  }

  hand.players.forEach((player, i) => {

    row.appendChild(
      element(
        "div",
        "",
        `${player.name}：${signed(result.changes[i])}点`
      )
    );

  });

  return row;

}

function renderHistory(match) {

  $("hand-history").replaceChildren();

  $("last-hand").replaceChildren();

  if (!match.hands.length) {

    $("last-hand").textContent =
      "まだ記録がありません";

    return;

  }

  const last =
    match.hands[match.hands.length - 1];

  $("last-hand").appendChild(
    createHistoryRow(last)
  );

  [...match.hands].reverse().forEach(hand => {

    $("hand-history").appendChild(
      createHistoryRow(hand)
    );

  });

}

// ====================
// 終局結果
// ====================

function renderFinalResults(match) {

  $("final-results").replaceChildren();

  if (match.status !== "finished") return;

  match.results.forEach(result => {

    const row = element(
      "div",
      "final-row"
    );

    const rank = element(
      "div",
      "final-rank",
      `${result.rank}着`
    );

    const nameBox = element("div");

    nameBox.appendChild(
      element(
        "strong",
        "",
        result.name
      )
    );

    nameBox.appendChild(
      element(
        "div",
        "",
        `${formatScore(result.score)}点`
      )
    );

    const point = element(
      "div",
      "final-point",
      (result.leaguePoint > 0
        ? "+"
        : "") +
      result.leaguePoint.toFixed(1)
    );

    point.classList.toggle(
      "positive",
      result.leaguePoint > 0
    );

    point.classList.toggle(
      "negative",
      result.leaguePoint < 0
    );

    row.append(
      rank,
      nameBox,
      point
    );

    $("final-results").appendChild(row);

  });

}

// ====================
// 試合中止・やり直し
// ====================

$("cancel-match-btn").onclick = async () => {

  const table = currentTable;

  const match = getMatch();

  const generation = authGeneration;

  if (match?.status !== "playing") {
    return;
  }

  if (!window.confirm(
    match.correctionMode?"訂正作業を中止しますか？公開済みの試合結果とLIVE表示は変更されません。":
    `${table}卓の試合を中止しますか？\n` +
    "この試合の局履歴と入力内容は削除されます。\n" +
    "公式成績には反映されません。"
  )) {

    return;

  }

  let locked = false;

  try {

    requireReady();

    setBusy(true);

    locked = true;

    await cancelActiveMatch(
      table,
      match
    );

    if (generation !== authGeneration) {
      return;
    }

    matches[table] = null;

    // シーズンを引き継ぐ

    if (Number.isInteger(match.season)) {

      $("competition-season").value =
        match.season;

    }

    // ステージを引き継ぐ

    if (
      ["test", "regular", "semifinal", "final"].includes(
        match.stage
      )
    ) {

      $("competition-stage").value =
        match.stage;

    }

    // 試合番号を引き継ぐ

    if (Number.isInteger(match.matchNumber)) {

      const pos=matchCardPosition(match);
      $("competition-section").value=pos.section;
      $("competition-game").value=pos.game;
      $("competition-number").value=match.matchNumber;

    }

    createSetupFields();

    render();

    status(
      `${table}卓の試合を中止しました。選手を設定し直してください。`,
      "success"
    );

  } catch (error) {

    if (generation === authGeneration) {

      status(
        "中止失敗：" + error.message,
        "error"
      );

    }

  } finally {

    if (
      locked &&
      generation === authGeneration
    ) {

      setBusy(false);

    }

  }

};

// ====================
// 次の試合
// ====================

$("new-match-btn").onclick = async () => {

  if (getMatch()?.status !== "finished") {
    return;
  }

  if (
    !window.confirm(
      "保存済みの試合記録を残して次の試合を設定しますか？"
    )
  ) {

    return;

  }

  let locked = false;

  try {

    requireReady();

    setBusy(true);

    locked = true;

    const table = currentTable;

    await clearActiveMatch(table, getMatch());

    matches[table] = null;

    $("match-id").value = "";

    createSetupFields();

    render();

    status(
      "次の試合を設定してください",
      "success"
    );

  } catch (error) {

    status(error.message, "error");

  } finally {

    if (locked) setBusy(false);

  }

};

// ====================
// 画面更新
// ====================

function render() {

  const match = getMatch();
  const scope=aiHandScope(match);
  if(aiOpenScope!==scope){clearAiOpen();aiOpenScope=scope;}
  ensureSharedOpen(match,scope);
  updateAiOpenStatus();
  updateObsCueContext();

  $("archive-correction-note").hidden=!match?.correctionMode||match.status==="finished";
  $("cancel-match-btn").textContent=match?.correctionMode?"訂正を中止":"試合中止";
  $("setup-panel").hidden = !!match;

  $("match-panel").hidden = !match;

  $("finish-panel").hidden =
    !match ||
    match.status !== "finished";

  if (!match) return;

  const playing =
    match.status === "playing";

  $("round-name").textContent =
    getRoundName(match);

  $("kyotaku-display").textContent =
    `供託：${match.kyotaku}本`;

  renderPlayers(match);

  // ドラ設定画面

  if(aiHideManual()){
    const panel=$("dora-control-panel");if(panel)panel.hidden=true;
  }else renderDoraPanel(match,execute);

  const total = checkTotalScore(match);

  $("total-score").textContent =
    `持ち点＋供託：${formatScore(total.total)}点`;

  $("total-score").classList.toggle(
    "error",
    !total.valid
  );

  $("undo-btn").disabled =
    !match.undoHistory.length;

  [
    "ron-btn",
    "tsumo-btn",
    "draw-btn",
    "correct-btn",
    "cancel-match-btn"
  ].forEach(id => {

    $(id).disabled = !playing;

  });

  renderHistory(match);

  renderFinalResults(match);

}

// ====================
// 初期化
// ====================

createSetupFields();

render();

if(REHEARSAL){const master=$("team-master-link");master.setAttribute("data-production","");master.target="_blank";master.rel="noopener";master.textContent="チーム編成（共通）";master.title="本番・模擬共通のチーム・選手マスターを別タブで開きます";}
markRehearsal();
if(REHEARSAL){document.getElementById("rehearsal-link").hidden=true;document.getElementById("production-link").hidden=false;}

// After a disconnect, lock scoring until a fresh read of both tables succeeds.
function equalRevision(a,b){return !a||!b?a===b:a.matchId===b.matchId&&a.startedAt===b.startedAt&&(a.revision||a.updatedAt||null)===(b.revision||b.updatedAt||null);}
function flushRemote(){
 if(busy||!ready||!connected||!auth.currentUser)return;
 let currentChanged=false;
 for(const [table,value] of pendingRemote){
   if(equalRevision(matches[table],value))continue;
   if(table===currentTable)currentChanged=true;else matches[table]=value;
 }
 pendingRemote.clear();
 if(currentChanged){reconnectPending=true;void recoverLatest();}
}
async function recoverLatest(){
 if(!reconnectPending||!connected||busy||!auth.currentUser)return;
 const generation=authGeneration,version=connectionVersion;
 reconnectPending=false;ready=false;setBusy(true);
 try{
   status("最新の試合状態を取得中…");
   const loaded=await loadAllMatches();
   if(generation!==authGeneration)return;
   if(!connected||version!==connectionVersion){reconnectPending=true;return;}
   const previous=getMatch();
   Object.assign(matches,loaded);
   const current=getMatch(),changed=!equalRevision(previous,current);
   // Never dismiss a same-hand input just because another operator saved.
   // A different round cannot reuse the old draft safely.
   const keep=sameHand(previous,current)||!changed;
   if(!keep)document.querySelectorAll("dialog[open]").forEach(d=>d.close());
   if(previous&&!current)createSetupFields();
   ready=true;render();
   if(keep&&changed){
     if($("win-dialog").open){renderPlayerSelectButtons();renderYakuButtons();updateWinPreview();}
     if($("draw-dialog").open){current.players.forEach((p,i)=>{if(p.riichi)tenpai[i]=true});renderTenpaiButtons();}
     if($("correct-dialog").open){$("correct-total").textContent="別の担当者が更新しました。手動訂正を閉じて開き直してください。";$("correct-confirm").disabled=true;}
   }
   status(!keep?"局・試合が進行したため古い入力を閉じ、最新状態を取得しました":"最新の試合状態を取得しました","success");
 }catch(error){
   if(generation===authGeneration){ready=false;status("復元失敗："+error.message+" ／ 最新状態の再取得を押してください","error");}
 }finally{if(generation===authGeneration)setBusy(false);}
}
$("refresh-matches-btn").onclick=()=>{
 if(!auth.currentUser||!connected||busy){status("接続・処理完了を待ってください","error");return;}
 reconnectPending=true;void recoverLatest();
};
$("export-backup-btn").onclick=async()=>{let locked=false;try{requireReady();setBusy(true);locked=true;const backup=await exportMatchBackup();const u=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=u;a.download="HOM-"+backup.mode+"-"+backup.exportedAt.slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);status("試合データのバックアップを保存しました","success");}catch(e){status(e.message,"error")}finally{if(locked)setBusy(false)}};
$("recover-lock-btn").onclick=async()=>{let locked=false;try{requireReady();setBusy(true);locked=true;const done=await recoverOperationLock(currentTable);status(done?"操作ロックを解除しました。最新状態を取得します":"操作ロックは変更されていません");reconnectPending=true;}catch(e){status(e.message,"error")}finally{if(locked)setBusy(false)}};
$("force-stop-rehearsal-btn").hidden=!REHEARSAL;
$("force-stop-rehearsal-btn").onclick=async()=>{
 if(!REHEARSAL)return;
 if(!auth.currentUser||!connected||busy){status("接続・処理完了を待ってください","error");return;}
 const generation=authGeneration,table=currentTable;
 setBusy(true);
 try{
  const done=await forceStopRehearsalMatch(table);
  if(generation!==authGeneration)return;
  if(!done){status("強制中止を取り消しました");return;}
  matches[table]=null;
  if(currentTable===table){document.querySelectorAll("dialog[open]").forEach(d=>d.close());createSetupFields();render();}
  reconnectPending=true;
  status(table+"卓の模擬対局とLIVE表示をリセットしました","success");
 }catch(error){if(generation===authGeneration)status("強制中止失敗："+error.message,"error");}
 finally{if(generation===authGeneration)setBusy(false);}
};
$("reset-rehearsal-btn").hidden=!REHEARSAL;
$("reset-rehearsal-btn").onclick=async()=>{
 if(!REHEARSAL)return;
 if(!window.confirm("模擬対局の全カード・成績・設定・LIVE表示を消去します。本番データと選手登録は変更しません。よろしいですか？"))return;
 let locked=false;try{requireReady();setBusy(true);locked=true;await resetRehearsalData();location.reload();}catch(error){status(error.message,"error");if(locked)setBusy(false);}
};

$("archive-correction-btn").onclick=async()=>{
 const generation=authGeneration,table=currentTable;let locked=false;
 try{
  requireReady();if(getMatch())throw new Error("進行中または終了済みの試合を片付けてください");
  const competition=readCompetitionSetup(table);if(!competition.official)throw new Error("公式ステージを選択してください");
  setBusy(true);locked=true;
  const archive=await loadFinishedMatch(competition.matchId);
  if(generation!==authGeneration)return;
  if(!archive||archive.status!=="finished"||archive.table!==table)throw new Error("指定した卓・試合の確定結果がありません");
  if(!archive.undoHistory?.length)throw new Error("旧方式の記録です。終局前の訂正用データがありません");
  if(!window.confirm(competition.matchId+" の終局直前の局を再入力しますか？\n訂正が確定するまでは公開済みの成績とLIVE表示を維持します。"))return;
  if(!connected||generation!==authGeneration)throw new Error("再接続してから操作してください");
  const draft=await openArchivedCorrection(table,competition.matchId,archive.revision);
  if(generation!==authGeneration)return;
  matches[table]=draft;render();status("終局直前の状態を復元しました。最後の局を入力してください。","success");
 }catch(error){if(generation===authGeneration)status(error.message,"error");}
 finally{if(locked&&generation===authGeneration)setBusy(false);}
};

function obsCueContext(){
 const match=getMatch(),season=REHEARSAL?4:Number(match?.season??$("competition-season").value),stage=match?.stage||$("competition-stage").value;
 const pos=Number.isInteger(match?.matchNumber)?matchCardPosition(match):{section:Number($("competition-section").value),game:Number($("competition-game").value)};
 return {season,stage,table:currentTable,section:pos.section,game:pos.game,...(match?.matchId?{matchId:match.matchId}:{})};
}
function updateObsCueContext(){
 const node=$("obs-cue-context");if(!node)return;
 const scope=obsCueContext(),label={regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"}[scope.stage]||"未設定";
 node.textContent=(REHEARSAL?"模擬対局":"本番")+" ／ "+scope.season+"期 "+label+" ／ "+scope.table+"卓";
}
let cueSending=false;
async function requestObsCue(target,action){
 if(cueSending)return;
 const generation=authGeneration,statusNode=$("obs-cue-status");
 try{
  requireReady();
  const scope=obsCueContext();
  cueSending=true;$("obs-cue-replay").disabled=true;$("obs-cue-score").disabled=true;
  statusNode.textContent="演出指示を送信中…";
  await sendObsCue({...scope,target,action});
  if(generation===authGeneration)statusNode.textContent=OBS_CUE_TARGETS[target].label+"：送信済み（OBS画面での再生を確認してください）";
 }catch(error){if(generation===authGeneration)statusNode.textContent="送信できません："+error.message}
 finally{cueSending=false;$("obs-cue-replay").disabled=false;$("obs-cue-score").disabled=false;}
}
for(const [id,target] of Object.entries(OBS_CUE_TARGETS))$("obs-cue-target").append(new Option(target.label,id));
$("obs-cue-replay").onclick=()=>requestObsCue($("obs-cue-target").value,"replay");
$("obs-cue-score").onclick=()=>requestObsCue("bottom","score");
for(const id of ["competition-season","competition-stage","competition-section","competition-game"])for(const event of ["input","change"])$(id).addEventListener(event,updateObsCueContext);
updateObsCueContext();


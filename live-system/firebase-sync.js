import {canRebaseEdit} from "./concurrent-operations.js";
import {withOperationLock,recoverOperationLock} from "./operation-lock.js?v=5";
import {loadScheduledMatch,matchesScheduledRoster,checkCompetitionRecord} from "./schedule-sync.js?v=6";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE — Firebase Sync v1.4
import { db, auth } from "./firebase-config.js";
import {
  ref,
  get,
  update,
  onValue,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { createLiveData } from "./match-engine.js?v=5";
import { buildOfficialMatchSummary } from "./match-stats.js?v=2";
import { OFFICIAL_STAGES } from "./competition-config.js";

const OFFICIAL_RESULTS_PATH = statsPath("officialMatches");

function requireAuth() {
  if (!auth.currentUser) {
    throw new Error("ログインが必要です");
  }
}

function validateTable(table) {
  if (!["A", "B"].includes(table)) {
    throw new Error("卓の指定が不正です");
  }
}

function validateMatchId(matchId) {
  if (
    typeof matchId !== "string" ||
    !matchId.trim() ||
    /[.#$\[\]\/\x00-\x1F\x7F]/.test(matchId)
  ) {
    throw new Error("試合IDが不正です");
  }
}

function restoreMatch(data) {
  if (!data) return null;

  return {
    ...data,
    hands: data.hands || [],
    results: data.results || [],
    undoHistory: (data.undoHistory || []).map(snapshot => ({
      ...snapshot,
      hands: snapshot.hands || [],
      results: snapshot.results || []
    }))
  };
}

function resolveTeamColor(color) {
  return typeof color === "string" && /^#[0-9A-Fa-f]{6}$/.test(color)
    ? color
    : "#354761";
}

function createTeamLiveData(match) {
  const data = createLiveData(match);

  return {
    ...data,
    season:match.season??null,stage:match.stage??null,matchNumber:match.matchNumber??null,
    players: data.players.map(player => {
      const original = match.players.find(item => item.id === player.id);

      return {
        ...player,
        teamName: original?.teamName || "",
        teamColor: resolveTeamColor(original?.teamColor),
        teamLogo: original?.teamLogo || ""
      };
    })
  };
}

function sameRevision(a,b){
  if(!a||!b)return a===b;
  return a.matchId===b.matchId&&a.startedAt===b.startedAt&&(a.revision||a.updatedAt||null)===(b.revision||b.updatedAt||null);
}
// Archive only the final pre-hand checkpoint; enough to replay the last hand
// without retaining every historical undo snapshot.
function archiveRecord(match,table,revision){
 const {undoHistory,correctionMode,correctionArchiveRevision,correctionOriginalFinishedAt,...archive}=match;
 const last=undoHistory?.at(-1);
 const checkpoint=last?.status==="playing"&&last.matchId===match.matchId&&Object.values(last.hands||{}).length===Object.values(match.hands||{}).length-1?last:null;
 let clean=null;
 if(checkpoint){const {correctionMode,correctionArchiveRevision,correctionOriginalFinishedAt,...state}=checkpoint;clean=state;}
 return {...archive,revision,table,...(clean?{undoHistory:[clean]}:{}),...(correctionMode?{correctedAt:serverTimestamp()}:{}),savedAt:serverTimestamp()};
}

export async function saveMatch(table, match, expectedMatch=undefined){return withOperationLock(()=>saveMatchLocked(table, match, expectedMatch),expectedMatch?table:"match");}
// Re-read within the per-table lock, preserving unrelated concurrent edits.
export async function saveMatchOperation(table,expected,operation,target=null){
 return withOperationLock(async()=>{
  const latest=await loadMatch(table);
  if(!latest||(!sameRevision(latest,expected)&&!canRebaseEdit(expected,latest,target))){
   throw Error("別の運営画面で入力が更新されました。最新状態を確認してから再度入力してください");
  }
  const next=operation(JSON.parse(JSON.stringify(latest)));
  await saveMatchLocked(table,next,latest);
  return next;
 },table);
}
async function saveMatchLocked(table, match, expectedMatch=undefined) {
  requireAuth();
  validateTable(table);
  validateMatchId(match.matchId);
  if (Boolean(match.rehearsal)!==REHEARSAL) throw new Error("本番と模擬対局の保存先が一致しません");

  let latest=expectedMatch;
  if(expectedMatch!==undefined){latest=await loadMatch(table);if(!sameRevision(latest,expectedMatch))throw new Error("別の運営画面で試合が更新されました。最新状態を再取得してください");}
  if(expectedMatch===null){
    const all=await loadAllMatches();
    if(all[table]||Object.values(all).some(m=>m?.matchId===match.matchId)||await loadFinishedMatch(match.matchId))throw Error("試合ID重複または卓が設定済みです");
    if(match.official){await checkCompetitionRecord(match);const card=await loadScheduledMatch(match.matchId);if(!card||!matchesScheduledRoster(card,table,match.players))throw Error("対戦カードが更新されています。最新カードを読み込んでください");}
  }
  if(expectedMatch?.correctionMode===true){
    match.correctionMode=true;
    match.correctionArchiveRevision=expectedMatch.correctionArchiveRevision;
    match.correctionOriginalFinishedAt=expectedMatch.correctionOriginalFinishedAt;
  }
  const revision=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const updates = {};
  const correcting=match.correctionMode===true;
  if(correcting){
    const original=await loadFinishedMatch(match.matchId);
    if(!original||original.status!=="finished"||original.table!==table||original.revision!==match.correctionArchiveRevision)throw new Error("訂正対象の確定結果が変更されました。訂正を中止して再取得してください");
    if(match.status==="finished"){
      match.finishedAt=match.correctionOriginalFinishedAt;
      match.correctionArchiveRevision=revision;
    }
  }


  // Keep one authoritative server timestamp per completed hand, even when
  // the next hand is edited before the broadcast animation finishes.
  const hand=match.hands?.at(-1),oldHand=latest?.hands?.at(-1);
  const key=hand?`${hand.handNumber}:${hand.recordedAt}`:null;
  const oldKey=oldHand?`${oldHand.handNumber}:${oldHand.recordedAt}`:null;
  const obsPresentation=key&&key===oldKey&&latest?.obsPresentation?.key===key?latest.obsPresentation:
    key&&key!==oldKey&&Number(hand.handNumber)>Number(oldHand?.handNumber||0)?{key,at:serverTimestamp()}:null;

  updates[activePath(table)] = {
    ...match,
    obsPresentation,
    revision,
    table,
    updatedAt: serverTimestamp()
  };

  if(!correcting)updates[livePath(table)] = {
    ...createTeamLiveData(match),
    obsPresentation,
    startedAt:match.startedAt??null,
    matchId: match.matchId,
    table,
    updatedAt: serverTimestamp()
  };

  if (match.status === "finished") {
    updates[archivePath(match.matchId)] = archiveRecord(match,table,revision);
  } else if(!correcting) {
    updates[archivePath(match.matchId)] = null;
  }

  // すべてのシーズン・公式ステージを共通の保存先に集約する。
  // 同じ試合IDを上書きし、終局取り消し時には公開成績も取り下げる。
  // テスト対局は公開しない。
  if (match.official === true && (!correcting||match.status==="finished")) {
    const summary = buildOfficialMatchSummary(match, table);
    updates[`${OFFICIAL_RESULTS_PATH}/${match.matchId}`] = summary
      ? { ...summary, savedAt: serverTimestamp() }
      : null;
  }

  await update(ref(db), updates);
  match.revision=revision;
}

export async function loadMatch(table) {
  requireAuth();
  validateTable(table);

  const snapshot = await get(ref(db, activePath(table)));
  return snapshot.exists() ? restoreMatch(snapshot.val()) : null;
}

export async function loadAllMatches() {
  requireAuth();

  const [A, B] = await Promise.all([
    loadMatch("A"),
    loadMatch("B")
  ]);

  return { A, B };
}

export function subscribeMatch(table, callback, onError) {
  requireAuth();
  validateTable(table);

  return onValue(
    ref(db, activePath(table)),
    snapshot => callback(
      snapshot.exists() ? restoreMatch(snapshot.val()) : null
    ),
    onError
  );
}

export function subscribeLive(table, callback, onError) {
  validateTable(table);

  return onValue(
    ref(db, livePath(table)),
    snapshot => callback(snapshot.exists() ? snapshot.val() : null),
    onError
  );
}

export function subscribeServerClock(callback) {
  return onValue(ref(db, ".info/serverTimeOffset"), snapshot => {
    const offset=Number(snapshot.val());if(Number.isFinite(offset))callback(offset);
  },()=>{});
}

export function subscribeConnection(callback) {
  return onValue(
    ref(db, ".info/connected"),
    snapshot => callback(snapshot.val() === true)
  );
}

export async function loadFinishedMatch(matchId) {
  requireAuth();
  validateMatchId(matchId);

  const snapshot = await get(ref(db, archivePath(matchId)));
  return snapshot.exists() ? restoreMatch(snapshot.val()) : null;
}

export async function clearActiveMatch(table, expectedMatch=undefined){return withOperationLock(()=>clearActiveMatchLocked(table, expectedMatch),table);}
async function clearActiveMatchLocked(table, expectedMatch=undefined) {
  requireAuth();
  validateTable(table);

  const match = await loadMatch(table);

  if(expectedMatch!==undefined&&!sameRevision(match,expectedMatch))throw new Error("最新状態を再取得してください");
  if (match && match.status !== "finished") {
    throw new Error("進行中の試合は削除できません");
  }

  await update(ref(db), {
    [activePath(table)]: null
  });
}

export async function cancelActiveMatch(table, expectedMatch){return withOperationLock(()=>cancelActiveMatchLocked(table, expectedMatch),table);}
async function cancelActiveMatchLocked(table, expectedMatch) {
  requireAuth();
  validateTable(table);

  const latest = await loadMatch(table);

  if (
    !latest ||
    latest.status !== "playing" ||
    !expectedMatch ||
    latest.matchId !== expectedMatch.matchId ||
    !sameRevision(latest,expectedMatch)
  ) {
    throw new Error("試合の状態が変更されています。画面を再読み込みしてください");
  }

  await update(ref(db), {
    [activePath(table)]: null,
    ...(!latest.correctionMode?{[livePath(table)]:null}:{})
  });
}



// Emergency stop is rehearsal-only. Preserve all archived matches, results,
// schedule and registration data, even when the active match is already finished.
export async function forceStopRehearsalMatch(table){
 requireAuth();validateTable(table);
 if(!REHEARSAL)throw new Error("強制中止は模擬対局専用です");
 const uid=auth.currentUser.uid;
 const expected=await loadMatch(table);
 const description=expected?String(expected.matchId||"試合IDなし"):"進行中の試合なし（LIVE表示のみリセット）";
 if(!globalThis.confirm(table+"卓の模擬対局を強制中止しますか？\n対象："+description+"\n進行中の入力内容とLIVE表示だけを消去します。確定済み成績・対戦カード・本番データは変更しません。"))return false;
 // Only recover an abandoned lock with the existing two-minute age and
 // all-operators-stopped confirmation. Never override a fresh lock.
 await recoverOperationLock(table);
 if(auth.currentUser?.uid!==uid)throw new Error("ログイン状態が変更されました");
 return withOperationLock(async()=>{
  requireAuth();
  if(auth.currentUser?.uid!==uid)throw new Error("ログイン状態が変更されました");
  const latest=await loadMatch(table);
  if(!sameRevision(latest,expected))throw new Error("試合が更新されました。最新状態を再取得してから強制中止してください");
  // Explicit rehearsal-only paths, not a broad reset.
  await update(ref(db),{["activeMatches/rehearsal/"+table]:null,["statistics/rehearsal/live/"+table]:null});
  return true;
 },table);
}

// 公式成績の監視（公開ページ用）
export function subscribeOfficialResults(callback, onError) {
  return onValue(
    ref(db, OFFICIAL_RESULTS_PATH),
    snapshot => {
      callback(Object.values(snapshot.val() || {}).filter(record =>
        record?.official === true &&
        OFFICIAL_STAGES.includes(record.stage)
      ));
    },
    onError
  );
}

// Deliberate reset of rehearsal only. No official branch is included.
export async function resetRehearsalData(){return withOperationLock(()=>resetRehearsalDataLocked());}
async function resetRehearsalDataLocked(){
  requireAuth();
  if(!REHEARSAL)throw new Error("本番では模擬初期化を実行できません");
  const matches=await loadAllMatches();
  if(Object.values(matches).some(m=>m?.status==="playing"))throw new Error("A・B卓の進行中の模擬対局を終了または中止してから初期化してください");
  await update(ref(db),{"activeMatches/rehearsal":null,"matches/rehearsal":null,"statistics/rehearsal":null});
}

// Reopen the archived final hand in a separate correction mode. Do not touch
// the official result, archive or public live display until corrected finish.
export async function openArchivedCorrection(table,matchId,expectedRevision){return withOperationLock(()=>openArchivedCorrectionLocked(table,matchId,expectedRevision));}
async function openArchivedCorrectionLocked(table,matchId,expectedRevision){
 requireAuth();validateTable(table);validateMatchId(matchId);
 const [all,archive]=await Promise.all([loadAllMatches(),loadFinishedMatch(matchId)]);
 if(all[table]||Object.values(all).some(m=>m?.matchId===matchId))throw new Error("該当卓または試合が使用中です。先に終了済み試合を片付けてください");
 if(!archive||archive.status!=="finished"||archive.official!==true||archive.table!==table||Boolean(archive.rehearsal)!==REHEARSAL)throw new Error("この卓の確定済み公式試合が見つかりません");
 if(!archive.revision||archive.revision!==expectedRevision)throw new Error("確定結果が変更されました。もう一度取得してください");
 const last=archive.undoHistory.at(-1);
 if(!last||last.matchId!==matchId||last.status!=="playing"||last.hands.length!==archive.hands.length-1)throw new Error("終局前の訂正用データがありません。新方式で確定した試合のみ再入力できます");
 const revision=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 const draft={...last,undoHistory:[],correctionMode:true,correctionArchiveRevision:archive.revision,correctionOriginalFinishedAt:archive.finishedAt,revision,table};
 await update(ref(db),{[activePath(table)]:{...draft,updatedAt:serverTimestamp()}});
 return draft;
}

// Read only the selected environment; official backup excludes rehearsal branches.
export async function exportMatchBackup(){
 requireAuth();
 return withOperationLock(async()=>{
  const paths={A:activePath("A"),B:activePath("B"),archives:REHEARSAL?"matches/rehearsal":"matches",schedule:statsPath("schedule"),results:statsPath("officialMatches"),settings:statsPath("competitionSettings")};
  const entries=await Promise.all(Object.entries(paths).map(async([k,p])=>[k,(await get(ref(db,p))).val()]));
  const data=Object.fromEntries(entries);
  if(!REHEARSAL&&data.archives)delete data.archives.rehearsal;
  return {version:1,mode:REHEARSAL?"rehearsal":"official",exportedAt:new Date().toISOString(),...data};
 });
}


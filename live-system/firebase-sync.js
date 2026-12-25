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
import { createLiveData } from "./match-engine.js";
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
export async function saveMatch(table, match, expectedMatch=undefined) {
  requireAuth();
  validateTable(table);
  validateMatchId(match.matchId);
  if (Boolean(match.rehearsal)!==REHEARSAL) throw new Error("本番と模擬対局の保存先が一致しません");

  if(expectedMatch!==undefined){const latest=await loadMatch(table);if(!sameRevision(latest,expectedMatch))throw new Error("別の運営画面で試合が更新されました。最新状態を再取得してください");}
  const revision=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const updates = {};

  updates[activePath(table)] = {
    ...match,
    revision,
    table,
    updatedAt: serverTimestamp()
  };

  updates[livePath(table)] = {
    ...createTeamLiveData(match),
    matchId: match.matchId,
    table,
    updatedAt: serverTimestamp()
  };

  if (match.status === "finished") {
    const { undoHistory, ...archive } = match;

    updates[archivePath(match.matchId)] = {
      ...archive,
      table,
      savedAt: serverTimestamp()
    };
  } else {
    updates[archivePath(match.matchId)] = null;
  }

  // すべてのシーズン・公式ステージを共通の保存先に集約する。
  // 同じ試合IDを上書きし、終局取り消し時には公開成績も取り下げる。
  // テスト対局は公開しない。
  if (match.official === true) {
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

export async function clearActiveMatch(table, expectedMatch=undefined) {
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

export async function cancelActiveMatch(table, expectedMatch) {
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
    [livePath(table)]: null
  });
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
export async function resetRehearsalData(){
  requireAuth();
  if(!REHEARSAL)throw new Error("本番では模擬初期化を実行できません");
  const matches=await loadAllMatches();
  if(Object.values(matches).some(m=>m?.status==="playing"))throw new Error("A・B卓の進行中の模擬対局を終了または中止してから初期化してください");
  await update(ref(db),{"activeMatches/rehearsal":null,"matches/rehearsal":null,"statistics/rehearsal":null});
}

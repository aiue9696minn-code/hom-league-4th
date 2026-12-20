// HOM.LEAGUE — Firebase Sync
import { db, auth } from "./firebase-config.js";
import {
  ref,
  get,
  update,
  onValue,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { createLiveData } from "./match-engine.js";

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

function addS3FinalResult(updates, match) {
  const number = match.matchNumber;

  if (
    match.season !== 3 ||
    match.stage !== "final" ||
    match.official !== true ||
    !Number.isInteger(number) ||
    number < 1 ||
    number > 16 ||
    match.matchId !== `S3-FINAL-${String(number).padStart(2, "0")}`
  ) {
    return;
  }

  const path = `publicResults/s3Final/${match.matchId}`;

  // 終局を取り消したら、公開結果も取り下げる。
  if (match.status !== "finished") {
    updates[path] = null;
    return;
  }

  const hands = Object.values(match.hands || {});
  const results = match.results.map(result => {
    const player = match.players.find(p => p.id === result.id);
    const teamName = player?.teamName?.trim();

    if (!teamName) {
      throw new Error("FINALの選手にチーム名が設定されていません");
    }

    const stats = {
      hands: 0,
      riichi: 0,
      open: 0,
      wins: 0,
      dealIns: 0,
      riichiWins: 0,
      openWins: 0,
      damaWins: 0
    };

    for (const hand of hands) {
      const seats = hand?.players;
      if (!seats) continue;

      const key = Object.keys(seats).find(k => seats[k]?.id === result.id);
      if (key === undefined) continue;

      const index = Number(key);
      const seat = seats[key];
      const outcome = hand.result;

      stats.hands++;
      if (seat.riichi) stats.riichi++;
      if (seat.open) stats.open++;

      if (outcome?.type !== "win") continue;

      if (outcome.winner === index) {
        stats.wins++;
        if (outcome.category === "riichi") stats.riichiWins++;
        if (outcome.category === "open") stats.openWins++;
        if (outcome.category === "dama") stats.damaWins++;
      }

      if (outcome.method === "ron" && outcome.loser === index) {
        stats.dealIns++;
      }
    }

    return {
      playerId: result.id,
      name: result.name,
      teamName,
      score: result.score,
      rank: result.rank,
      leaguePoint: result.leaguePoint,
      stats
    };
  });

  updates[path] = { matchNumber: number, results };
}

export async function saveMatch(table, match) {
  requireAuth();
  validateTable(table);
  validateMatchId(match.matchId);

  const updates = {};

  updates[`activeMatches/${table}`] = {
    ...match,
    table,
    updatedAt: serverTimestamp()
  };

  updates[`live/${table}`] = {
    ...createTeamLiveData(match),
    matchId: match.matchId,
    table,
    updatedAt: serverTimestamp()
  };

  if (match.status === "finished") {
    const { undoHistory, ...archive } = match;

    updates[`matches/${match.matchId}`] = {
      ...archive,
      table,
      savedAt: serverTimestamp()
    };
  } else {
    updates[`matches/${match.matchId}`] = null;
  }

  addS3FinalResult(updates, match);
  await update(ref(db), updates);
}

export async function loadMatch(table) {
  requireAuth();
  validateTable(table);

  const snapshot = await get(ref(db, `activeMatches/${table}`));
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
    ref(db, `activeMatches/${table}`),
    snapshot => callback(
      snapshot.exists() ? restoreMatch(snapshot.val()) : null
    ),
    onError
  );
}

export function subscribeLive(table, callback, onError) {
  validateTable(table);

  return onValue(
    ref(db, `live/${table}`),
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

  const snapshot = await get(ref(db, `matches/${matchId}`));
  return snapshot.exists() ? restoreMatch(snapshot.val()) : null;
}

export async function clearActiveMatch(table) {
  requireAuth();
  validateTable(table);

  const match = await loadMatch(table);

  if (match && match.status !== "finished") {
    throw new Error("進行中の試合は削除できません");
  }

  await update(ref(db), {
    [`activeMatches/${table}`]: null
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
    latest.startedAt !== expectedMatch.startedAt
  ) {
    throw new Error("試合の状態が変更されています。画面を再読み込みしてください");
  }

  await update(ref(db), {
    [`activeMatches/${table}`]: null,
    [`live/${table}`]: null
  });
}

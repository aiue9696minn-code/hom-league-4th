// HOM.LEAGUE 4th Season
// Firebase Sync v1.3

import { db, auth } from "./firebase-config.js";

import {
  ref,
  get,
  update,
  onValue,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import {
  createLiveData
} from "./match-engine.js";

// ====================
// 共通処理
// ====================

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

// ====================
// 試合データの復元
// ====================

function restoreMatch(data) {
  if (!data) return null;

  return {
    ...data,
    hands: data.hands || [],
    results: data.results || [],

    undoHistory: (data.undoHistory || []).map(
      snapshot => ({
        ...snapshot,
        hands: snapshot.hands || [],
        results: snapshot.results || []
      })
    )
  };
}

// ====================
// LIVE用チーム情報
// ====================

function resolveTeamColor(color) {
  if (
    typeof color === "string" &&
    /^#[0-9A-Fa-f]{6}$/.test(color)
  ) {
    return color;
  }

  return "#354761";
}

function createTeamLiveData(match) {
  const data = createLiveData(match);

  return {
    ...data,

    players: data.players.map(player => {
      const original = match.players.find(
        item => item.id === player.id
      );

      return {
        ...player,

        teamName:
          original?.teamName || "",

        teamColor:
          resolveTeamColor(
            original?.teamColor
          ),

        teamLogo:
          original?.teamLogo || ""
      };
    })
  };
}

// ====================
// 試合データの保存
// ====================

export async function saveMatch(table, match) {
  requireAuth();
  validateTable(table);
  validateMatchId(match.matchId);

  const liveData = {
    ...createTeamLiveData(match),

    matchId: match.matchId,

    table,

    updatedAt: serverTimestamp()
  };

  const updates = {};

  // 運営用データ

  updates[`activeMatches/${table}`] = {
    ...match,

    table,

    updatedAt: serverTimestamp()
  };

  // 速報・OBS用データ

  updates[`live/${table}`] = liveData;

  // 終局した場合の試合記録

  if (match.status === "finished") {
    const {
      undoHistory,
      ...archive
    } = match;

    updates[`matches/${match.matchId}`] = {
      ...archive,

      table,

      savedAt: serverTimestamp()
    };

  } else {
    updates[`matches/${match.matchId}`] = null;
  }

  await update(ref(db), updates);
}

// ====================
// 試合データの取得
// ====================

export async function loadMatch(table) {
  requireAuth();
  validateTable(table);

  const snapshot = await get(
    ref(db, `activeMatches/${table}`)
  );

  return snapshot.exists()
    ? restoreMatch(snapshot.val())
    : null;
}

export async function loadAllMatches() {
  requireAuth();

  const [A, B] = await Promise.all([
    loadMatch("A"),
    loadMatch("B")
  ]);

  return { A, B };
}

// ====================
// 試合データの監視
// ====================

export function subscribeMatch(
  table,
  callback,
  onError
) {
  requireAuth();
  validateTable(table);

  return onValue(
    ref(db, `activeMatches/${table}`),

    snapshot => {
      callback(
        snapshot.exists()
          ? restoreMatch(snapshot.val())
          : null
      );
    },

    onError
  );
}

// ====================
// 速報データの監視
// ====================

export function subscribeLive(
  table,
  callback,
  onError
) {
  validateTable(table);

  return onValue(
    ref(db, `live/${table}`),

    snapshot => {
      callback(
        snapshot.exists()
          ? snapshot.val()
          : null
      );
    },

    onError
  );
}

// ====================
// 通信状態の監視
// ====================

export function subscribeConnection(callback) {
  return onValue(
    ref(db, ".info/connected"),

    snapshot => {
      callback(snapshot.val() === true);
    }
  );
}

// ====================
// 終了済み試合の取得
// ====================

export async function loadFinishedMatch(matchId) {
  requireAuth();
  validateMatchId(matchId);

  const snapshot = await get(
    ref(db, `matches/${matchId}`)
  );

  return snapshot.exists()
    ? restoreMatch(snapshot.val())
    : null;
}

// ====================
// 次の試合への切り替え
// ====================

export async function clearActiveMatch(table) {
  requireAuth();
  validateTable(table);

  const match = await loadMatch(table);

  if (match && match.status !== "finished") {
    throw new Error(
      "進行中の試合は削除できません"
    );
  }

  await update(ref(db), {
    [`activeMatches/${table}`]: null
  });
}
// ====================
// 試合中止
// ====================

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
    throw new Error(
      "試合の状態が変更されています。画面を再読み込みしてください"
    );
  }

  await update(ref(db), {
    [`activeMatches/${table}`]: null,
    [`live/${table}`]: null
  });

}

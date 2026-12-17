// HOM.LEAGUE 4th Season
// Master Delete v1.1

import { db, auth } from "./firebase-config.js";

import {
  ref,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

// ========================================
// 削除済み判定
// ========================================

export function isDeletedPlayer(player) {
  return player?.deleted === true;
}

export function isDeletedTeam(team) {
  return team?.deleted === true;
}

// ========================================
// 共通削除・復元処理
// ========================================

async function setDeleted(
  collection,
  id,
  deleted
) {
  if (!auth.currentUser) {
    throw new Error(
      "ログインが必要です"
    );
  }

  if (
    !["teams", "players"].includes(collection)
  ) {
    throw new Error(
      "削除対象が不正です"
    );
  }

  const isTeam = collection === "teams";

  const validId = isTeam
    ? /^T\d{3,}$/.test(id)
    : /^P\d{3,}$/.test(id);

  if (!validId) {
    throw new Error(
      isTeam
        ? "チームIDが不正です"
        : "選手IDが不正です"
    );
  }

  const result = await runTransaction(
    ref(db, `${collection}/${id}`),

    current => {
      if (!current) return;

      return {
        ...current,

        // 削除済み状態

        deleted: Boolean(deleted),

        // 削除時も復元直後も無効状態

        active: false,

        deletedAt: deleted
          ? serverTimestamp()
          : null,

        updatedAt: serverTimestamp()
      };
    },

    {
      applyLocally: false
    }
  );

  if (!result.committed) {
    throw new Error(
      isTeam
        ? "チームが存在しません"
        : "選手が存在しません"
    );
  }

  return id;
}

// ========================================
// 選手削除・復元
// ========================================

export async function setPlayerDeleted(
  playerId,
  deleted
) {
  return setDeleted(
    "players",
    playerId,
    deleted
  );
}

export async function deletePlayer(playerId) {
  return setPlayerDeleted(
    playerId,
    true
  );
}

export async function restorePlayer(playerId) {
  return setPlayerDeleted(
    playerId,
    false
  );
}

// ========================================
// チーム削除・復元
// ========================================

export async function setTeamDeleted(
  teamId,
  deleted
) {
  return setDeleted(
    "teams",
    teamId,
    deleted
  );
}

export async function deleteTeam(teamId) {
  return setTeamDeleted(
    teamId,
    true
  );
}

export async function restoreTeam(teamId) {
  return setTeamDeleted(
    teamId,
    false
  );
}

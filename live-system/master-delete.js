// HOM.LEAGUE 4th Season
// Master Delete v1.0

import { db, auth } from "./firebase-config.js";

import {
  ref,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

// 削除済み判定

export function isDeletedPlayer(player) {
  return player?.deleted === true;
}

// 選手の削除・復元

export async function setPlayerDeleted(
  playerId,
  deleted
) {
  if (!auth.currentUser) {
    throw new Error(
      "ログインが必要です"
    );
  }

  if (!/^P\d{3,}$/.test(playerId)) {
    throw new Error(
      "選手IDが不正です"
    );
  }

  const result = await runTransaction(
    ref(db, `players/${playerId}`),

    current => {
      if (!current) return;

      return {
        ...current,

        // 削除状態
        deleted: Boolean(deleted),

        // 削除済み選手は無効扱い
        // 復元直後も無効状態にする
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
      "選手が存在しません"
    );
  }

  return playerId;
}

// 選手削除

export async function deletePlayer(playerId) {
  return setPlayerDeleted(
    playerId,
    true
  );
}

// 選手復元

export async function restorePlayer(playerId) {
  return setPlayerDeleted(
    playerId,
    false
  );
}

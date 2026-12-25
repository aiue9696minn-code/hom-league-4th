// HOM.LEAGUE 4th Season
// Master Sync v1.0

import { db, auth } from "./firebase-config.js";

import {
  ref,
  get,
  update,
  onValue,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import {
  createInitialTeams,
  createInitialPlayers
} from "./master-data.js";

// ========================================
// 共通処理
// ========================================

function requireAuth() {
  if (!auth.currentUser) {
    throw new Error("ログインが必要です");
  }
}

function validateTeamId(id) {
  if (!/^T\d{3,}$/.test(id)) {
    throw new Error("チームIDが不正です");
  }
}

function validatePlayerId(id) {
  if (!/^P\d{3,}$/.test(id)) {
    throw new Error("選手IDが不正です");
  }
}

function validateName(name) {
  if (typeof name !== "string" || !name.trim()) {
    throw new Error("名前を入力してください");
  }

  return name.trim();
}

function validateColor(color) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
    throw new Error("カラーコードが不正です");
  }

  return color.toUpperCase();
}

function toArray(data) {
  return Object.values(data || {});
}

// ========================================
// 初期登録
// ========================================

export async function initializeMasterData() {
  requireAuth();

  const teamResult = await runTransaction(
    ref(db, "teams"),
    current => {
      if (current !== null) {
        return;
      }

      return createInitialTeams();
    },
    { applyLocally: false }
  );

  const playerResult = await runTransaction(
    ref(db, "players"),
    current => {
      if (current !== null) {
        return;
      }

      return createInitialPlayers();
    },
    { applyLocally: false }
  );

  return {
    teamsCreated: teamResult.committed,
    playersCreated: playerResult.committed
  };
}

// ========================================
// チーム取得
// ========================================

export async function loadTeams() {
  requireAuth();

  const snapshot = await get(ref(db, "teams"));

  return toArray(snapshot.val()).sort(
    (a, b) =>
      (a.order ?? 9999) - (b.order ?? 9999) ||
      a.id.localeCompare(b.id)
  );
}

export async function loadTeam(teamId) {
  requireAuth();
  validateTeamId(teamId);

  const snapshot = await get(
    ref(db, `teams/${teamId}`)
  );

  return snapshot.exists()
    ? snapshot.val()
    : null;
}

// ========================================
// 選手取得
// ========================================

export async function loadPlayers() {
  requireAuth();

  const snapshot = await get(
    ref(db, "players")
  );

  return toArray(snapshot.val()).sort(
    (a, b) => a.id.localeCompare(b.id)
  );
}

export async function loadPlayer(playerId) {
  requireAuth();
  validatePlayerId(playerId);

  const snapshot = await get(
    ref(db, `players/${playerId}`)
  );

  return snapshot.exists()
    ? snapshot.val()
    : null;
}

// ========================================
// マスター一括取得
// ========================================

export async function loadMasterData() {
  requireAuth();

  const [teams, players] = await Promise.all([
    loadTeams(),
    loadPlayers()
  ]);

  return { teams, players };
}

// ========================================
// 有効チーム・選手取得
// ========================================

export async function loadActiveTeams() {
  const teams = await loadTeams();

  return teams.filter(
    team => team.active !== false
  );
}

export async function loadActivePlayers() {
  const { teams, players } =
    await loadMasterData();

  const activeTeamIds = new Set(
    teams
      .filter(team => team.active !== false)
      .map(team => team.id)
  );

  return players.filter(
    player =>
      player.active !== false &&
      activeTeamIds.has(player.teamId)
  );
}

export async function loadTeamPlayers(
  teamId,
  activeOnly = true
) {
  validateTeamId(teamId);

  const players = await loadPlayers();

  return players.filter(
    player =>
      player.teamId === teamId &&
      (!activeOnly || player.active !== false)
  );
}

// ========================================
// チーム保存
// ========================================

export async function saveTeam(team) {
  requireAuth();
  validateTeamId(team.id);

  const name = validateName(team.name);
  const color = validateColor(team.color);
  const order = Number(team.order);

  if (!Number.isInteger(order) || order < 1) {
    throw new Error("表示順が不正です");
  }

  const data = {
    id: team.id,
    name,
    color,
    logo: String(team.logo || "").trim(),
    ...(Object.prototype.hasOwnProperty.call(team,"reading")?{reading:String(team.reading||"").trim().slice(0,100)}:{}),
    active: team.active !== false,
    order,
    updatedAt: serverTimestamp()
  };

  await update(
    ref(db, `teams/${team.id}`),
    data
  );

  return team.id;
}

// ========================================
// 選手保存
// ========================================

export async function savePlayer(player) {
  requireAuth();

  validatePlayerId(player.id);
  validateTeamId(player.teamId);

  const name = validateName(player.name);
  const team = await loadTeam(player.teamId);

  if (!team) {
    throw new Error("所属チームが存在しません");
  }

  if (
    player.active !== false &&
    team.active === false
  ) {
    throw new Error(
      "無効なチームには有効選手を登録できません"
    );
  }

  // Only an explicitly supplied image field may change the public image.
  const hasPortrait=Object.prototype.hasOwnProperty.call(player,"portraitUrl");
  let portraitUrl="";
  if(hasPortrait&&String(player.portraitUrl||"").trim()){
    try{
      const u=new URL(String(player.portraitUrl).trim());
      if(u.protocol!=="https:"||u.username||u.password||u.href.length>2048)throw Error();
      portraitUrl=u.href;
    }catch{throw new Error("画像は公開可能なHTTPSの画像URLを入力してください");}
  }
  const data = {
    id: player.id,
    name,
    teamId: player.teamId,
    active: player.active !== false,
    updatedAt: serverTimestamp()
  };

  if(hasPortrait){
    // Publish only the selected player's image, not the private master data.
    const updates=Object.fromEntries(Object.entries({...data,portraitUrl}).map(([k,v])=>[`players/${player.id}/${k}`,v]));
    updates[`statistics/playerPortraits/${player.id}`]=portraitUrl?{id:player.id,url:portraitUrl}:null;
    await update(ref(db),updates);
  }else{
    await update(ref(db,`players/${player.id}`),data);
  }

  return player.id;
}

// ========================================
// 新規ID生成
// ========================================

function createNextId(items, prefix) {
  const numbers = items
    .map(item => item.id)
    .filter(id => id.startsWith(prefix))
    .map(id => Number(id.slice(1)))
    .filter(Number.isSafeInteger);

  const next = Math.max(0, ...numbers) + 1;

  return prefix +
    String(next).padStart(3, "0");
}

export async function generateTeamId() {
  const teams = await loadTeams();

  return createNextId(teams, "T");
}

export async function generatePlayerId() {
  const players = await loadPlayers();

  return createNextId(players, "P");
}

// ========================================
// チーム有効・無効切り替え
// ========================================

export async function setTeamActive(
  teamId,
  active
) {
  requireAuth();
  validateTeamId(teamId);

  const team = await loadTeam(teamId);

  if (!team) {
    throw new Error("チームが存在しません");
  }

  await update(
    ref(db, `teams/${teamId}`),
    {
      active: Boolean(active),
      updatedAt: serverTimestamp()
    }
  );
}

// ========================================
// 選手有効・無効切り替え
// ========================================

export async function setPlayerActive(
  playerId,
  active
) {
  requireAuth();
  validatePlayerId(playerId);

  const player = await loadPlayer(playerId);

  if (!player) {
    throw new Error("選手が存在しません");
  }

  if (active) {
    const team = await loadTeam(player.teamId);

    if (!team || team.active === false) {
      throw new Error(
        "所属チームが無効になっています"
      );
    }
  }

  await update(
    ref(db, `players/${playerId}`),
    {
      active: Boolean(active),
      updatedAt: serverTimestamp()
    }
  );
}

// ========================================
// チーム情報リアルタイム監視
// ========================================

export function subscribeTeams(
  callback,
  onError
) {
  requireAuth();

  return onValue(
    ref(db, "teams"),

    snapshot => {
      const teams = toArray(
        snapshot.val()
      ).sort(
        (a, b) =>
          (a.order ?? 9999) -
          (b.order ?? 9999) ||
          a.id.localeCompare(b.id)
      );

      callback(teams);
    },

    onError
  );
}

// ========================================
// 選手情報リアルタイム監視
// ========================================

export function subscribePlayers(
  callback,
  onError
) {
  requireAuth();

  return onValue(
    ref(db, "players"),

    snapshot => {
      const players = toArray(
        snapshot.val()
      ).sort(
        (a, b) => a.id.localeCompare(b.id)
      );

      callback(players);
    },

    onError
  );
}

import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE - Published match schedule v1.0
// Match cards are independent from official finished results.

import { db, auth } from "./firebase-config.js";
import {
  ref, get, update, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { OFFICIAL_STAGES } from "./competition-config.js";
import {sortPublicPlayers} from "./match-card-format.js?v=1";

export const SCHEDULE_PATH = statsPath("schedule");

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) &&
    d.toISOString().slice(0, 10) === value;
}

function validId(id) {
  return typeof id === "string" &&
    /^S\d{1,2}-(?:REGULAR|SEMIFINAL|FINAL)-\d{2,3}$/.test(id);
}

function requireAuth() {
  if (!auth.currentUser) throw new Error("ログインが必要です");
}

export function buildScheduledMatch(competition, table, date, time, players) {
  const { season, stage, matchNumber, matchId, official } = competition || {};

  if (official !== true ||
      !Number.isInteger(season) || season < 1 || season > 99 ||
      !OFFICIAL_STAGES.includes(stage) ||
      !Number.isInteger(matchNumber) || matchNumber < 1 || matchNumber > 999 ||
      matchId !== `S${season}-${stage.toUpperCase()}-${String(matchNumber).padStart(2, "0")}` ||
      !["A", "B"].includes(table)) {
    throw new Error("公式戦の試合設定を選択してください");
  }

  if (!validDate(date)) throw new Error("開催日を入力してください");
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("開始予定時刻が不正です");
  }

  if (!Array.isArray(players) || players.length !== 4 ||
      new Set(players.map(p => p?.id)).size !== 4 ||
      players.some(p => !p?.id || !p.name || !p.teamId || !p.teamName)) {
    throw new Error("4人分の選手情報を確認してください");
  }

  if (season === 3 && stage === "final" &&
      new Set(players.map(p => p.teamId)).size !== 4) {
    throw new Error("3期FINALは4チームから1人ずつ選択してください");
  }

  return {
    version: 1,
    matchId, season, stage, matchNumber, table,
    official: true,
    date,
    time: time || "",
    timezone: "Asia/Tokyo",
    players: sortPublicPlayers(players,season).map(p => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      teamName: p.teamName,
      teamColor: p.teamColor || "#808080",
      teamLogo: p.teamLogo || "",
      teamReading: p.teamReading || "",
      teamOrder: Number.isInteger(p.teamOrder)?p.teamOrder:9999
    }))
  };
}

export function matchesScheduledRoster(schedule, table, players) {
  return schedule?.table === table &&
    Array.isArray(schedule.players) && schedule.players.length === 4 &&
    Array.isArray(players) && players.length === 4 &&
    new Set(players.map(p=>p.id)).size===4 &&
    new Set(schedule.players.map(p=>p.id)).size===4 &&
    players.every(p=>schedule.players.some(s=>s.id===p.id&&s.teamId===p.teamId));
}

export async function loadScheduledMatch(matchId) {
  if (!validId(matchId)) throw new Error("公式試合IDが不正です");
  const snapshot = await get(ref(db, `${SCHEDULE_PATH}/${matchId}`));
  return snapshot.exists() ? snapshot.val() : null;
}

export async function saveScheduledMatch(record) {
  requireAuth();
  if (!validId(record?.matchId)) throw new Error("公式試合IDが不正です");
  const validated = buildScheduledMatch(
    record, record.table, record.date, record.time, record.players
  );
  await update(ref(db), {
    [`${SCHEDULE_PATH}/${validated.matchId}`]: {
      ...validated,
      updatedAt: serverTimestamp()
    }
  });
}

export async function removeScheduledMatch(matchId) {
  requireAuth();
  if (!validId(matchId)) throw new Error("公式試合IDが不正です");
  await update(ref(db), {
    [`${SCHEDULE_PATH}/${matchId}`]: null
  });
}

// 公開ホーム・対戦カード表示で共通利用する。
export function subscribeScheduledMatches(callback, onError) {
  return onValue(
    ref(db, SCHEDULE_PATH),
    snapshot => callback(Object.values(snapshot.val() || {})
      .filter(card => card?.official === true && validId(card.matchId) &&
        validDate(card.date) && Array.isArray(card.players) &&
        card.players.length === 4)
      .sort((a, b) => a.date.localeCompare(b.date) ||
        (a.time || "").localeCompare(b.time || "") ||
        a.matchNumber - b.matchNumber)),
    onError
  );
}

import {withOperationLock} from "./operation-lock.js?v=4";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE - Published match schedule v1.0
// Match cards are independent from official finished results.

import { db, auth } from "./firebase-config.js";
import {
  ref, get, update, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import { OFFICIAL_STAGES,getCompetitionSettings,REHEARSAL_MATCH_LIMIT } from "./competition-config.js?v=5";
import {loadMasterData} from "./master-sync.js?v=3";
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
    (REHEARSAL?/^S\d{1,2}-(?:REGULAR|SEMIFINAL|FINAL)-\d{2,7}$/:/^S\d{1,2}-(?:REGULAR|SEMIFINAL|FINAL)-\d{2,3}$/).test(id);
}

function requireAuth() {
  if (!auth.currentUser) throw new Error("ログインが必要です");
}

export function buildScheduledMatch(competition, table, date, time, players) {
  const { season, stage, matchNumber, matchId, official } = competition || {};

  if (official !== true ||
      !Number.isInteger(season) || season < 1 || season > 99 ||
      !OFFICIAL_STAGES.includes(stage) ||
      !Number.isInteger(matchNumber) || matchNumber < 1 || matchNumber > (REHEARSAL?REHEARSAL_MATCH_LIMIT:999) ||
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

export async function checkCompetitionRecord(record){
 if(record.official!==true)return;
 const data=(await get(ref(db,statsPath("competitionSettings")+"/"+record.season))).val();
 const stage=getCompetitionSettings(record.season,data).stages[record.stage];
 if(!stage?.enabled||record.matchNumber>stage.maxMatches)throw Error("現在の大会設定に合わない試合です");
 if(!REHEARSAL&&record.season>=4&&record.stage==="regular"&&Array.isArray(data?.teamRoster)&&record.players.some(p=>!data.teamRoster.some(t=>t.teamId===p.teamId)))throw Error("今シーズンの参加チームに登録されていない選手がいます");
}
async function checkScheduleWrite(id,expected){
 const [a,b,archive,old]=await Promise.all([get(ref(db,activePath("A"))),get(ref(db,activePath("B"))),get(ref(db,archivePath(id))),loadScheduledMatch(id)]);
 if(a.val()?.matchId===id||b.val()?.matchId===id||archive.exists())throw Error("開始済み・終了済みの試合は変更できません");
 if(expected!==undefined&&JSON.stringify(old)!==JSON.stringify(expected))throw Error("別の運営画面でカードが更新されました。再取得してください");
}
export async function saveScheduledMatch(record,expected){
 return withOperationLock(()=>saveScheduledMatchLocked(record,expected));
}
async function saveScheduledMatchLocked(record,expected) {
  requireAuth();
  if (!validId(record?.matchId)) throw new Error("公式試合IDが不正です");
  await checkScheduleWrite(record.matchId,expected);
  const validated = buildScheduledMatch(
    record, record.table, record.date, record.time, record.players
  );
  await checkCompetitionRecord(validated);
  // Snapshot only display names/IDs from the selected teams, using the
  // authenticated operator's existing master access. No master read from OBS.
  let introRoster=[];
  try{
    const {players}=await loadMasterData(),teams=new Map(validated.players.map(p=>[p.teamId,p.teamName]));
    introRoster=players.filter(p=>p.active!==false&&!p.deleted&&teams.has(p.teamId)&&p.id&&p.name).map(p=>({id:p.id,name:p.name,teamId:p.teamId,teamName:teams.get(p.teamId)}));
  }catch(e){console.warn("Intro roster unavailable",e.message);}
  const path=`${SCHEDULE_PATH}/${validated.matchId}`;
  const base={...validated,updatedAt:serverTimestamp()};
  try{await update(ref(db),{[path]:introRoster.length?{...base,introRoster}:base});}
  catch(e){
    // A deployment with a stricter legacy schema must still save the existing
    // card; the presentation uses already-public season cards as a fallback.
    if(!introRoster.length||!String(e.code||"").toLowerCase().includes("permission"))throw e;
    await checkScheduleWrite(record.matchId,expected);
    await update(ref(db),{[path]:base});
    console.warn("Intro roster denied; saved legacy match card");
  }
}

export async function removeScheduledMatch(matchId,expected){
 return withOperationLock(()=>removeScheduledMatchLocked(matchId,expected));
}
async function removeScheduledMatchLocked(matchId,expected) {
  requireAuth();
  if (!validId(matchId)) throw new Error("公式試合IDが不正です");
  await checkScheduleWrite(matchId,expected);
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


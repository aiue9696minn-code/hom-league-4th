// HOM.LEAGUE - Historical Stats Engine v1.0
// 1〜3期の個人成績・通算成績を集計する。
// 元データは変更しない。率は 0〜1、未確定値は null。

import { HISTORICAL_PLAYERS, getHistoricalPlayerByName } from "./historical-players.js";

import {
  HISTORICAL_STATS,
  HISTORICAL_STATS_META
} from "./historical-stats-data.js";

import {
  SEASON3_STATS,
  SEASON3_STATS_META
} from "./historical-stats-season3.js";

let DATA={...HISTORICAL_STATS,3:SEASON3_STATS};
let META={...HISTORICAL_STATS_META,3:SEASON3_STATS_META};
let PLAYERS=[...HISTORICAL_PLAYERS];
export const AVAILABLE_SEASONS=Object.keys(DATA).map(Number).sort((a,b)=>a-b);
let regularSource=null,officialSource=[];
let updateState="公式成績を接続中…";
export function setHistoricalLiveStatus(status){updateState=status;}
export function getHistoricalLiveStatus(){return updateState;}


const SUM_FIELDS = [
  "games", "points10", "rounds", "wins",
  "tsumoWins", "ronWins", "deals",
  "riichiCount", "riichiWins", "riichiDeals",
  "openRounds", "openWins", "damatenWins",
  "draws", "tenpaiDraws",
  "winPointsTotal", "winPointsBase",
  "winPointsRecorded", "officialWinPointsRecorded",
  "depositPoints", "depositNet", "dealPoints",
  "finalScoreSum"
];

// Rebuild from immutable base + complete official-result snapshot. Replayed or corrected
// snapshots replace prior results instead of adding them twice.
export function updateHistoricalSources({regular,records}={}){
  if(regular!==undefined)regularSource=regular;
  if(records!==undefined)officialSource=Array.isArray(records)?records:[];
  DATA={...HISTORICAL_STATS,3:{...(regularSource?.fullStats||SEASON3_STATS)}};
  META={...HISTORICAL_STATS_META,3:{...(regularSource?.fullStats?regularSource.regularMeta:SEASON3_STATS_META)}};
  const people=new Map(HISTORICAL_PLAYERS.map(p=>[p.id,{...p}]));
  for(const r of Object.values(DATA[3]))if(!people.has(r.playerId))people.set(r.playerId,{id:r.playerId,name:r.name,seasons:[3]});
  const seen=new Set();
  const maxFields=["highestScore","maxWinPoints","maxDealPoints"];
  function identify(p,s){
    // 3rd-season roster has verified historical names/aliases. For future seasons
    // an explicit historical ID is required to join careers, avoiding name collisions.
    if(people.has(p.id))return p.id;
    if(s===3){
      const known=getHistoricalPlayerByName(p.name==="こぱちそ"?"こばちそ":p.name,3);
      if(known)return known.id;
    }
    const id="L:"+p.id;
    if(!people.has(id))people.set(id,{id,name:p.name,seasons:[]});
    return id;
  }
  for(const m of officialSource){
    const s=m?.season;
    if(m?.official!==true||!Number.isInteger(s)||s<3||!["regular","semifinal","final"].includes(m.stage)||!m.matchId||seen.has(m.matchId)||!Array.isArray(m.players)||m.players.length!==4||new Set(m.players.map(p=>p?.id)).size!==4)continue;
    // All 3rd regular games already belong to the legacy source; never count again.
    if(s===3&&m.stage==="regular")continue;
    if(m.players.some(p=>!p?.id||!p.name||!Number.isSafeInteger(p.points10)||!Number.isInteger(p.rank)||p.rank<1||p.rank>4||!Number.isInteger(p.score)))continue;
    const ids=m.players.map(p=>identify(p,s));
    if(new Set(ids).size!==4)continue;
    seen.add(m.matchId);
    if(!DATA[s])DATA[s]={};
    if(!META[s])META[s]={season:s,matches:0,recordedPlayerMatches:0,missingPlayerMatches:0,provisional:false};
    META[s]={...META[s],matches:(META[s].matches||0)+1,recordedPlayerMatches:(META[s].recordedPlayerMatches||0)+4};
    m.players.forEach((p,i)=>{
      const id=ids[i],row={playerId:id,season:s,games:1,rankCounts:[0,0,0,0],highestScore:p.score,finalScoreSum:p.score};
      row.rankCounts[p.rank-1]=1;
      for(const k of SUM_FIELDS)if(!["games","finalScoreSum"].includes(k))row[k]=isNumber(p[k])?p[k]:null;
      for(const k of ["maxWinPoints","maxDealPoints"])row[k]=isNumber(p[k])?p[k]:null;
      if(DATA[s][id]){
        const old=DATA[s][id],merged={...old,...row};
        for(const k of SUM_FIELDS)merged[k]=sum([old,row],k);
        for(const k of maxFields)merged[k]=max([old,row],k);
        merged.rankCounts=rankCounts([old,row]);
        DATA[s][id]=merged;
      }else DATA[s][id]=row;
    });
  }
  PLAYERS=[...people.values()];
  AVAILABLE_SEASONS.splice(0,AVAILABLE_SEASONS.length,...Object.keys(DATA).map(Number).sort((a,b)=>a-b));
}
function isNumber(value) {
  return typeof value === "number" &&
         Number.isFinite(value);
}

// 1件でも欠損があれば合計を未確定とする。
function sum(rows, field) {
  if (!rows.length ||
      !rows.every(row => isNumber(row[field]))) {
    return null;
  }

  return rows.reduce(
    (n, row) => n + row[field], 0
  );
}

function max(rows, field) {
  if (!rows.length ||
      !rows.every(row => isNumber(row[field]))) {
    return null;
  }

  return Math.max(
    ...rows.map(row => row[field])
  );
}

function divide(numerator, denominator) {
  if (!isNumber(numerator) ||
      !isNumber(denominator) ||
      denominator <= 0) {
    return null;
  }

  return numerator / denominator;
}

function selectSeasons(season = "all") {
  if (season === "all") {
    return [...AVAILABLE_SEASONS];
  }

  const id = Number(season);

  if (!AVAILABLE_SEASONS.includes(id)) {
    throw new Error("存在しないシーズンです");
  }

  return [id];
}

function collect(playerId, seasons) {
  return seasons
    .map(s => DATA[s]?.[playerId])
    .filter(Boolean);
}

// ====================
// 着順回数
// ====================

function rankCounts(rows) {
  if (!rows.every(row =>
    Array.isArray(row.rankCounts) &&
    row.rankCounts.length === 4 &&
    row.rankCounts.every(n =>
      Number.isInteger(n) && n >= 0
    ) &&
    row.rankCounts.reduce((a, b) => a + b, 0)
      === row.games
  )) {
    return null;
  }

  return [0, 1, 2, 3].map(i =>
    rows.reduce(
      (n, row) => n + row.rankCounts[i], 0
    )
  );
}

// ====================
// 個人成績の集計
// ====================

function buildStats(player, seasons, scope) {

  const rows = collect(player.id, seasons);

  if (!rows.length) return null;

  const counts = rankCounts(rows);

  const totals = Object.fromEntries(
    SUM_FIELDS.map(field => [
      field,
      sum(rows, field)
    ])
  );

  const {
    games,
    rounds,
    wins,
    tsumoWins,
    deals,
    riichiCount,
    riichiWins,
    riichiDeals,
    openRounds,
    openWins,
    damatenWins,
    draws,
    tenpaiDraws
  } = totals;

  // 1・2期と3期は打点の定義が異なる可能性がある。
  // 通算の共通打点は定義が揃うまで表示しない。

  let averageWinPoints = null;
  let averageWinPointsDefinition = null;
  let maxWinPoints = null;

  if (scope !== "all") {

    const season = seasons[0];

    if (season >= 3) {

      averageWinPoints = divide(
        totals.winPointsRecorded,
        wins
      );

      averageWinPointsDefinition =
        "和了行の記録点（本場込み・供託除外）";

    } else {

      averageWinPoints = divide(
        totals.winPointsTotal,
        wins
      );

      averageWinPointsDefinition =
        "当該シーズンの和了点数合計";
    }

    maxWinPoints = max(rows, "maxWinPoints");
  }

  // 指標ごとの取得済みシーズン。

  const coverage = Object.fromEntries(
    SUM_FIELDS.map(field => [
      field,
      rows
        .filter(row => isNumber(row[field]))
        .map(row => row.season)
    ])
  );

  return {

    playerId: player.id,

    name: player.id === "H002"
      ? "こぱちそ"
      : player.name,

    season: scope,

    seasons: rows.map(row => row.season),

    provisional: rows.some(row =>
      META[row.season]?.provisional === true
    ),

    ...totals,

    // ポイント

    points: isNumber(totals.points10)
      ? totals.points10 / 10
      : null,

    // 着順回数

    rankCounts: counts,

    firstCount: counts?.[0] ?? null,
    secondCount: counts?.[1] ?? null,
    thirdCount: counts?.[2] ?? null,
    fourthCount: counts?.[3] ?? null,

    // 平均順位

    averageRank: counts
      ? divide(
          counts.reduce((n, count, i) =>
            n + count * (i + 1), 0
          ),
          games
        )
      : null,

    // 着順率

    firstRate: divide(counts?.[0], games),

    secondRate: divide(counts?.[1], games),

    thirdRate: divide(counts?.[2], games),

    fourthRate: divide(counts?.[3], games),

    top2Rate: counts
      ? divide(counts[0] + counts[1], games)
      : null,

    fourthAvoidanceRate: counts
      ? divide(games - counts[3], games)
      : null,

    // 平均ポイント・素点

    averagePoints: divide(
      isNumber(totals.points10)
        ? totals.points10 / 10
        : null,
      games
    ),

    averageScore: divide(
      totals.finalScoreSum,
      games
    ),

    highestScore: max(rows, "highestScore"),

    // 和了・放銃

    winRate: divide(wins, rounds),

    dealRate: divide(deals, rounds),

    tsumoRate: divide(tsumoWins, wins),

    // 立直

    riichiRate: divide(riichiCount, rounds),

    riichiWinRate: divide(
      riichiWins,
      riichiCount
    ),

    riichiDealRate: divide(
      riichiDeals,
      riichiCount
    ),

    // 副露

    openRate: divide(openRounds, rounds),

    openWinRate: divide(openWins, openRounds),

    // 闇聴の総機会数がないため成功率は未確定。
    // 和了に占める闇聴の割合を別途算出する。

    damatenWinRate: null,

    damatenWinShare: divide(damatenWins, wins),

    // 流局

    drawRate: divide(draws, rounds),

    tenpaiDrawRate: divide(tenpaiDraws, draws),

    // 打点

    averageWinPoints,

    averageWinPointsDefinition,

    maxWinPoints,

    averageDealPoints: divide(
      totals.dealPoints,
      deals
    ),

    maxDealPoints: max(rows, "maxDealPoints"),

    coverage
  };
}

// ====================
// 指定選手の成績取得
// ====================

export function getHistoricalPlayerStats(
  playerId,
  season = "all"
) {

  const seasons = selectSeasons(season);

  const player = PLAYERS.find(
    p => p.id === playerId
  );

  if (!player) return null;

  return buildStats(
    player,
    seasons,
    season === "all" ? "all" : seasons[0]
  );
}

// ====================
// 個人成績ランキング
// ====================

// 同点は同順位（1位、1位、3位）

export function getHistoricalRanking(
  season = "all"
) {

  const seasons = selectSeasons(season);

  const scope =
    season === "all" ? "all" : seasons[0];

  const ranking = PLAYERS

    .map(player =>
      buildStats(player, seasons, scope)
    )

    .filter(Boolean)

    .sort((a, b) => {

      if (a.points10 === null) {
        return b.points10 === null
          ? a.playerId.localeCompare(b.playerId)
          : 1;
      }

      if (b.points10 === null) return -1;

      return b.points10 - a.points10 ||
        a.playerId.localeCompare(b.playerId);

    });

  let lastRank = 0;
  let lastPoints = null;

  return ranking.map((player, i) => {

    if (player.points10 === null) {
      return { ...player, rank: null };
    }

    if (i === 0 ||
        player.points10 !== lastPoints) {
      lastRank = i + 1;
    }

    lastPoints = player.points10;

    return {
      ...player,
      rank: lastRank
    };

  });
}

// ====================
// データの取得状況
// ====================

export function getHistoricalStatsMeta(
  season = "all"
) {

  const seasons = selectSeasons(season);

  const entries = seasons.map(s => META[s]);

  return {

    seasons,

    players: getHistoricalRanking(season).length,

    matches: sum(entries, "matches"),

    recordedPlayerMatches: sum(
      entries,
      "recordedPlayerMatches"
    ),

    missingPlayerMatches: sum(
      entries,
      "missingPlayerMatches"
    ),

    provisional: entries.some(
      meta => meta.provisional === true
    ),

    seasonDetails: seasons.map(s => ({
      ...META[s],
      season: s
    }))

  };
}

// ====================
// 表示用フォーマット
// ====================

// 未確定は「—」と表示する。

export function formatHistoricalRate(
  value,
  digits = 1
) {

  return isNumber(value)
    ? (value * 100).toFixed(digits) + "%"
    : "—";

}

export function formatHistoricalNumber(
  value,
  digits = 0
) {

  return isNumber(value)
    ? value.toLocaleString("ja-JP", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      })
    : "—";

}

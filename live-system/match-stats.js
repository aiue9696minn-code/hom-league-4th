// HOM.LEAGUE - Match Stats v1.0
// 公式戦の終局記録から1試合分の集計データを生成する。

import { OFFICIAL_STAGES } from "./competition-config.js";
import { makePublicMatchDetail } from "./match-detail-engine.js?v=1";

function list(value) {
  return Object.values(value || {});
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function buildOfficialMatchSummary(match, table) {
  if (
    !match ||
    match.status !== "finished" ||
    match.official !== true ||
    !OFFICIAL_STAGES.includes(match.stage)
  ) return null;

  const {
    season,
    stage,
    matchNumber,
    matchId
  } = match;

  check(
    Number.isInteger(season) &&
    season > 0 &&
    Number.isInteger(matchNumber) &&
    matchNumber > 0 &&
    matchId === `S${season}-${stage.toUpperCase()}-${String(matchNumber).padStart(2, "0")}`,
    "公式試合IDが不正です"
  );

  check(
    ["A", "B"].includes(table),
    "卓の指定が不正です"
  );

  const roster = list(match.players);
  const results = list(match.results);
  const hands = list(match.hands);

  check(
    roster.length === 4 &&
    results.length === 4 &&
    new Set(roster.map(p => p.id)).size === 4 &&
    new Set(results.map(p => p.id)).size === 4,
    "4人分の結果が必要です"
  );

  const players = results.map(r => {

    const p = roster.find(p => p.id === r.id);

    check(
      p &&
      p.id &&
      p.teamId &&
      p.name &&
      Number.isInteger(r.rank) &&
      r.rank >= 1 &&
      r.rank <= 4 &&
      Number.isFinite(r.leaguePoint) &&
      Number.isInteger(r.score),
      "選手情報または試合結果が不正です"
    );

    const rankCounts = [0, 0, 0, 0];

    rankCounts[r.rank - 1] = 1;

    return {
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      teamName: p.teamName || "",
      // Public team branding for standings; older records remain compatible.
      teamColor: typeof p.teamColor === "string" && /^#[0-9a-f]{6}$/i.test(p.teamColor) ? p.teamColor : "",
      teamLogo: typeof p.teamLogo === "string" ? p.teamLogo : "",

      rank: r.rank,
      score: r.score,
      rankCounts,

      points10: Math.round(r.leaguePoint * 10),

      games: 1,

      finalScoreSum: r.score,
      highestScore: r.score,

      rounds: 0,

      wins: 0,
      tsumoWins: 0,
      ronWins: 0,
      deals: 0,

      riichiCount: 0,
      riichiWins: 0,
      riichiDeals: 0,

      openRounds: 0,
      openWins: 0,
      damatenWins: 0,

      draws: 0,
      tenpaiDraws: 0,

      winPointsRecorded: 0,
      dealPoints: 0,

      maxWinPoints: 0,
      maxDealPoints: 0
    };

  });

  const byId = new Map(
    players.map(p => [p.id, p])
  );

  for (const hand of hands) {

    const seats = list(hand.players);
    const result = hand.result;
    const changes = list(result?.changes);

    check(
      seats.length === 4 &&
      new Set(seats.map(p => p.id)).size === 4 &&
      seats.every(p => byId.has(p.id)),
      "局の選手記録が不正です"
    );

    check(
      result &&
      ["win", "draw"].includes(result.type),
      "局結果が不正です"
    );

    // 各局の基本記録

    seats.forEach(p => {

      const stat = byId.get(p.id);

      stat.rounds++;

      if (p.riichi === true) {
        stat.riichiCount++;
      }

      if (p.open === true) {
        stat.openRounds++;
      }

    });

    // 流局

    if (result.type === "draw") {

      const tenpai = list(result.tenpai);

      check(
        tenpai.length === 4 &&
        tenpai.every(
          value => typeof value === "boolean"
        ),
        "流局時の聴牌記録が不正です"
      );

      seats.forEach((p, i) => {

        const stat = byId.get(p.id);

        stat.draws++;

        if (tenpai[i]) {
          stat.tenpaiDraws++;
        }

      });

      continue;

    }

    // 和了

    check(
      ["ron", "tsumo"].includes(result.method) &&
      Number.isInteger(result.winner) &&
      seats[result.winner] &&
      changes.length === 4 &&
      changes.every(Number.isFinite) &&
      Number.isInteger(hand.kyotaku) &&
      hand.kyotaku >= 0,
      "和了記録が不正です"
    );

    const winner = seats[result.winner];

    const win = byId.get(winner.id);

    // 和了打点：本場込み・供託除外

    const winPoints =
      changes[result.winner] -
      hand.kyotaku * 1000;

    check(
      winPoints > 0,
      "和了点が不正です"
    );

    win.wins++;

    win.winPointsRecorded += winPoints;

    win.maxWinPoints = Math.max(
      win.maxWinPoints,
      winPoints
    );

    // 和了分類

    if (winner.riichi === true) {

      win.riichiWins++;

    } else if (winner.open === true) {

      win.openWins++;

    } else {

      win.damatenWins++;

    }

    // ツモ和了

    if (result.method === "tsumo") {

      win.tsumoWins++;

      continue;

    }

    // ロン和了

    win.ronWins++;

    check(
      Number.isInteger(result.loser) &&
      seats[result.loser] &&
      result.loser !== result.winner,
      "放銃者が不正です"
    );

    const loser = seats[result.loser];

    const deal = byId.get(loser.id);

    const dealPoints =
      -changes[result.loser];

    check(
      dealPoints > 0,
      "放銃点が不正です"
    );

    deal.deals++;

    deal.dealPoints += dealPoints;

    deal.maxDealPoints = Math.max(
      deal.maxDealPoints,
      dealPoints
    );

    if (loser.riichi === true) {

      deal.riichiDeals++;

    }

  }

  // 公式試合の集計データ（局明細は任意、従来の成績保存と独立）
  const detail=makePublicMatchDetail(match);

  return {

    version: 1,

    matchId,
    season,
    stage,
    matchNumber,
    table,

    official: true,

    finishedAt: match.finishedAt,

    recordedHands: hands.length,
    ...(detail?{detail}:{}),

    players

  };

}

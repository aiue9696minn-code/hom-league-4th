// HOM.LEAGUE 4th Season
// Match Engine v1.0

import { RULES } from "./mahjong-engine.js";

export const WINDS = ["東", "南", "西", "北"];

export const RANK_POINTS = [50, 10, -10, -30];

export const RETURN_SCORE = 30000;

// 試合開始
export function createMatch(players) {
  if (!Array.isArray(players) || players.length !== 4) {
    throw new Error("選手を4人設定してください");
  }

  return {
    version: 1,
    status: "playing",
    kyoku: 0,
    honba: 0,
    kyotaku: 0,
    handNumber: 1,

    players: players.map((player, i) => ({
      id: player.id,
      name: player.name,
      teamId: player.teamId || "",
      initialSeat: i,
      seat: WINDS[i],
      score: RULES.initialScore,
      riichi: false,
      open: false
    })),

    hands: [],
    startedAt: Date.now()
  };
}

// 場風
export function getRoundWind(match) {
  return match.kyoku < 4 ? "東" : "南";
}

// 現在の親
export function getDealer(match) {
  return match.kyoku % 4;
}

// 現在の局名
export function getRoundName(match) {
  if (match.status === "finished") {
    return "試合終了";
  }

  return (
    getRoundWind(match) +
    (match.kyoku % 4 + 1) +
    "局 " +
    match.honba +
    "本場"
  );
}

// 自風の更新
export function updateSeats(match) {
  const dealer = getDealer(match);

  match.players.forEach((player, i) => {
    player.seat = WINDS[(i - dealer + 4) % 4];
  });

  return match;
}

// 立直・副露状態の初期化
export function resetHandStates(match) {
  match.players.forEach(player => {
    player.riichi = false;
    player.open = false;
  });

  return match;
}

// 持ち点と供託の合計確認
export function checkTotalScore(match) {
  const total =
    match.players.reduce(
      (sum, player) => sum + player.score,
      0
    ) +
    match.kyotaku * RULES.riichiDeposit;

  return {
    total,
    valid: total === RULES.initialScore * 4
  };
}

// 現在の局の記録を作成
export function createHandRecord(match, result) {
  return {
    handNumber: match.handNumber,
    kyoku: match.kyoku,
    round: getRoundName(match),
    honba: match.honba,
    kyotaku: match.kyotaku,

    players: match.players.map(player => ({
      id: player.id,
      name: player.name,
      teamId: player.teamId,
      seat: player.seat,
      score: player.score,
      riichi: player.riichi,
      open: player.open
    })),

    result,
    recordedAt: Date.now()
  };
}

// 次局への進行
export function advanceRound(match, result) {
  if (match.status !== "playing") {
    throw new Error("試合は終了しています");
  }

  const dealer = getDealer(match);

  if (result.type === "win") {
    if (result.winner === dealer) {
      match.honba++;
    } else {
      match.kyoku++;
      match.honba = 0;
    }

  } else if (result.type === "draw") {
    if (
      !Array.isArray(result.tenpai) ||
      result.tenpai.length !== 4 ||
      result.tenpai.some(v => typeof v !== "boolean")
    ) {
      throw new Error("聴牌情報が不正です");
    }

    match.honba++;

    if (!result.tenpai[dealer]) {
      match.kyoku++;
    }

  } else {
    throw new Error("対局結果が不正です");
  }

  // 南4局終了判定
  if (match.kyoku >= 8) {
    match.status = "finished";
    match.finishedAt = Date.now();
    return match;
  }

  match.handNumber++;

  updateSeats(match);
  resetHandStates(match);

  return match;
}

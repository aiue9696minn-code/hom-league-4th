// HOM.LEAGUE 4th Season
// Match Engine v2.0

import {
  RULES,
  calculateWin,
  calculateDraw
} from "./mahjong-engine.js";

export const WINDS = ["東", "南", "西", "北"];
export const RANK_POINTS = [50, 10, -10, -30];
export const RETURN_SCORE = 30000;

// データの複製
function clone(data) {
  return JSON.parse(JSON.stringify(data));
}

// 試合状態の確認
function assertPlaying(match) {
  if (match.status !== "playing") {
    throw new Error("試合は終了しています");
  }
}

// 選手番号の確認
function assertPlayer(index) {
  if (!Number.isInteger(index) || index < 0 || index > 3) {
    throw new Error("選手番号が不正です");
  }
}

// 試合開始
export function createMatch(players) {
  if (!Array.isArray(players) || players.length !== 4) {
    throw new Error("選手を4人設定してください");
  }

  return {
    version: 2,
    status: "playing",
    kyoku: 0,
    honba: 0,
    kyotaku: 0,
    handNumber: 1,

    players: players.map((player, i) => ({
      id: player.id || `player-${i + 1}`,
      name: player.name,
      teamId: player.teamId || "",
      initialSeat: i,
      seat: WINDS[i],
      score: RULES.initialScore,
      riichi: false,
      open: false
    })),

    hands: [],
    results: [],
    undoHistory: [],
    startedAt: Date.now()
  };
}

// 操作履歴の保存
function saveHistory(match) {
  const { undoHistory, ...state } = match;

  match.undoHistory.push(clone(state));
}

// 操作取り消し
export function undo(match) {
  if (!match.undoHistory.length) {
    throw new Error("取り消せる操作がありません");
  }

  const history = [...match.undoHistory];
  const previous = history.pop();

  return {
    ...previous,
    undoHistory: history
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

// 立直・副露状態のリセット
export function resetHandStates(match) {
  match.players.forEach(player => {
    player.riichi = false;
    player.open = false;
  });

  return match;
}

// 合計点数の確認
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

// 立直宣言・取り消し
export function toggleRiichi(match, index) {
  assertPlaying(match);
  assertPlayer(index);

  const player = match.players[index];

  if (player.open) {
    throw new Error("副露中は立直できません");
  }

  saveHistory(match);

  if (player.riichi) {
    player.riichi = false;
    player.score += RULES.riichiDeposit;
    match.kyotaku--;
  } else {
    player.riichi = true;
    player.score -= RULES.riichiDeposit;
    match.kyotaku++;
  }

  return match;
}

// 副露状態の切り替え
export function toggleOpen(match, index) {
  assertPlaying(match);
  assertPlayer(index);

  const player = match.players[index];

  if (player.riichi) {
    throw new Error("立直中は副露できません");
  }

  saveHistory(match);

  player.open = !player.open;

  return match;
}

// 各局の記録
export function createHandRecord(match, result) {
  return {
    handNumber: match.handNumber,
    kyoku: match.kyoku,
    round: getRoundName(match),
    roundWind: getRoundWind(match),
    dealer: getDealer(match),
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

    result: clone(result),
    recordedAt: Date.now()
  };
}

// 和了分類
export function getWinCategory(player) {
  if (player.riichi) return "riichi";
  if (player.open) return "open";
  return "dama";
}

// 和了処理
export function applyWin(match, input) {
  assertPlaying(match);
  assertPlayer(input.winner);

  const winner = input.winner;
  const method = input.method;

  if (method !== "ron" && method !== "tsumo") {
    throw new Error("和了方法が不正です");
  }

  if (method === "ron") {
    assertPlayer(input.loser);

    if (input.loser === winner) {
      throw new Error("和了者と放銃者が同じです");
    }
  }

  const dealer = getDealer(match);
  const player = match.players[winner];

  const points = calculateWin({
    han: input.han,
    fu: input.fu,
    dealer: winner === dealer,
    method,
    honba: match.honba,
    kyotaku: match.kyotaku,
    yakuman: input.yakuman || 0
  });

  saveHistory(match);

  const changes = [0, 0, 0, 0];

  // ロン
  if (method === "ron") {
    changes[input.loser] =
      -(points.ron + points.honba);
  }

  // ツモ
  if (method === "tsumo") {
    match.players.forEach((p, i) => {
      if (i === winner) return;

      if (winner === dealer) {
        changes[i] =
          -(points.each + points.eachHonba);
      } else {
        changes[i] = -(
          (i === dealer
            ? points.parent
            : points.child) +
          points.eachHonba
        );
      }
    });
  }

  changes[winner] = points.total;

  const result = {
    type: "win",
    method,
    winner,
    loser: method === "ron" ? input.loser : null,
    category: getWinCategory(player),
    han: input.han || 0,
    fu: input.fu || 0,
    yakuman: input.yakuman || 0,
    yaku: input.yaku || [],
    dora: input.dora || 0,
    aka: input.aka || 0,
    ura: input.ura || 0,
    limit: points.limit,
    points,
    changes
  };

  const record = createHandRecord(match, result);

  // 点数移動
  match.players.forEach((p, i) => {
    p.score += changes[i];
  });

  match.kyotaku = 0;

  record.scoresAfter = match.players.map(
    p => p.score
  );

  match.hands.push(record);

  return advanceRound(match, result);
}

// 流局処理
export function applyDraw(match, tenpai) {
  assertPlaying(match);

  const changes = calculateDraw(tenpai);

  saveHistory(match);

  const result = {
    type: "draw",
    tenpai: [...tenpai],
    changes
  };

  const record = createHandRecord(match, result);

  match.players.forEach((player, i) => {
    player.score += changes[i];
  });

  record.scoresAfter = match.players.map(
    p => p.score
  );

  match.hands.push(record);

  return advanceRound(match, result);
}

// 次局への進行
export function advanceRound(match, result) {
  assertPlaying(match);

  const dealer = getDealer(match);

  if (result.type === "win") {
    if (result.winner === dealer) {
      match.honba++;
    } else {
      match.kyoku++;
      match.honba = 0;
    }
  } else if (result.type === "draw") {
    match.honba++;

    if (!result.tenpai[dealer]) {
      match.kyoku++;
    }
  } else {
    throw new Error("対局結果が不正です");
  }

  // 南4局終了
  if (match.kyoku >= 8) {
    return finishMatch(match);
  }

  match.handNumber++;

  updateSeats(match);
  resetHandStates(match);

  return match;
}

// 終局時の供託配分
export function distributeKyotaku(match) {
  const distribution = [0, 0, 0, 0];

  if (match.kyotaku === 0) {
    return distribution;
  }

  const highest = Math.max(
    ...match.players.map(p => p.score)
  );

  const leaders = match.players
    .map((p, i) => ({
      ...p,
      index: i
    }))
    .filter(p => p.score === highest)
    .sort((a, b) => a.initialSeat - b.initialSeat);

  const count = leaders.length;
  const sticks = match.kyotaku;
  const total = sticks * RULES.riichiDeposit;

  let amounts;

  // 3人同点で割り切れない場合
  if (count === 3 && sticks % 3 !== 0) {
    amounts = [
      400 * sticks,
      300 * sticks,
      300 * sticks
    ];
  } else {
    const units = total / 100;
    const base = Math.floor(units / count);
    const remainder = units % count;

    amounts = leaders.map((p, i) =>
      (base + (i < remainder ? 1 : 0)) * 100
    );
  }

  leaders.forEach((p, i) => {
    distribution[p.index] = amounts[i];
    match.players[p.index].score += amounts[i];
  });

  match.kyotaku = 0;

  return distribution;
}

// 同点時の順位点配分
export function calculateRankPoints(players) {
  const sorted = players
    .map((p, index) => ({
      ...p,
      index
    }))
    .sort((a, b) =>
      b.score - a.score ||
      a.initialSeat - b.initialSeat
    );

  const results = [];

  let start = 0;

  while (start < sorted.length) {
    let end = start + 1;

    while (
      end < sorted.length &&
      sorted[end].score === sorted[start].score
    ) {
      end++;
    }

    const group = sorted.slice(start, end);
    const count = group.length;

    // 小数誤差防止のため10倍して計算
    const totalUnits = RANK_POINTS
      .slice(start, end)
      .reduce((sum, value) => sum + value * 10, 0);

    const base = Math.floor(totalUnits / count);
    const remainder = totalUnits - base * count;

    group.forEach((player, i) => {
      const rankPointUnits =
        base + (i < remainder ? 1 : 0);

      const scorePointUnits =
        (player.score - RETURN_SCORE) / 100;

      results.push({
        id: player.id,
        name: player.name,
        teamId: player.teamId,
        score: player.score,
        rank: start + 1,
        rankFrom: start + 1,
        rankTo: end,
        tied: count > 1,
        rankPoint: rankPointUnits / 10,
        scorePoint: scorePointUnits / 10,
        leaguePoint:
          (rankPointUnits + scorePointUnits) / 10
      });
    });

    start = end;
  }

  return results;
}

// 試合終了
export function finishMatch(match) {
  if (match.status === "finished") {
    return match;
  }

  match.finalKyotakuDistribution =
    distributeKyotaku(match);

  match.results =
    calculateRankPoints(match.players);

  match.status = "finished";
  match.finishedAt = Date.now();

  resetHandStates(match);

  return match;
}

// 手動訂正
export function correctMatch(match, correction) {
  assertPlaying(match);

  const next = clone(match);

  if (correction.kyoku !== undefined) {
    next.kyoku = correction.kyoku;
  }

  if (correction.honba !== undefined) {
    next.honba = correction.honba;
  }

  if (correction.kyotaku !== undefined) {
    next.kyotaku = correction.kyotaku;
  }

  if (correction.scores !== undefined) {
    if (
      !Array.isArray(correction.scores) ||
      correction.scores.length !== 4 ||
      correction.scores.some(
        score =>
          !Number.isInteger(score) ||
          score % 100 !== 0
      )
    ) {
      throw new Error("持ち点が不正です");
    }

    next.players.forEach((p, i) => {
      p.score = correction.scores[i];
    });
  }

  if (
    !Number.isInteger(next.kyoku) ||
    next.kyoku < 0 ||
    next.kyoku > 7 ||
    !Number.isInteger(next.honba) ||
    next.honba < 0 ||
    !Number.isInteger(next.kyotaku) ||
    next.kyotaku < 0
  ) {
    throw new Error("局・本場・供託が不正です");
  }

  if (!checkTotalScore(next).valid) {
    throw new Error(
      "持ち点と供託の合計が100000点ではありません"
    );
  }

  saveHistory(match);

  next.undoHistory = match.undoHistory;

  updateSeats(next);

  return next;
}

// 速報画面への送信用データ
export function createLiveData(match) {
  return {
    round: getRoundName(match),
    kyoku: match.kyoku,
    honba: match.honba,
    kyotaku: match.kyotaku,
    status: match.status,

    players: match.players.map(p => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      seat: p.seat,
      score: p.score,
      riichi: p.riichi,
      open: p.open
    })),

    lastHand: match.hands.length
      ? match.hands[match.hands.length - 1]
      : null,

    results: match.results,
    updatedAt: Date.now()
  };
}

// HOM.LEAGUE 4th Season
// Match Engine v2.1

import {
  RULES,
  calculateWin,
  calculateDraw
} from "./mahjong-engine.js";

import {normalizeObserved,isOpenMeld,winBlockReason} from "./observed-tiles.js?v=3";

export const WINDS = ["東", "南", "西", "北"];
export const RANK_POINTS = [50, 10, -10, -30];
export const RETURN_SCORE = 30000;

function clone(data) {
  return JSON.parse(JSON.stringify(data));
}

function assertPlaying(match) {
  if (match.status !== "playing") {
    throw new Error("試合は終了しています");
  }
}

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
    doraIndicators: [],

    players: players.map((player, i) => ({
      id: player.id || `player-${i + 1}`,
      name: player.name,
      teamId: player.teamId || "",
      initialSeat: i,
      seat: WINDS[i],
      score: RULES.initialScore,
      riichi: false,
      open: false,
      waits: [],
      furiten: "unknown",
      yakuStatus:"unknown",
      melds: []
    })),

    hands: [],
    results: [],
    undoHistory: [],
    startedAt: Date.now()
  };
}

// 操作履歴

function saveHistory(match) {
  const { undoHistory, ...state } = match;
  match.undoHistory.push(clone(state));
}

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

// 局情報

export function getRoundWind(match) {
  return match.kyoku < 4 ? "東" : "南";
}

export function getDealer(match) {
  return match.kyoku % 4;
}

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

// 自風更新

export function updateSeats(match) {
  const dealer = getDealer(match);

  match.players.forEach((player, i) => {
    player.seat = WINDS[(i - dealer + 4) % 4];
  });

  return match;
}

// 次局リセット

export function resetHandStates(match) {
  match.doraIndicators = [];

  match.players.forEach(player => {
    player.riichi = false;
    player.open = false;
    player.waits = []; player.furiten = "unknown"; player.yakuStatus="unknown";
    player.melds = [];
  });

  return match;
}

// ドラ表示牌設定

export function setDoraIndicators(match, indicators) {
  assertPlaying(match);

  if (
    !Array.isArray(indicators) ||
    indicators.length > 5 ||
    indicators.some(id =>
      typeof id !== "string" ||
      !/^(?:[1-9][mps]|[1-7]z)$/.test(id) ||
      indicators.filter(x => x === id).length > 4
    )
  ) {
    throw new Error("ドラ表示牌の指定が不正です");
  }

  saveHistory(match);

  match.doraIndicators = [...indicators];

  return match;
}

// 合計点数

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

// 立直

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
    player.waits = []; player.furiten = "unknown"; player.yakuStatus="unknown";
    player.score += RULES.riichiDeposit;
    match.kyotaku--;
  } else {
    player.riichi = true;
    if(Object.values(player.waits||{}).length)player.yakuStatus="yes";
    player.score -= RULES.riichiDeposit;
    match.kyotaku++;
  }

  return match;
}

// 副露

export function toggleOpen(match, index) {
  assertPlaying(match);
  assertPlayer(index);

  const player = match.players[index];

  if (player.riichi) {
    throw new Error("立直中は副露できません");
  }

  saveHistory(match);

  player.open = !player.open;
  player.waits = []; player.furiten = "unknown"; player.yakuStatus="unknown";
  if(!player.open)player.melds=Object.values(player.melds||{}).filter(g=>!isOpenMeld(g));

  return match;
}

// Confirmed spectator metadata; no concealed hand is transmitted or archived here.
export function setObservedTiles(match,index,info){
  assertPlaying(match);assertPlayer(index);
  const p=match.players[index],data=normalizeObserved(info);
  if(p.riichi&&data.waits.length)data.yakuStatus="yes";
  if(p.riichi&&data.melds.some(isOpenMeld))throw Error("立直中は暗槓以外の副露牌を登録できません");
  if(JSON.stringify(normalizeObserved({waits:p.waits,melds:p.melds,furiten:p.furiten,yakuStatus:p.yakuStatus}))===JSON.stringify(data))return match;
  saveHistory(match);p.waits=data.waits;p.furiten=data.furiten;p.melds=data.melds;p.yakuStatus=data.yakuStatus;if(data.melds.some(isOpenMeld))p.open=true;
  return match;
}

// 対局履歴

export function createHandRecord(match, result) {
  return {
    handNumber: match.handNumber,

    doraIndicators: Object.values(
      match.doraIndicators || {}
    ),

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
  const blocked=winBlockReason(player,method);if(blocked)throw Error(blocked);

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

  if (method === "ron") {
    changes[input.loser] =
      -(points.ron + points.honba);
  }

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

// 局進行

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

  if (match.kyoku >= 8) {
    return finishMatch(match);
  }

  match.handNumber++;

  updateSeats(match);
  resetHandStates(match);

  return match;
}

// 終局時の供託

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

// 順位点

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

// 終局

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

  if (
    next.kyoku !== match.kyoku ||
    next.honba !== match.honba
  ) {
    next.doraIndicators = [];
    next.players.forEach(p=>{p.waits=[];p.melds=[];p.furiten="unknown";p.yakuStatus="unknown";});
  }

  saveHistory(match);

  next.undoHistory = match.undoHistory;

  updateSeats(next);

  return next;
}

// LIVE・OBS送信

export function createLiveData(match) {
  return {
    round: getRoundName(match),
    kyoku: match.kyoku,
    honba: match.honba,
    kyotaku: match.kyotaku,
    status: match.status,

    doraIndicators: Object.values(
      match.doraIndicators || {}
    ),

    players: match.players.map(p => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      seat: p.seat,
      score: p.score,
      riichi: p.riichi,
      open: p.open,
      waits: match.status==="playing" ? Object.values(p.waits||{}) : [],
      furiten: match.status==="playing" && Object.values(p.waits||{}).length ? (p.furiten||"unknown") : "unknown",
      yakuStatus:match.status==="playing" && Object.values(p.waits||{}).length ? (p.yakuStatus||"unknown") : "unknown",
      melds: match.status==="playing" ? Object.values(p.melds||{}) : []
    })),

    lastHand: match.hands.length
      ? match.hands[match.hands.length - 1]
      : null,

    results: match.results,
    updatedAt: Date.now()
  };
}


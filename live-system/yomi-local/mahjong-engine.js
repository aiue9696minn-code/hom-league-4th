// HOM.LEAGUE 4th Season
// Mahjong Score Engine v1.0

export const RULES = Object.freeze({
  initialScore: 25000,
  riichiDeposit: 1000,
  honbaValue: 300,
  notenPenalty: 3000,
  kiriageMangan: true,
  kazoeYakuman: false,
  doubleYakuman: false
});

// 100点単位で切り上げ
function ceil100(value) {
  return Math.ceil(value / 100) * 100;
}

// 基本点計算
export function calculateBasePoints(
  han,
  fu,
  yakuman = 0
) {
  if (yakuman > 0) {
    return {
      base: 8000 * yakuman,
      limit: "役満"
    };
  }

  if (!Number.isInteger(han) || han < 1) {
    throw new Error("翻数が不正です");
  }

  if (han >= 11) {
    return { base: 6000, limit: "三倍満" };
  }

  if (han >= 8) {
    return { base: 4000, limit: "倍満" };
  }

  if (han >= 6) {
    return { base: 3000, limit: "跳満" };
  }

  if (han === 5) {
    return { base: 2000, limit: "満貫" };
  }

  const validFu = [
    20, 25, 30, 40, 50, 60,
    70, 80, 90, 100, 110
  ];

  if (!validFu.includes(fu)) {
    throw new Error("符が不正です");
  }

  const base = fu * Math.pow(2, han + 2);

  const kiriage =
    (han === 4 && fu === 30) ||
    (han === 3 && fu === 60);

  if (
    base >= 2000 ||
    (RULES.kiriageMangan && kiriage)
  ) {
    return { base: 2000, limit: "満貫" };
  }

  return { base, limit: "" };
}

// 和了点計算
export function calculateWin({
  han,
  fu,
  dealer = false,
  method = "ron",
  honba = 0,
  kyotaku = 0,
  yakuman = 0
}) {
  const { base, limit } =
    calculateBasePoints(han, fu, yakuman);

  const bonus = honba * RULES.honbaValue;
  const deposit = kyotaku * RULES.riichiDeposit;

  if (method === "ron") {
    const ron = ceil100(
      base * (dealer ? 6 : 4)
    );

    return {
      method,
      limit,
      ron,
      honba: bonus,
      kyotaku: deposit,
      total: ron + bonus + deposit
    };
  }

  if (method !== "tsumo") {
    throw new Error("和了方法が不正です");
  }

  const eachHonba = bonus / 3;

  if (dealer) {
    const each = ceil100(base * 2);

    return {
      method,
      limit,
      each,
      eachHonba,
      kyotaku: deposit,
      total: each * 3 + bonus + deposit
    };
  }

  const parent = ceil100(base * 2);
  const child = ceil100(base);

  return {
    method,
    limit,
    parent,
    child,
    eachHonba,
    kyotaku: deposit,
    total: parent + child * 2 + bonus + deposit
  };
}

// 流局時のノーテン罰符
export function calculateDraw(tenpai) {
  if (
    !Array.isArray(tenpai) ||
    tenpai.length !== 4 ||
    tenpai.some(v => typeof v !== "boolean")
  ) {
    throw new Error("聴牌情報が不正です");
  }

  const count = tenpai.filter(Boolean).length;

  if (count === 0 || count === 4) {
    return [0, 0, 0, 0];
  }

  return tenpai.map(value =>
    value
      ? RULES.notenPenalty / count
      : -RULES.notenPenalty / (4 - count)
  );
}


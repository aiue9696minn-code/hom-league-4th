
// HOM.LEAGUE 4th Season
// Yaku Engine v1.1

import {
  YAKU,
  YAKUMAN,
  EXCLUSIVE_GROUPS,
  YAKUMAN_EXCLUSIVE_GROUPS
} from "./yaku-data.js";

const WIND_IDS = {
  ton: "東",
  nan: "南",
  sha: "西",
  pei: "北"
};

// ====================
// 風牌の成立判定
// ====================

export function isWindYakuAvailable(
  id,
  roundWind,
  seatWind
) {
  if (id === "double_ton") {
    return roundWind === "東" &&
           seatWind === "東";
  }

  if (id === "double_nan") {
    return roundWind === "南" &&
           seatWind === "南";
  }

  const wind = WIND_IDS[id];

  if (!wind) return true;

  if (
    wind === roundWind &&
    wind === seatWind
  ) {
    return false;
  }

  return wind === roundWind ||
         wind === seatWind;
}

// ====================
// 通常役の選択可否
// ====================

export function isYakuAvailable(id, context) {
  const {
    open = false,
    riichi = false,
    method = "ron",
    roundWind = "東",
    seatWind = "東"
  } = context;

  const yaku = YAKU.find(y => y.id === id);

  if (!yaku) return false;

  if (open && yaku.open === 0) {
    return false;
  }

  if (
    ["riichi", "double_riichi", "ippatsu"]
      .includes(id) &&
    !riichi
  ) {
    return false;
  }

  if (
    ["tsumo", "haitei", "rinshan"].includes(id) &&
    method !== "tsumo"
  ) {
    return false;
  }

  if (
    ["houtei", "chankan"].includes(id) &&
    method !== "ron"
  ) {
    return false;
  }

  return isWindYakuAvailable(
    id,
    roundWind,
    seatWind
  );
}

// ====================
// 役満の基本成立条件
// ====================

export function isYakumanAvailable(id, context) {
  const yaku = YAKUMAN.find(y => y.id === id);

  if (!yaku) return false;

  if (context.open && yaku.closedOnly) {
    return false;
  }

  if (id === "tenhou") {
    return !context.open &&
           context.seatWind === "東" &&
           context.method === "tsumo" &&
           !context.riichi;
  }

  if (id === "chiihou") {
    return !context.open &&
           context.seatWind !== "東" &&
           context.method === "tsumo" &&
           !context.riichi;
  }

  return true;
}

// ====================
// 役満の複合判定
// ====================

export function getYakumanConflicts(
  id,
  selected = []
) {
  const conflicts = selected.filter(otherId => {

    if (otherId === id) return false;

    return YAKUMAN_EXCLUSIVE_GROUPS.some(
      group =>
        group.includes(id) &&
        group.includes(otherId)
    );

  });

  return [...new Set(conflicts)];
}

export function isYakumanCombinationAvailable(
  id,
  selected = [],
  context = {}
) {
  if (!isYakumanAvailable(id, context)) {
    return false;
  }

  return getYakumanConflicts(
    id,
    selected
  ).length === 0;
}

// ====================
// 役満の組み合わせ検証
// ====================

export function validateYakumanCombination(
  selected,
  context
) {
  const ids = [...new Set(selected)];

  ids.forEach(id => {
    if (!isYakumanAvailable(id, context)) {
      const name = YAKUMAN.find(
        y => y.id === id
      )?.name || id;

      throw new Error(
        `${name}は現在の条件では選択できません`
      );
    }

    const conflicts = getYakumanConflicts(
      id,
      ids
    );

    if (conflicts.length > 0) {
      const name = YAKUMAN.find(
        y => y.id === id
      )?.name || id;

      const conflictNames = conflicts.map(
        conflictId =>
          YAKUMAN.find(
            y => y.id === conflictId
          )?.name || conflictId
      );

      throw new Error(
        `${name}と${conflictNames.join("・")}は複合できません`
      );
    }
  });

  return ids;
}

// ====================
// 役満の選択・解除
// ====================

export function toggleYakuman(
  selected,
  id,
  context
) {
  // 選択済みの場合は解除

  if (selected.includes(id)) {
    return selected.filter(y => y !== id);
  }

  // 新しい組み合わせを検証

  const next = [...selected, id];

  return validateYakumanCombination(
    next,
    context
  );
}

// ====================
// 通常役の選択・解除
// ====================

export function toggleYaku(
  selected,
  id,
  context
) {
  if (selected.includes(id)) {
    return selected.filter(y => y !== id);
  }

  if (!isYakuAvailable(id, context)) {
    throw new Error("選択できない役です");
  }

  let next = [...selected];

  EXCLUSIVE_GROUPS.forEach(group => {
    if (group.includes(id)) {
      next = next.filter(
        y => !group.includes(y)
      );
    }
  });

  next.push(id);

  return next;
}

// ====================
// 立直・門前ツモの自動追加
// ====================

export function normalizeYaku(
  selected,
  context
) {
  let next = [...new Set(selected)];

  if (context.riichi && !context.open) {
    if (!next.includes("double_riichi")) {
      next.push("riichi");
    } else {
      next = next.filter(y => y !== "riichi");
    }
  }

  if (
    context.method === "tsumo" &&
    !context.open
  ) {
    next.push("tsumo");
  }

  next = [...new Set(next)];

  return next.filter(id =>
    isYakuAvailable(id, context)
  );
}

// ====================
// ドラ入力の確認
// ====================

function validateDora(value) {
  const number = Number(value);

  if (
    !Number.isInteger(number) ||
    number < 0
  ) {
    throw new Error("ドラの枚数が不正です");
  }

  return number;
}

// ====================
// 符数の決定
// ====================

export function resolveFu(
  selected,
  context,
  manualFu
) {
  if (selected.includes("chiitoitsu")) {
    return 25;
  }

  if (
    selected.includes("pinfu") &&
    context.method === "tsumo"
  ) {
    return 20;
  }

  if (
    selected.includes("pinfu") &&
    context.method === "ron"
  ) {
    return 30;
  }

  const fu = Number(manualFu);

  const validFu = [
    20, 25, 30, 40, 50, 60,
    70, 80, 90, 100, 110
  ];

  if (!validFu.includes(fu)) {
    throw new Error("符数が不正です");
  }

  if (fu === 20 || fu === 25) {
    throw new Error(
      "選択した役と符数が一致しません"
    );
  }

  return fu;
}

// ====================
// 翻数・符数の集計
// ====================

export function calculateYaku(input, context) {
  const selected = normalizeYaku(
    input.selected || [],
    context
  );

  const yakumanIds = [
    ...new Set(input.yakuman || [])
  ];

  // ====================
  // 役満処理
  // ====================

  if (yakumanIds.length > 0) {

    const validYakuman =
      validateYakumanCombination(
        yakumanIds,
        context
      );

    return {
      han: 0,
      fu: 0,

      // 異なる役満の数を倍率に使用
      yakuman: validYakuman.length,

      yaku: validYakuman.map(id => {
        const y = YAKUMAN.find(
          item => item.id === id
        );

        return {
          id: y.id,
          name: y.name,
          yakuman: true
        };
      }),

      dora: 0,
      aka: 0,
      ura: 0,
      yakuHan: 0,
      doraHan: 0
    };
  }

  // ====================
  // 通常役の重複確認
  // ====================

  EXCLUSIVE_GROUPS.forEach(group => {
    const count = selected.filter(
      id => group.includes(id)
    ).length;

    if (count > 1) {
      throw new Error(
        "重複している役があります"
      );
    }
  });

  // 通常役の翻数集計

  const details = selected.map(id => {
    const yaku = YAKU.find(y => y.id === id);

    return {
      id: yaku.id,
      name: yaku.name,
      han: context.open
        ? yaku.open
        : yaku.closed
    };
  });

  const yakuHan = details.reduce(
    (sum, yaku) => sum + yaku.han,
    0
  );

  // ドラのみの和了は禁止

  if (yakuHan === 0) {
    throw new Error("和了役がありません");
  }

  const dora = validateDora(input.dora ?? 0);
  const aka = validateDora(input.aka ?? 0);

  const ura = context.riichi && !context.open
    ? validateDora(input.ura ?? 0)
    : 0;

  const doraHan = dora + aka + ura;
  const han = yakuHan + doraHan;

  // 満貫確定以上は符計算不要

  const fu = han >= 5
    ? 0
    : resolveFu(
        selected,
        context,
        input.fu
      );

  return {
    han,
    fu,
    yakuman: 0,
    yaku: details,
    dora,
    aka,
    ura,
    yakuHan,
    doraHan
  };
}

// ====================
// 通常役ボタン表示用データ
// ====================

export function getYakuButtons(context) {
  return YAKU.map(yaku => ({
    id: yaku.id,
    name: yaku.name,
    han: context.open
      ? yaku.open
      : yaku.closed,
    available: isYakuAvailable(
      yaku.id,
      context
    )
  }));
}

// ====================
// 役満ボタン表示用データ
// ====================

export function getYakumanButtons(
  context,
  selected = []
) {
  return YAKUMAN.map(yaku => {

    const active = selected.includes(yaku.id);

    const conflicts = getYakumanConflicts(
      yaku.id,
      selected
    );

    const baseAvailable = isYakumanAvailable(
      yaku.id,
      context
    );

    const available =
      baseAvailable &&
      conflicts.length === 0;

    return {
      id: yaku.id,
      name: yaku.name,
      active,
      available,
      baseAvailable,
      conflicts,

      conflictNames: conflicts.map(id =>
        YAKUMAN.find(y => y.id === id)?.name || id
      ),

      disabledReason: !baseAvailable
        ? "成立条件を満たしていません"
        : conflicts.length > 0
          ? "選択中の役満と複合できません"
          : ""
    };

  });
}

// HOM.LEAGUE - Yaku Display v1.1

import {
  YAKU,
  YAKUMAN
} from "./yaku-data.js";

const definitions = [...YAKU, ...YAKUMAN];

const byId = new Map(
  definitions.map(y => [y.id, y])
);

const byName = new Map(
  definitions.map(y => [y.name, y])
);

// 役牌の表示順

const HONOR = [
  "double_ton",
  "ton",
  "double_nan",
  "nan",
  "sha",
  "pei",
  "haku",
  "hatsu",
  "chun"
];

// HOM.LEAGUEの読み上げ順。残りは飜数降順、ドラは末尾。
const FIRST = new Map(["riichi","double_riichi","ippatsu","haitei","houtei","tsumo","tanyao",...HONOR,"pinfu","sanshoku","sanshoku_doukou","honitsu","chinitsu"].map((id,i)=>[id,i]));

// 同じ飜数の場合の表示順

const NORMAL_ORDER = [

  "tanyao",
  "iipeikou",

  ...HONOR,

  "rinshan",
  "chankan",
  "haitei",
  "houtei",

  "chiitoitsu",
  "toitoi",
  "sanankou",
  "sankantsu",
  "sanshoku_doukou",
  "shousangen",
  "honroutou",

  "chanta",
  "junchan",
  "sanshoku",
  "ittsu",

  "ryanpeikou",
  "honitsu",
  "chinitsu"

];

const normalIndex = new Map(
  NORMAL_ORDER.map((id, i) => [id, i])
);

// 配信用の短縮表記

const LABELS = {
  tsumo: "ツモ",
  chanta: "チャンタ",
  junchan: "純チャン",
  sanshoku: "三色"
};

// データの整形

function normalize(entry, index) {

  const obj = typeof entry === "string"
    ? { name: entry }
    : entry;

  if (!obj) return null;

  const def =
    byId.get(obj.id) ||
    byName.get(obj.name) ||
    byId.get(obj.name);

  const aliases = {"ツモ":"tsumo","三色":"sanshoku","純チャン":"junchan","チャンタ":"chanta","タンヤオ":"tanyao","ホンイツ":"honitsu","チンイツ":"chinitsu"};
  const id = obj.id || def?.id || aliases[obj.name] || "";

  const name =
    LABELS[id] ||
    def?.name ||
    obj.name;

  if (!name) return null;

  const han = Number(
    obj.han ?? def?.closed ?? byId.get(id)?.closed ?? 0
  );

  return {
    id,
    name,
    han: Number.isFinite(han) ? han : 0,
    index
  };

}

// ダブ東・ダブ南は役牌としてまとめる

function sortHan(y) {

  return HONOR.includes(y.id)
    ? 1
    : y.han;

}

// 並び替え

function compare(a, b) {

  const aFirst = FIRST.get(a.id) ?? 99;
  const bFirst = FIRST.get(b.id) ?? 99;

  if (aFirst !== bFirst) {

    return aFirst - bFirst;

  }

  if (aFirst !== 99) {

    return a.index - b.index;

  }

  return sortHan(b) - sortHan(a) ||

    (normalIndex.get(a.id) ?? 999) -
    (normalIndex.get(b.id) ?? 999) ||

    a.index - b.index;

}

// チャンタ・純チャンと三色をまとめる

function groupSanshoku(roles) {

  const chantaIndex = roles.findIndex(
    y => y.id === "chanta" ||
         y.id === "junchan"
  );

  const sanshokuIndex = roles.findIndex(
    y => y.id === "sanshoku"
  );

  if (chantaIndex < 0 || sanshokuIndex < 0) {

    return;

  }

  const [chanta] = roles.splice(
    chantaIndex,
    1
  );

  const insertAt = roles.findIndex(
    y => y.id === "sanshoku"
  );

  roles.splice(insertAt, 0, chanta);

}

// 表示用の役一覧

export function getDisplayYakuNames(result) {

  const roles = Object.values(
    result?.yaku || {}
  )
    .map(normalize)
    .filter(Boolean);

  // 役満は従来の順番を維持

  if (Number(result?.yakuman) > 0) {

    return roles.map(y => y.name);

  }

  // 通常役

  roles.sort(compare);

  groupSanshoku(roles);

  const names = roles.map(
    y => y.name
  );

  // ドラは最後に表示

  for (const [key, name] of [

    ["dora", "ドラ"],
    ["aka", "赤ドラ"],
    ["ura", "裏ドラ"]

  ]) {

    if (Number(result?.[key]) > 0) {

      names.push(
        name + result[key]
      );

    }

  }

  return names;

}


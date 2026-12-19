// HOM.LEAGUE 4th Season
// Mahjong Tiles v3.0

const KANJI = [
  "一","二","三","四","五",
  "六","七","八","九"
];

const HONORS = [
  "東","南","西","北","白","發","中"
];

const SUITS = {
  m: "萬",
  p: "筒",
  s: "索"
};

// 字牌の画像ファイル

const HONOR_FILES = [
  "p_ji_e_1.gif",
  "p_ji_s_1.gif",
  "p_ji_w_1.gif",
  "p_ji_n_1.gif",
  "p_no_1.gif",
  "p_ji_h_1.gif",
  "p_ji_c_1.gif"
];

// ====================
// 全34種類の牌データ
// ====================

export const TILES = [

  ...["m", "p", "s"].flatMap(suit =>

    Array.from({ length: 9 }, (_, i) => ({
      id: (i + 1) + suit,
      suit,
      number: i + 1,
      name: KANJI[i] + SUITS[suit]
    }))

  ),

  ...HONORS.map((name, i) => ({
    id: (i + 1) + "z",
    suit: "z",
    number: i + 1,
    name
  }))

];

// ====================
// 牌情報の取得
// ====================

export function getTile(id) {

  const tile = TILES.find(
    t => t.id === id
  );

  if (!tile) {
    throw new Error("不正な牌です：" + id);
  }

  return tile;
}

// ====================
// ドラ表示牌の変換
// ====================

export function indicatorToDora(id) {

  const {
    suit,
    number
  } = getTile(id);

  // 萬子・筒子・索子
  // 9の次は1

  if (suit !== "z") {
    return (number % 9 + 1) + suit;
  }

  // 風牌
  // 東 → 南 → 西 → 北 → 東

  if (number <= 4) {
    return (number % 4 + 1) + "z";
  }

  // 三元牌
  // 白 → 發 → 中 → 白

  return (
    number === 7
      ? 5
      : number + 1
  ) + "z";
}

// ====================
// 牌画像のファイル名
// ====================

export function tileImageURL(id) {

  const {
    suit,
    number
  } = getTile(id);

  const filename = suit === "z"

    ? HONOR_FILES[number - 1]

    : `p_${suit}s${number}_1.gif`;

  return new URL(
    "./tiles/" + filename,
    import.meta.url
  ).href;

}

// ====================
// 牌画像の生成
// ====================

export function createTile(id, width = 48) {

  const tile = getTile(id);

  const img =
    document.createElement("img");

  img.className = "mahjong-tile";

  img.src = tileImageURL(id);

  img.alt = tile.name;
  img.title = tile.name;

  img.draggable = false;

  img.style.width = width + "px";
  img.style.height = "auto";

  return img;
}

// ====================
// 複数牌の生成
// ====================

export function createTiles(ids, width = 48) {

  return ids.map(
    id => createTile(id, width)
  );

}

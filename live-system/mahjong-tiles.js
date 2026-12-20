// HOM.LEAGUE 4th Season
// Mahjong Tiles v4.0

const KANJI = [
  "一", "二", "三", "四", "五",
  "六", "七", "八", "九"
];

const HONORS = [
  "東", "南", "西", "北",
  "白", "發", "中"
];

const SUITS = {
  m: "萬",
  p: "筒",
  s: "索"
};

// 数牌の画像ファイル名

const SUIT_FILES = {
  m: [
    "Man1.png",
    "Man2.png",
    "Man3.webp",
    "Man4.webp",
    "Man5.webp",
    "Man6.webp",
    "Man7.webp",
    "Man8.webp",
    "Man9.webp"
  ],

  p: [
    "Pin1.webp",
    "Pin2.webp",
    "Pin3.webp",
    "Pin4.webp",
    "Pin5.webp",
    "Pin6.webp",
    "Pin7.png",
    "Pin8.png",
    "Pin9.png"
  ],

  s: [
    "Sou1.png",
    "Sou2.webp",
    "Sou3.webp",
    "Sou4.webp",
    "Sou5.webp",
    "Sou6.webp",
    "Sou7.webp",
    "Sou8.webp",
    "Sou9.webp"
  ]
};

// 字牌の画像ファイル名

const HONOR_FILES = [
  "Ton.webp",
  "Nan.png",
  "Shaa.png",
  "Pei.webp",
  "Haku.png",
  "Hatsu.png",
  "Chun.png"
];

// 全34種類の牌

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

// 牌情報の取得

export function getTile(id) {

  const tile = TILES.find(
    t => t.id === id
  );

  if (!tile) {
    throw new Error("不正な牌です：" + id);
  }

  return tile;
}

// ドラ表示牌の変換

export function indicatorToDora(id) {

  const {
    suit,
    number
  } = getTile(id);

  if (suit !== "z") {
    return (number % 9 + 1) + suit;
  }

  if (number <= 4) {
    return (number % 4 + 1) + "z";
  }

  return (
    number === 7
      ? 5
      : number + 1
  ) + "z";

}

// 画像URLの取得

export function tileImageURL(id) {

  const {
    suit,
    number
  } = getTile(id);

  const filename = suit === "z"

    ? HONOR_FILES[number - 1]

    : SUIT_FILES[suit][number - 1];

  return new URL(
    "./tiles-v2/" + filename,
    import.meta.url
  ).href;

}

// 牌画像の生成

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
  img.style.objectFit = "contain";

  return img;

}

// 複数牌の生成

export function createTiles(ids, width = 48) {

  return ids.map(
    id => createTile(id, width)
  );

}

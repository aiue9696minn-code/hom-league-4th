import {vectorTileURL} from "./tile-art-vector.js?v=1";
// HOM.LEAGUE 4th Season
// Mahjong Tiles v4.1

const KANJI = [
  "一", "二", "三", "四", "五",
  "六", "七", "八", "九"
];

const HONORS = [
  "東", "南", "西", "北", "白", "發", "中"
];

const SUITS = {
  m: "萬",
  p: "筒",
  s: "索"
};

const SUIT_PREFIX = {
  m: "Man",
  p: "Pin",
  s: "Sou"
};

const HONOR_FILES = [
  "Ton.png",
  "Nan.png",
  "Shaa.png",
  "Pei.png",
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

// 牌情報取得

export function getTile(id) {

  const red=typeof id==="string"&&/^0[mps]$/.test(id);
  const tile = TILES.find(t => t.id === (red?"5"+id[1]:id));

  if (!tile) {
    throw new Error("不正な牌です：" + id);
  }

  return red?{...tile,id,name:"赤"+tile.name}:tile;
}

// ドラ表示牌からドラへ変換

export function indicatorToDora(id) {

  const { suit, number } = getTile(id);

  if (suit !== "z") {
    return (number % 9 + 1) + suit;
  }

  if (number <= 4) {
    return (number % 4 + 1) + "z";
  }

  return (number === 7 ? 5 : number + 1) + "z";
}

// 画像URL

export function tileImageURL(id) {
  if ((typeof location==="undefined"||new URLSearchParams(location.search).get("tileart")!=="classic")) {
    const vector=vectorTileURL(id);if(vector)return vector;
  }

  const { suit, number } = getTile(id);

  const filename = suit === "z"

    ? HONOR_FILES[number - 1]

    : SUIT_PREFIX[suit] + number + (/^0[mps]$/.test(id)?"-Dora":"") + ".png";

  return new URL(
    "./tiles-v2/" + filename,
    import.meta.url
  ).href;

}

// 牌画像生成

export function createTile(id, width = 48) {

  const tile = getTile(id);

  const img = document.createElement("img");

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

// 複数牌生成

export function createTiles(ids, width = 48) {

  return ids.map(
    id => createTile(id, width)
  );

}


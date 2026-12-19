// HOM.LEAGUE - Historical Player Master v1.0
// 1〜3期の確定選手データ（59名）
// H001〜H059は固定。改名・移籍・復帰時も変更しない。
// 4期選手との紐付けは名簿確定後に実施。

export const HISTORICAL_PLAYERS = [
  { id: "H001", name: "39人ニキ", seasons: [1,2,3], aliases: [] },
  { id: "H002", name: "こばちそ", seasons: [1,2,3], aliases: ["みこ八"] },
  { id: "H003", name: "爆炎の炎", seasons: [1,2,3], aliases: [] },
  { id: "H004", name: "Delth", seasons: [1,2,3], aliases: [] },
  { id: "H005", name: "MOB3373", seasons: [1,2,3], aliases: [] },
  { id: "H006", name: "とらとらっぴー", seasons: [1,2,3], aliases: [] },
  { id: "H007", name: "MT2132", seasons: [1,2,3], aliases: [] },
  { id: "H008", name: "藤田あおい", seasons: [1,2,3], aliases: [] },
  { id: "H009", name: "形式テンパイ", seasons: [1,2,3], aliases: [] },

  { id: "H010", name: "はるyoshi", seasons: [1,2], aliases: [] },
  { id: "H011", name: "東雲輝士", seasons: [1,2], aliases: [] },
  { id: "H012", name: "射命丸妖夢", seasons: [1,2], aliases: [] },
  { id: "H013", name: "sakura~knights", seasons: [1,2], aliases: [] },
  { id: "H014", name: "Ogibo", seasons: [1,2], aliases: [] },
  { id: "H015", name: "アンダー山本", seasons: [1,2], aliases: [] },
  { id: "H016", name: "pariparinko", seasons: [1,2], aliases: [] },
  { id: "H017", name: "和林武", seasons: [1,2], aliases: [] },
  { id: "H018", name: "ダストーー", seasons: [1,2], aliases: [] },
  { id: "H019", name: "Oh茶", seasons: [1,2], aliases: ["oh茶"] },
  { id: "H020", name: "いわとび1", seasons: [1,2], aliases: [] },
  { id: "H021", name: "睡産", seasons: [1,2], aliases: [] },
  { id: "H022", name: "望月外道城", seasons: [1,2], aliases: [] },
  { id: "H023", name: "uno2jyo", seasons: [1,2], aliases: [] },

  { id: "H024", name: "＠あかねん。", seasons: [2,3], aliases: ["@あかねん。"] },
  { id: "H025", name: "くれそー", seasons: [2,3], aliases: [] },
  { id: "H026", name: "はるのしん", seasons: [2,3], aliases: ["はるはる0321"] },
  { id: "H027", name: "sanukii7", seasons: [2,3], aliases: ["sanuki7"] },
  { id: "H028", name: "偏屈な向日葵", seasons: [2,3], aliases: [] },

  { id: "H029", name: "レゾギガス", seasons: [1], aliases: ["tinkoyummy"] },
  { id: "H030", name: "右柳", seasons: [1], aliases: [] },
  { id: "H031", name: "unahirumeshi", seasons: [1], aliases: [] },
  { id: "H032", name: "傾奇マイカー珍", seasons: [1], aliases: [] },
  { id: "H033", name: "小境", seasons: [1], aliases: [] },
  { id: "H034", name: "Luckyj", seasons: [1], aliases: [] },
  { id: "H035", name: "nrtayn", seasons: [1], aliases: [] },
  { id: "H036", name: "10ピン実装希望", seasons: [1], aliases: [] },
  { id: "H037", name: "テツノカシラ", seasons: [1], aliases: [] },

  { id: "H038", name: "井上財閥", seasons: [2], aliases: [] },
  { id: "H039", name: "Twin_twin", seasons: [2], aliases: [] },
  { id: "H040", name: "いぬわらび様", seasons: [2], aliases: [] },
  { id: "H041", name: "みらやん", seasons: [2], aliases: [] },

  { id: "H042", name: "裏目ノプロ", seasons: [3], aliases: [] },
  { id: "H043", name: "ヒイラギでぇん", seasons: [3], aliases: [] },
  { id: "H044", name: "ゴマ油。", seasons: [3], aliases: [] },
  { id: "H045", name: "ただのはやし", seasons: [3], aliases: [] },
  { id: "H046", name: "nemuneko309", seasons: [3], aliases: [] },
  { id: "H047", name: "秋ノ空蝉", seasons: [3], aliases: [] },
  { id: "H048", name: "ピノット麻雀", seasons: [3], aliases: [] },
  { id: "H049", name: "人亜目", seasons: [3], aliases: [] },
  { id: "H050", name: "_ryz7", seasons: [3], aliases: [] },
  { id: "H051", name: "Kuromin", seasons: [3], aliases: [] },
  { id: "H052", name: "かっくんtv3", seasons: [3], aliases: [] },
  { id: "H053", name: "食用ピーナッツ", seasons: [3], aliases: [] },
  { id: "H054", name: "櫟木T", seasons: [3], aliases: [] },
  { id: "H055", name: "nagiまろん", seasons: [3], aliases: [] },
  { id: "H056", name: "Waaaataa", seasons: [3], aliases: [] },
  { id: "H057", name: "Mr四着回避", seasons: [3], aliases: [] },
  { id: "H058", name: "セシリア＠25", seasons: [3], aliases: ["セシリア@25"] },
  { id: "H059", name: "ジョンジョン9", seasons: [3], aliases: [] }
];

// ====================
// 選手ID・選手名の検索用データ
// ====================

const playersById = new Map(
  HISTORICAL_PLAYERS.map(player => [player.id, player])
);

const playersByName = new Map();

for (const player of HISTORICAL_PLAYERS) {

  for (const name of [player.name, ...player.aliases]) {

    if (playersByName.has(name)) {
      throw new Error(
        "歴代選手名が重複しています：" + name
      );
    }

    playersByName.set(name, player);

  }

}

// ====================
// 歴代選手IDから取得
// ====================

export function getHistoricalPlayerById(id) {

  return playersById.get(id) ?? null;

}

// ====================
// 選手名・旧選手名から取得
// ====================

export function getHistoricalPlayerByName(
  name,
  season = null
) {

  if (typeof name !== "string") {
    return null;
  }

  const player = playersByName.get(
    name.trim()
  );

  if (!player) {
    return null;
  }

  if (
    season !== null &&
    !player.seasons.includes(season)
  ) {
    return null;
  }

  return player;

}

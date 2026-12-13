// HOM.LEAGUE 4th Season
// Yaku Database v1.1

export const YAKU = [

  // 1翻役
  { id: "riichi", name: "立直", closed: 1, open: 0 },
  { id: "ippatsu", name: "一発", closed: 1, open: 0 },
  { id: "tsumo", name: "門前清自摸和", closed: 1, open: 0 },
  { id: "pinfu", name: "平和", closed: 1, open: 0 },
  { id: "tanyao", name: "断么九", closed: 1, open: 1 },
  { id: "iipeikou", name: "一盃口", closed: 1, open: 0 },
  { id: "haku", name: "白", closed: 1, open: 1 },
  { id: "hatsu", name: "發", closed: 1, open: 1 },
  { id: "chun", name: "中", closed: 1, open: 1 },
  { id: "ton", name: "東", closed: 1, open: 1 },
  { id: "nan", name: "南", closed: 1, open: 1 },
  { id: "sha", name: "西", closed: 1, open: 1 },
  { id: "pei", name: "北", closed: 1, open: 1 },
  { id: "rinshan", name: "嶺上開花", closed: 1, open: 1 },
  { id: "chankan", name: "槍槓", closed: 1, open: 1 },
  { id: "haitei", name: "ハイテイ", closed: 1, open: 1 },
  { id: "houtei", name: "ホウテイ", closed: 1, open: 1 },

  // 2翻役
  { id: "double_riichi", name: "ダブル立直", closed: 2, open: 0 },
  { id: "double_ton", name: "ダブ東", closed: 2, open: 2 },
  { id: "double_nan", name: "ダブ南", closed: 2, open: 2 },
  { id: "chiitoitsu", name: "七対子", closed: 2, open: 0 },
  { id: "toitoi", name: "対々和", closed: 2, open: 2 },
  { id: "sanankou", name: "三暗刻", closed: 2, open: 2 },
  { id: "sankantsu", name: "三槓子", closed: 2, open: 2 },
  { id: "sanshoku_doukou", name: "三色同刻", closed: 2, open: 2 },
  { id: "shousangen", name: "小三元", closed: 2, open: 2 },
  { id: "honroutou", name: "混老頭", closed: 2, open: 2 },
  { id: "sanshoku", name: "三色同順", closed: 2, open: 1 },
  { id: "ittsu", name: "一気通貫", closed: 2, open: 1 },
  { id: "chanta", name: "混全帯么九", closed: 2, open: 1 },

  // 3翻役
  { id: "ryanpeikou", name: "二盃口", closed: 3, open: 0 },
  { id: "junchan", name: "純全帯么九", closed: 3, open: 2 },
  { id: "honitsu", name: "混一色", closed: 3, open: 2 },

  // 6翻役
  { id: "chinitsu", name: "清一色", closed: 6, open: 5 }

];

// 役満
export const YAKUMAN = [
  { id: "kokushi", name: "国士無双", closedOnly: true },
  { id: "suuankou", name: "四暗刻", closedOnly: true },
  { id: "daisangen", name: "大三元", closedOnly: false },
  { id: "shousuushii", name: "小四喜", closedOnly: false },
  { id: "daisuushii", name: "大四喜", closedOnly: false },
  { id: "tsuuiisou", name: "字一色", closedOnly: false },
  { id: "chinroutou", name: "清老頭", closedOnly: false },
  { id: "ryuuiisou", name: "緑一色", closedOnly: false },
  { id: "chuuren", name: "九蓮宝燈", closedOnly: true },
  { id: "suukantsu", name: "四槓子", closedOnly: false },
  { id: "tenhou", name: "天和", closedOnly: true },
  { id: "chiihou", name: "地和", closedOnly: true }
];

// 同時選択できない役
export const EXCLUSIVE_GROUPS = [
  ["riichi", "double_riichi"],
  ["iipeikou", "ryanpeikou"],
  ["chanta", "junchan", "honroutou"],
  ["honitsu", "chinitsu"],
  ["haitei", "houtei", "rinshan", "chankan"],
  ["chiitoitsu", "toitoi"],
  ["ton", "double_ton"],
  ["nan", "double_nan"]
];

// ドラの種類
export const DORA_TYPES = [
  { id: "dora", name: "ドラ" },
  { id: "aka", name: "赤ドラ" },
  { id: "ura", name: "裏ドラ" }
];

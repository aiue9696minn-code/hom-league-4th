// Master Data v1.0
// HOM.LEAGUE 4th Season
// Initial roster based on 3rd Season

export const MASTER_VERSION = "1.0";

// ========================================
// チーム初期データ
// ========================================

export const INITIAL_TEAMS = [
  {
    id: "T001",
    name: "ツキMAKURI",
    color: "#AD00FF",
    logo: "",
    active: true,
    order: 1
  },
  {
    id: "T002",
    name: "ストラスギア",
    color: "#0038FF",
    logo: "",
    active: true,
    order: 2
  },
  {
    id: "T003",
    name: "絆",
    color: "#007E66",
    logo: "",
    active: true,
    order: 3
  },
  {
    id: "T004",
    name: "Resurge",
    color: "#FFC519",
    logo: "",
    active: true,
    order: 4
  },
  {
    id: "T005",
    name: "Mavericks",
    color: "#D9D9D9",
    logo: "",
    active: true,
    order: 5
  },
  {
    id: "T006",
    name: "The Unstoppables",
    color: "#FF3131",
    logo: "",
    active: true,
    order: 6
  },
  {
    id: "T007",
    name: "Undefeated Victors",
    color: "#8497FE",
    logo: "",
    active: true,
    order: 7
  },
  {
    id: "T008",
    name: "ブライト・イグニッション",
    color: "#FF741F",
    logo: "",
    active: true,
    order: 8
  }
];

// ========================================
// 選手初期データ
// ========================================

export const INITIAL_PLAYERS = [
  // ツキMAKURI
  {
    id: "P001",
    name: "裏目ノプロ",
    teamId: "T001",
    active: true
  },
  {
    id: "P002",
    name: "ヒイラギでぇん",
    teamId: "T001",
    active: true
  },
  {
    id: "P003",
    name: "ゴマ油。",
    teamId: "T001",
    active: true
  },
  {
    id: "P004",
    name: "＠あかねん。",
    teamId: "T001",
    active: true
  },

  // ストラスギア
  {
    id: "P005",
    name: "偏屈な向日葵",
    teamId: "T002",
    active: true
  },
  {
    id: "P006",
    name: "ただのはやし",
    teamId: "T002",
    active: true
  },
  {
    id: "P007",
    name: "sanuki7",
    teamId: "T002",
    active: true
  },
  {
    id: "P008",
    name: "nemuneko309",
    teamId: "T002",
    active: true
  },

  // 絆
  {
    id: "P009",
    name: "秋ノ空蝉",
    teamId: "T003",
    active: true
  },
  {
    id: "P010",
    name: "ピノット麻雀",
    teamId: "T003",
    active: true
  },
  {
    id: "P011",
    name: "人亜目",
    teamId: "T003",
    active: true
  },
  {
    id: "P012",
    name: "_ryz7",
    teamId: "T003",
    active: true
  },

  // Resurge
  {
    id: "P013",
    name: "形式テンパイ",
    teamId: "T004",
    active: true
  },
  {
    id: "P014",
    name: "こばちそ",
    teamId: "T004",
    active: true
  },
  {
    id: "P015",
    name: "Kuromin",
    teamId: "T004",
    active: true
  },
  {
    id: "P016",
    name: "かっくんtv3",
    teamId: "T004",
    active: true
  },

  // Mavericks
  {
    id: "P017",
    name: "はるのしん",
    teamId: "T005",
    active: true
  },
  {
    id: "P018",
    name: "39人ニキ",
    teamId: "T005",
    active: true
  },
  {
    id: "P019",
    name: "食用ピーナッツ",
    teamId: "T005",
    active: true
  },
  {
    id: "P020",
    name: "櫟木T",
    teamId: "T005",
    active: true
  },

  // The Unstoppables
  {
    id: "P021",
    name: "くれそー",
    teamId: "T006",
    active: true
  },
  {
    id: "P022",
    name: "爆炎の炎",
    teamId: "T006",
    active: true
  },
  {
    id: "P023",
    name: "nagiまろん",
    teamId: "T006",
    active: true
  },
  {
    id: "P024",
    name: "Waaaataa",
    teamId: "T006",
    active: true
  },

  // Undefeated Victors
  {
    id: "P025",
    name: "藤田あおい",
    teamId: "T007",
    active: true
  },
  {
    id: "P026",
    name: "Mr四着回避",
    teamId: "T007",
    active: true
  },
  {
    id: "P027",
    name: "Delth",
    teamId: "T007",
    active: true
  },
  {
    id: "P028",
    name: "MOB3373",
    teamId: "T007",
    active: true
  },

  // ブライト・イグニッション
  {
    id: "P029",
    name: "とらとらっぴー",
    teamId: "T008",
    active: true
  },
  {
    id: "P030",
    name: "MT2132",
    teamId: "T008",
    active: true
  },
  {
    id: "P031",
    name: "セシリア＠25",
    teamId: "T008",
    active: true
  },
  {
    id: "P032",
    name: "ジョンジョン9",
    teamId: "T008",
    active: true
  }
];

// ========================================
// 初期データ生成
// ========================================

export function createInitialTeams() {
  return Object.fromEntries(
    INITIAL_TEAMS.map(team => [
      team.id,
      { ...team }
    ])
  );
}

export function createInitialPlayers() {
  return Object.fromEntries(
    INITIAL_PLAYERS.map(player => [
      player.id,
      { ...player }
    ])
  );
}

export function createInitialMasterData() {
  return {
    teams: createInitialTeams(),
    players: createInitialPlayers()
  };
}

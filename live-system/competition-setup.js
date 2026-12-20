// HOM.LEAGUE - Competition Setup v1.0

const $ = id => document.getElementById(id);

let currentTable = "A";
let testId = "";
let testIdKey = "";
let initialized = false;

export function buildCompetition({
  season,
  stage,
  matchNumber,
  table,
  practiceId
}) {

  const s = Number(season);

  if (!Number.isInteger(s) || s < 1 || s > 99) {
    throw new Error(
      "シーズン番号を1～99で入力してください"
    );
  }

  if (!["test", "regular", "final"].includes(stage)) {
    throw new Error("ステージを選択してください");
  }

  if (!["A", "B"].includes(table)) {
    throw new Error("使用卓が不正です");
  }

  // テスト対局

  if (stage === "test") {

    if (
      !practiceId ||
      !/^TEST-[A-Za-z0-9_-]+$/.test(practiceId)
    ) {
      throw new Error("テスト試合IDが不正です");
    }

    return {
      matchId: practiceId,
      season: s,
      stage: "test",
      matchNumber: null,
      official: false
    };

  }

  // 公式対局

  const n = Number(matchNumber);

  const limit = s === 3
    ? (stage === "final" ? 16 : 112)
    : 999;

  if (!Number.isInteger(n) || n < 1 || n > limit) {

    throw new Error(
      `試合番号を1～${limit}で入力してください`
    );

  }

  return {
    matchId: `S${s}-${stage.toUpperCase()}-${String(n).padStart(2, "0")}`,
    season: s,
    stage,
    matchNumber: n,
    official: true
  };

}

// テスト試合IDの生成

function generateTestId(season, table) {

  const key = `${season}-${table}`;

  if (!testId || testIdKey !== key) {

    testId =
      `TEST-S${season}-${table}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    testIdKey = key;

  }

  return testId;

}

// 試合設定の読み込み

export function readCompetitionSetup(
  table = currentTable
) {

  const season = $("competition-season").value;
  const stage = $("competition-stage").value;

  const competition = buildCompetition({

    season,

    stage,

    matchNumber: $("competition-number").value,

    table,

    practiceId: stage === "test"
      ? generateTestId(Number(season), table)
      : null

  });

  $("match-id").value = competition.matchId;

  return competition;

}

// 試合設定画面の更新

function updatePreview() {

  const season = Number(
    $("competition-season").value
  );

  const stage = $("competition-stage").value;

  const number = $("competition-number");

  const test = stage === "test";

  $("competition-number-field").hidden = test;

  number.disabled = test;

  number.max = season === 3
    ? (stage === "final" ? 16 : 112)
    : 999;

  $("competition-mode-note").textContent = test
    ? "テスト対局：公式成績には集計されません。"
    : "公式対局：終局記録が自動集計の対象になります。";

  try {

    readCompetitionSetup();

    $("competition-error").textContent = "";

  } catch (error) {

    $("match-id").value = "";

    $("competition-error").textContent =
      error.message;

  }

}

// 初期化・次試合の設定

export function resetCompetitionSetup(table) {

  currentTable = table;

  if (!initialized) {

    for (const id of [
      "competition-season",
      "competition-stage",
      "competition-number"
    ]) {

      $(id).addEventListener(
        "input",
        updatePreview
      );

      $(id).addEventListener(
        "change",
        updatePreview
      );

    }

    initialized = true;

  }

  testId = "";
  testIdKey = "";

  updatePreview();

}

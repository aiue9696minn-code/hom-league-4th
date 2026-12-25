import {matchNumberFor} from "./match-card-format.js?v=2";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE - Competition Setup v2.0

import { db, auth } from "./firebase-config.js";
import {
  ref, onValue, update, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import {
  COMPETITION_SETTINGS_PATH,
  getCompetitionSettings,
  validateSeason,
  buildCompetition
} from "./competition-config.js?v=4";

export { buildCompetition };

const $ = id => document.getElementById(id);
let currentTable = "A";
let testId = "";
let testIdKey = "";
let initialized = false;
let settingsReady = false;
let settingsData = {};
let settingsError = "";
let saving = false;
let renderedSeason = null;

function generateTestId(season, table) {
  const key = `${season}-${table}`;

  if (!testId || testIdKey !== key) {
    testId =
      `TEST-S${season}-${table}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    testIdKey = key;
  }

  return testId;
}

function currentSettings() {
  const season = validateSeason($("competition-season").value);
  return getCompetitionSettings(season, settingsData[season]);
}

// 試合設定の読み込み
export function readCompetitionSetup(table = currentTable) {
  const season = $("competition-season").value;
  const stage = $("competition-stage").value;

  if (stage !== "test" && !settingsReady) {
    throw new Error(settingsError || "大会設定を取得中です");
  }

  const number = stage==="test" ? 1 : matchNumberFor({season,stage,section:$("competition-section").value,game:$("competition-game").value,table});
  $("competition-number").value=number;
  $("schedule-match-label").textContent=`第${$("competition-section").value}節 第${$("competition-game").value}試合`;
  const competition = buildCompetition({
    season,
    stage,
    matchNumber: $("competition-number").value,
    table,
    settings: stage === "test" ? null : currentSettings(),
    practiceId: stage === "test"
      ? generateTestId(Number(season), table)
      : null
  });

  $("match-id").value = competition.matchId;
  return competition;
}

function syncStageOptions(config) {
  const select = $("competition-stage");
  const semantic = [...select.options].find(opt => opt.value === "semifinal");
  const enabled = settingsReady && config?.stages.semifinal.enabled === true;

  semantic.hidden = !enabled;
  semantic.disabled = !enabled;

  if (!enabled && select.value === "semifinal") select.value = Number($("competition-season").value)===3?"final":"regular";
}

function refreshSettingsForm(force = false) {
  const label = $("competition-config-note");
  const season = Number($("competition-season").value);
  let config = null;
  let configError = "";

  try {
    config = currentSettings();
  } catch (error) {
    configError = error.message;
  }

  const editable = settingsReady && !!auth.currentUser &&
    config !== null && season >= 4 && !saving;

  if (config && (force || renderedSeason !== season)) {
    $("config-regular-limit").value = config.stages.regular.maxMatches;
    $("config-final-limit").value = config.stages.final.maxMatches;
    $("config-semifinal-enabled").checked = config.stages.semifinal.enabled;
    $("config-semifinal-limit").value =
      config.stages.semifinal.maxMatches ?? "";
    renderedSeason = season;
  }

  for (const id of [
    "config-regular-limit", "config-final-limit",
    "config-semifinal-enabled", "config-save"
  ]) $(id).disabled = !editable;

  $("config-semifinal-limit").disabled =
    !editable || !$("config-semifinal-enabled").checked;

  label.textContent = configError || (
    !settingsReady
      ? settingsError || "大会設定を取得中…"
      : season <= 3
        ? "1～3期は既存の大会方式を維持します。変更できません。"
        : "セミファイナルは正式採用時だけ有効化してください。試合数は上限です。"
  );

  if (!saving) syncStageOptions(config);
  return config;
}

function updatePreview() {
  $("schedule-section").value=$("competition-section").value;
  $("schedule-game").value=$("competition-game").value;
  const config = refreshSettingsForm();
  const stage = $("competition-stage").value;
  const number = $("competition-number");
  const test = stage === "test";

  $("competition-number-field").hidden = test;
  number.disabled = test;
  $("schedule-section").disabled=test;$("schedule-game").disabled=test;
  $("competition-section").disabled=test;$("competition-game").disabled=test;
  number.max = config?.stages[stage]?.maxMatches ?? 999;

  $("competition-mode-note").textContent = test
    ? "テスト対局：公式成績には集計されません。"
    : REHEARSAL ? "模擬対局：テスト専用ランキングに集計されます。本番には反映されません。" : "公式対局：終局記録が自動集計の対象になります。";

  try {
    readCompetitionSetup();
    $("competition-error").textContent = "";
    $("start-btn").disabled = saving;
  } catch (error) {
    $("match-id").value = "";
    $("competition-error").textContent = error.message;
    $("start-btn").disabled = true;
  }
}

async function saveSettings() {
  if (saving) return;
  const message = $("competition-config-status");

  try {
    if (!auth.currentUser || !settingsReady) {
      throw new Error("ログインして大会設定の取得を待ってください");
    }

    const season = validateSeason($("competition-season").value);
    if (season <= 3) throw new Error("1～3期の大会設定は変更できません");

    const semi = $("config-semifinal-enabled").checked;
    const draft = getCompetitionSettings(season, {
      version: 1,
      season,
      stages: {
        regular: {
          enabled: true,
          maxMatches: Number($("config-regular-limit").value)
        },
        semifinal: {
          enabled: semi,
          maxMatches: semi ? Number($("config-semifinal-limit").value) : null
        },
        final: {
          enabled: true,
          maxMatches: Number($("config-final-limit").value)
        }
      }
    });

    if (semi && currentSettings().stages.semifinal.enabled !== true &&
        !window.confirm(`${season}期のSEMI FINALを正式に有効化しますか？`)) return;

    saving = true;
    updatePreview();
    message.textContent = "大会設定を保存中…";

    await update(ref(db), {
      [`${COMPETITION_SETTINGS_PATH}/${season}`]: {
        ...draft,
        updatedAt: serverTimestamp()
      }
    });

    // onValue で取得した値と同じ設定を反映。
    settingsData[season] = draft;
    renderedSeason = null;
    message.textContent = `${season}期の大会設定を保存しました`;

  } catch (error) {
    message.textContent = "保存できませんでした：" + error.message;
  } finally {
    saving = false;
    updatePreview();
  }
}

function initSettings() {
  onValue(
    ref(db, COMPETITION_SETTINGS_PATH),
    snapshot => {
      settingsData = snapshot.val() || {};
      settingsReady = true;
      settingsError = "";
      refreshSettingsForm(true);
      updatePreview();
    },
    error => {
      settingsReady = false;
      settingsError = "大会設定の取得失敗：" + error.message;
      updatePreview();
    }
  );
}

// 初期化・次試合の設定
export function resetCompetitionSetup(table) {
  currentTable = table;

  if (!initialized) {
    if(REHEARSAL){$("competition-season").value=4;$("competition-season").readOnly=true;$("competition-stage").value="regular";}
    for (const id of [
      "competition-season", "competition-stage", "competition-section", "competition-game"
    ]) {
      $(id).addEventListener("input", updatePreview);
      $(id).addEventListener("change", updatePreview);
    }

    for(const [source,dest] of [["schedule-section","competition-section"],["schedule-game","competition-game"]]){
      for(const event of ["input","change"])$(source).addEventListener(event,()=>{$(dest).value=$(source).value;updatePreview();});
    }
    $("config-semifinal-enabled").addEventListener("change", () => {
      $("config-semifinal-limit").disabled =
        !$("config-semifinal-enabled").checked;
    });
    $("config-save").addEventListener("click", saveSettings);

    initialized = true;
    initSettings();
  }

  testId = "";
  testIdKey = "";
  refreshSettingsForm(true);
  updatePreview();
}

import {withOperationLock} from "./operation-lock.js?v=1";
import {loadMasterData} from "./master-sync.js?v=3";
import {matchNumberFor} from "./match-card-format.js?v=2";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE - Competition Setup v2.0

import { db, auth } from "./firebase-config.js";
import {
  ref, get, onValue, update, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import {
  COMPETITION_SETTINGS_PATH,
  getCompetitionSettings,
  validateSeason,
  buildCompetition
} from "./competition-config.js?v=5";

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

  $("config-roster-status").textContent=season>=4?(Array.isArray(settingsData[season]?.teamRoster)?settingsData[season].teamRoster.length+"チーム登録済み："+settingsData[season].teamRoster.map(t=>t.teamName).join("・"):"参加チーム未登録（任意）"):"既存シーズンの登録は変更しません";
  $("config-roster-save").disabled=!editable;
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
    : REHEARSAL ? "模擬対局：節ごとに第1・第2試合を任意に登録できます。本番には反映されません。" : "公式対局：終局記録が自動集計の対象になります。";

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

    const expectedSettings=settingsData[season]||null;
    saving = true;
    updatePreview();
    message.textContent = "大会設定を保存中…";

    await withOperationLock(async()=>{
      const key=ref(db,`${COMPETITION_SETTINGS_PATH}/${season}`);
      const latest=(await get(key)).val();
      if(JSON.stringify(latest||null)!==JSON.stringify(expectedSettings))throw Error("大会設定が変更されました。再取得してください");
      const snapshots=await Promise.all([get(ref(db,statsPath("schedule"))),get(ref(db,statsPath("officialMatches"))),get(ref(db,activePath("A"))),get(ref(db,activePath("B")))]);
      const records=[...Object.values(snapshots[0].val()||{}),...Object.values(snapshots[1].val()||{}),snapshots[2].val(),snapshots[3].val()].filter(r=>r?.official===true&&r.season===season);
      if(records.some(r=>!draft.stages[r.stage]?.enabled||r.matchNumber>draft.stages[r.stage].maxMatches))throw Error("登録済みの対戦カード・試合結果を含む設定にしてください");
      if(Array.isArray(latest?.teamRoster))draft.teamRoster=latest.teamRoster;
      await update(ref(db),{[`${COMPETITION_SETTINGS_PATH}/${season}`]:{...draft,updatedAt:serverTimestamp()}});
    });

    // onValue で取得した値と同じ設定を反映。
    // Keep the authoritative onValue snapshot, including its revision timestamp.
    renderedSeason = null;
    message.textContent = `${season}期の大会設定を保存しました`;

  } catch (error) {
    message.textContent = "保存できませんでした：" + error.message;
  } finally {
    saving = false;
    updatePreview();
  }
}

async function saveRoster(){
 if(saving)return;
 const message=$("competition-config-status");
 try{
  const season=validateSeason($("competition-season").value);
  if(!auth.currentUser||!settingsReady||season<4)throw Error("4期以降でログインして設定してください");
  if(!confirm("現在有効なチームを"+season+"期の参加チームとして公開登録しますか？ 公式サイトのシーズン一覧にも追加されます。レギュラー開始前に確定してください。"))return;
  saving=true;updatePreview();
  await withOperationLock(async()=>{
   const key=ref(db,`${COMPETITION_SETTINGS_PATH}/${season}`);
   const [saved,results,a,b,master,cards]=await Promise.all([get(key),get(ref(db,statsPath("officialMatches"))),get(ref(db,activePath("A"))),get(ref(db,activePath("B"))),loadMasterData(),get(ref(db,statsPath("schedule")))]);
   if([...Object.values(results.val()||{}),a.val(),b.val()].some(r=>r?.official===true&&r.season===season))throw Error("開始済みのシーズンの参加チームは変更できません");
   const teams=master.teams.filter(t=>t.active!==false&&!t.deleted).map(t=>({teamId:t.id,teamName:t.name,teamColor:t.color||"#808080",teamLogo:t.logo||""}));
   if(teams.length<4||new Set(teams.map(t=>t.teamId)).size!==teams.length)throw Error("有効な参加チームを4チーム以上登録してください");
   if(Object.values(cards.val()||{}).some(card=>card?.season===season&&card.stage==="regular"&&card.players?.some(p=>!teams.some(t=>t.teamId===p.teamId))))throw Error("登録済みの対戦カードに含まれるチームを有効にしてください");
   const config=getCompetitionSettings(season,saved.val());
   await update(key,{...config,teamRoster:teams,updatedAt:serverTimestamp()});
   message.textContent=season+"期の参加チーム"+teams.length+"件を登録しました";
  });
 }catch(e){message.textContent="登録できませんでした："+e.message}
 finally{saving=false;updatePreview()}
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
    if(REHEARSAL){$("competition-season").value=4;$("competition-season").readOnly=true;$("competition-stage").value="regular";$("competition-section").max=500000;$("schedule-section").max=500000;$("competition-settings-panel").hidden=true;}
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
    $("config-roster-save").addEventListener("click", saveRoster);

    initialized = true;
    initSettings();
  }

  testId = "";
  testIdKey = "";
  refreshSettingsForm(true);
  updatePreview();
}

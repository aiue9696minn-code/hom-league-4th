import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// HOM.LEAGUE - Competition configuration v1.0
// 公式戦ステージの共通定義。新規シーズンのセミファイナルは無効。

export const REHEARSAL_MATCH_LIMIT = 1000000;
export const OFFICIAL_STAGES = Object.freeze([
  "regular",
  "semifinal",
  "final"
]);

export const STAGE_LABELS = Object.freeze({
  regular: "REGULAR",
  semifinal: "SEMI FINAL",
  final: "FINAL"
});

export const COMPETITION_SETTINGS_PATH =
  statsPath("competitionSettings");

export function validateSeason(value) {
  const season = Number(value);
  if (!Number.isInteger(season) || season < 1 || season > 99) {
    throw new Error("シーズン番号を1～99で入力してください");
  }
  return season;
}

function matchLimit(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > 999) {
    throw new Error(label + "の試合数上限を1～999で入力してください");
  }
  return value;
}

export function getCompetitionSettings(value, stored = null) {
  const season = validateSeason(value);

  const defaults = {
    version: 1,
    season,
    stages: {
      regular: {
        enabled: true,
        maxMatches: REHEARSAL ? REHEARSAL_MATCH_LIMIT : season === 3 ? 112 : 999
      },
      semifinal: {
        enabled: REHEARSAL,
        maxMatches: REHEARSAL ? REHEARSAL_MATCH_LIMIT : null
      },
      final: {
        enabled: true,
        maxMatches: REHEARSAL ? REHEARSAL_MATCH_LIMIT : season === 3 ? 16 : 999
      }
    }
  };

  // 既存1～3期の大会方式は変更しない。
  if (REHEARSAL || season <= 3 || stored == null) return defaults;

  if (stored.version !== 1 || stored.season !== season ||
      stored.stages?.regular?.enabled !== true ||
      stored.stages?.final?.enabled !== true ||
      typeof stored.stages?.semifinal?.enabled !== "boolean") {
    throw new Error("大会設定のデータ形式が不正です");
  }

  const semi = stored.stages.semifinal;

  return {
    version: 1,
    season,
    stages: {
      regular: {
        enabled: true,
        maxMatches: matchLimit(stored.stages.regular.maxMatches, "REGULAR")
      },
      semifinal: {
        enabled: semi.enabled,
        maxMatches: semi.enabled
          ? matchLimit(semi.maxMatches, "SEMI FINAL")
          : null
      },
      final: {
        enabled: true,
        maxMatches: matchLimit(stored.stages.final.maxMatches, "FINAL")
      }
    }
  };
}

export function buildCompetition({
  season: value,
  stage,
  matchNumber,
  table,
  practiceId,
  settings = null
}) {
  const season = validateSeason(value);

  if (!["A", "B"].includes(table)) {
    throw new Error("使用卓が不正です");
  }

  if (stage === "test") {
    if (!practiceId || !/^TEST-[A-Za-z0-9_-]+$/.test(practiceId)) {
      throw new Error("テスト試合IDが不正です");
    }

    return {
      matchId: practiceId,
      season,
      stage,
      matchNumber: null,
      official: false
    };
  }

  const config = getCompetitionSettings(season, settings);

  if (!OFFICIAL_STAGES.includes(stage) || !config.stages[stage].enabled) {
    throw new Error("このステージは大会設定で有効になっていません");
  }

  const n = Number(matchNumber);
  const limit = config.stages[stage].maxMatches;

  if (!Number.isInteger(n) || n < 1 || n > limit) {
    throw new Error(`試合番号を1～${limit}で入力してください`);
  }

  return {
    matchId: `S${season}-${stage.toUpperCase()}-${String(n).padStart(2, "0")}`,
    season,
    stage,
    matchNumber: n,
    official: true
  };
}

// Rank badge only; the team branding remains independent. Orange is a regular-season cutoff.
export function teamRankTier(rank,{season,stage,settings=null,eliminated=false}={}){
  if(eliminated||!Number.isInteger(rank)||rank<1)return "out";
  if(stage==="final")return rank===1?"final":"out";
  if(rank<=4)return "final";
  if(stage==="regular"&&rank<=6){
    try{
      if(getCompetitionSettings(season,settings?.[season]).stages.semifinal.enabled)return "semi";
    }catch{/* Invalid or unpublished settings must not imply qualification. */}
  }
  return "out";
}

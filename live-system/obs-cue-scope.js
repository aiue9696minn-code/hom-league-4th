// Narrow, public-readable broadcast signals. No match or result data is written.
import {REHEARSAL,statsPath} from "./data-scope.js?v=1";
export const OBS_CUE_TARGETS=Object.freeze({
 "stage-waiting":{label:"配信待機",table:false},
 "stage-start":{label:"試合開始演出",table:false},
 "match-card":{label:"出場選手紹介",table:true},
 "team-pre":{label:"チームランキング（試合前）",table:false},
 "bottom":{label:"下段の和了テロップ",table:true},
 "match-result":{label:"試合結果（4選手）",table:true},
 "match-stats":{label:"試合スタッツ",table:true},
 "score-trend":{label:"持ち点推移",table:true},
 "team-post":{label:"チームランキング（試合後）",table:false},
 "player-ranking":{label:"個人ポイントランキング",table:false},
 "stage-break":{label:"試合間の休憩",table:false},
 "stage-end":{label:"配信終了",table:false}
});
export function cueTable(target,table){
 if(!Object.hasOwn(OBS_CUE_TARGETS,target))throw Error("演出対象が不正です");
 if(!OBS_CUE_TARGETS[target].table)return "ALL";
 if(!["A","B"].includes(table))throw Error("卓の指定が不正です");
 return table;
}
export function cuePath(target,table){return statsPath("obsCues")+"/"+target+"/"+cueTable(target,table)}
export function normalizeCue(input){
 const {target,action="replay",table,season,stage,section,game,matchId}=input;
 const n=Number(season);
 if(!Number.isInteger(n)||n<1||n>99||(REHEARSAL&&n!==4))throw Error("シーズン番号が不正です");
 if(!["regular","semifinal","final"].includes(stage))throw Error("ステージが不正です");
 if(action!=="replay"&&!(action==="score"&&target==="bottom"))throw Error("演出指示が不正です");
 const result={target,action,table:cueTable(target,table),season:n,stage};
 if(target==="stage-start"&&Number.isInteger(Number(section))&&Number(section)>0&&Number(section)<=500&&[1,2].includes(Number(game))){result.section=Number(section);result.game=Number(game);}
 if(target==="bottom"&&typeof matchId==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(matchId))result.matchId=matchId;
 return result;
}
export function acceptCue(command,expected,serverNow){
 if(!command||typeof command.id!=="string"||!command.id||!Number.isFinite(command.issuedAt)||!Number.isFinite(serverNow))return false;
 if(serverNow-command.issuedAt>15000||command.issuedAt-serverNow>5000)return false;
 let c;try{c=normalizeCue(command)}catch{return false}
 return c.target===expected.target&&c.table===expected.table&&c.season===Number(expected.season)&&c.stage===expected.stage&&(!c.matchId||c.matchId===expected.matchId);
}
// Always ignore the first snapshot; reconnects never replay expired signals.
export function createCueReceiver({expected,isActive,now,onCue}){
 let initialized=false,lastId=null;
 return command=>{
  if(!initialized){initialized=true;lastId=command?.id||null;return false;}
  if(!command||!command.id||command.id===lastId)return false;
  lastId=command.id;
  const scope=expected();
  if(!scope||!isActive()||!acceptCue(command,scope,now()))return false;
  onCue(command);return true;
 };
}

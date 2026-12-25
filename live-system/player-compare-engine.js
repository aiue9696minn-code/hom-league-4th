import {parseCSV,readSeason3Regular,aggregateStage,regularStageRows} from "./standings-engine.js?v=2";
import {getHistoricalPlayerById,getHistoricalPlayerByName} from "./historical-players.js";
export function careerId(p,season,legacy=false){
  if(getHistoricalPlayerById(p.id))return p.id;
  if(season===3){
    const known=getHistoricalPlayerByName(p.name==="こぱちそ"?"こばちそ":p.name,3);
    if(known)return known.id;
  }
  return legacy?"R3:"+p.name:"L:"+p.id;
}
export function readLegacyMatches(csv){
  readSeason3Regular(csv); // verifies all 112 records and team-point totals
  const [h,...rows]=parseCSV(csv),header=h.map(s=>s.replace(/^\uFEFF/,"").trim());
  const col=k=>header.indexOf(k);
  const names=["試合番号","選手","チーム","リーグポイント","素点","着順"];
  if(names.some(k=>col(k)<0))throw Error("3期REGULARの試合別データ列がありません");
  const groups=new Map();
  for(const r of rows){
    const get=k=>String(r[col(k)]??"").trim(),n=Number(get("試合番号")),name=get("選手"),team=get("チーム");
    if(!Number.isInteger(n)||n<1||n>112||!name||!team)continue;
    const number=k=>get(k)===""?NaN:Number(get(k).replaceAll(",",""));
    const p={name,teamName:team,teamId:team,points10:Math.round(number("リーグポイント")*10),score:number("素点"),rank:number("着順")};
    p.id=careerId(p,3,true);
    if(!Number.isSafeInteger(p.points10)||!Number.isInteger(p.score)||!Number.isInteger(p.rank)||p.rank<1||p.rank>4)throw Error("3期REGULARの試合結果が不正です");
    if(!groups.has(n))groups.set(n,{matchId:"legacy3-"+n,season:3,stage:"regular",official:true,matchNumber:n,players:[]});
    groups.get(n).players.push(p);
  }
  const games=[...groups.values()].sort((a,b)=>a.matchNumber-b.matchNumber);
  if(games.length!==112||games.some(m=>m.players.length!==4||new Set(m.players.map(p=>p.id)).size!==4))throw Error("3期REGULARの全試合を確認できません");
  return games;
}
export function validOfficialMatches(records){
  const seen=new Set(),out=[];
  for(const m of records||[]){
    if(m?.official!==true||!Number.isInteger(m.season)||m.season<3||!["regular","semifinal","final"].includes(m.stage)||(m.season===3&&m.stage==="regular"))continue;
    if(!m.matchId||seen.has(m.matchId)||!Array.isArray(m.players)||m.players.length!==4||m.players.some(p=>!p?.id||!p.name||!p.teamId||!p.teamName||!Number.isSafeInteger(p.points10)||!Number.isInteger(p.score)||!Number.isInteger(p.rank)||p.rank<1||p.rank>4))throw Error("公式試合データに不整合があります");
    const players=m.players.map(p=>({...p,id:careerId(p,m.season)}));
    if(new Set(players.map(p=>p.id)).size!==4)throw Error("同卓選手IDが重複しています");
    seen.add(m.matchId);out.push({...m,players});
  }
  return out;
}
export function selectMatches({scope,season,legacyGames=[],official=[]}){
  const games=[...legacyGames,...official];
  return scope==="career"?games:games.filter(m=>m.season===season&&(scope==="regular"?m.stage==="regular":m.stage==="semifinal"||m.stage==="final"));
}
export function getScopePlayers({scope,season,games,regular,careerRows=[]}){
  if(scope==="career")return careerRows.map(p=>({...p,id:p.playerId,fourthAvoidance:p.fourthAvoidanceRate}));
  if(scope==="regular"&&season===3){
    if(!regular)return [];
    return regularStageRows(regular).players.map(p=>({...p,id:p.playerId??careerId(p,3,true)}));
  }
  return aggregateStage({season,stage:"combined",records:games.map(m=>({...m,stage:"combined"}))}).players;
}
export function headToHead(games){
  const matrix=new Map();
  const cell=(a,b)=>{if(!matrix.has(a))matrix.set(a,new Map());const row=matrix.get(a);if(!row.has(b))row.set(b,{games:0,diff10:0,wins:0,losses:0,ties:0});return row.get(b);};
  for(const m of games)for(const a of m.players)for(const b of m.players){
    if(a.id===b.id)continue;
    const diff=a.points10-b.points10,c=cell(a.id,b.id);c.games++;c.diff10+=diff;
    if(diff>0)c.wins++;else if(diff<0)c.losses++;else c.ties++;
  }
  return matrix;
}
const finite=v=>typeof v==="number"&&Number.isFinite(v);
export const AXES=[
  {label:"平均pt",read:p=>p.games>0&&finite(p.points10)?p.points10/p.games/10:null,format:v=>v.toFixed(1)+" pt"},
  {label:"4着回避率",read:p=>p.fourthAvoidance,format:v=>(v*100).toFixed(1)+"%"},
  {label:"和了率",read:p=>p.winRate,format:v=>(v*100).toFixed(1)+"%"},
  {label:"放銃回避率",read:p=>finite(p.dealRate)?1-p.dealRate:null,format:v=>(v*100).toFixed(1)+"%"}
];
export function radarValues(players,selected){
  return selected.map(p=>AXES.map(axis=>{
    const value=axis.read(p);if(!finite(value))return null;
    const values=players.map(axis.read).filter(finite);
    // Percentile rank based on actual comparable players, with midpoint for ties.
    return values.length===1?0.5:(values.filter(v=>v<value).length+(values.filter(v=>v===value).length-1)/2)/(values.length-1);
  }));
}

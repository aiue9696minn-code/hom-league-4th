// Shared public match progress: stage totals are configured, never guessed.
import {getCompetitionSettings} from "./competition-config.js?v=5";
import {REHEARSAL} from "./data-scope.js?v=1";
function official(rows,season,stage){
  return (rows||[]).filter(x=>x?.official===true&&x.season===season&&x.stage===stage&&Number.isInteger(x.matchNumber)&&x.matchNumber>0);
}
export function stageProgress({season,stage,records=null,settings=null,regular=null}){
  let total=null;
  if(REHEARSAL)total=null;
  else if(season===3&&stage==="regular")total=112;
  else if(season===3&&stage==="final")total=16;
  else if(season>3&&settings?.[season]){
    try{
      const conf=getCompetitionSettings(season,settings[season]).stages[stage];
      if(conf?.enabled)total=conf.maxMatches;
    }catch{/* unknown until valid configuration is published */}
  }
  const done=season===3&&stage==="regular"?regular?.matches??null:
    records===null?null:new Set(official(records,season,stage).map(x=>x.matchNumber)).size;
  return {done,total};
}
export function progressText(done,total){
  return (Number.isInteger(done)?done:"—")+"/"+(Number.isInteger(total)?total:"—");
}
export function teamProgress({season,stage,records=[],schedule=[],settings=null,regular=null,team}){
  if(team.eliminated)return {done:null,total:null};
  const stageInfo=stageProgress({season,stage,records,settings,regular});
  if(season===3&&stage==="regular"){
    const people=regular?.people;
    const done=Array.isArray(people)?people.filter(p=>p.team===team.name).reduce((n,p)=>n+p.games,0):null;
    return {done,total:stageInfo.done===stageInfo.total?done:null};
  }
  if(season===3&&stage==="final")return {done:team.games??0,total:16};
  // Team denominators require every match card (or its actual result) to be known.
  const cards=new Map();
  for(const x of [...official(schedule,season,stage),...official(records,season,stage)]){
    if(Array.isArray(x.players)&&x.players.length===4&&x.players.every(p=>p?.teamId&&p.teamName))cards.set(x.matchNumber,x);
  }
  const complete=Number.isInteger(stageInfo.total)&&cards.size===stageInfo.total&&
    [...cards.keys()].every(n=>n<=stageInfo.total);
  const total=complete?[...cards.values()].filter(x=>x.players.some(p=>p.teamId===team.id)).length:null;
  return {done:team.games??0,total};
}

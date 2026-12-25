// Point history from the same validated results as TEAM RANKING. Integer tenths throughout.
import {SEASON3_TEAMS} from "./standings-engine.js?v=2";

export function buildTeamTrend({season,stage,regular,standings}){
  if(standings.teamError)throw new Error(standings.teamError);
  const legacy=season===3&&stage==="regular";
  const teams=(standings.teams||[]).filter(t=>!t.eliminated&&Number.isSafeInteger(t.total10)).map(t=>({
    id:t.id,name:t.name,teamColor:t.teamColor||(season===3?SEASON3_TEAMS[t.name]?.color:"")||"",
    carry10:t.carry10??0,total10:t.total10
  }));
  if(!teams.length)return {teams:[],steps:[],hasMatches:false,hasCarry:false};
  if(teams.some(t=>!t.id||!Number.isSafeInteger(t.carry10))||new Set(teams.map(t=>t.id)).size!==teams.length)
    throw new Error("チームの集計データに不整合があります");
  const games=legacy?regular?.teamMatches:(standings.games||[]).map(m=>({
    matchNumber:m.matchNumber,
    teams:m.players.map(p=>({teamId:season===3&&stage==="final"?p.teamName:p.teamId,points10:p.points10}))
  }));
  if(!Array.isArray(games))throw new Error("試合ごとのポイントを読み込み中…");
  const sorted=[...games].sort((a,b)=>a.matchNumber-b.matchNumber);
  const seen=new Set(),totals=new Map(teams.map(t=>[t.id,t.carry10]));
  const snapshot=(number)=>({number,values:teams.map(t=>totals.get(t.id))});
  const steps=[snapshot(0)];
  for(const game of sorted){
    if(!Number.isSafeInteger(game.matchNumber)||game.matchNumber<1||seen.has(game.matchNumber)||!Array.isArray(game.teams)||game.teams.length!==4)
      throw new Error("試合番号と試合結果の整合性を確認してください");
    seen.add(game.matchNumber);
    for(const p of game.teams){
      if(!totals.has(p.teamId)||!Number.isSafeInteger(p.points10))
        throw new Error("チームの試合結果に不整合があります");
      totals.set(p.teamId,totals.get(p.teamId)+p.points10);
    }
    steps.push(snapshot(game.matchNumber));
  }
  if(teams.some(t=>totals.get(t.id)!==t.total10))throw new Error("ランキングの総ポイントと推移が一致しません");
  return {teams,steps,hasMatches:sorted.length>0,hasCarry:teams.some(t=>t.carry10!==0)};
}

export function trendScale(steps,visible){
  let min=0,max=0;
  for(const s of steps)for(const i of visible){const v=s.values[i];if(Number.isFinite(v)){min=Math.min(min,v);max=Math.max(max,v);}}
  if(min===max){min=-100;max=100;}
  const rough=(max-min)/6,power=Math.pow(10,Math.floor(Math.log10(rough)));
  const step=Math.max(1,[1,2,5,10].map(v=>v*power).find(v=>v>=rough)||power*10);
  return {min:Math.floor(min/step)*step,max:Math.ceil(max/step)*step,step};
}
export function trendPoint(v,unit=true){
  return (v>0?"+":v<0?"−":"")+(Math.abs(v)/10).toFixed(1)+(unit?" pt":"");
}

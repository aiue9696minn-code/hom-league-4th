// HOM.LEAGUE OBS team ranking. Integer tenths, same aggregation as the website.
import {aggregateStage,finalCarry,regularStageRows,SEASON3_TEAMS} from "./standings-engine.js";

function byCompletion(a,b){
  const stamp=m=>Number(m.savedAt)||Number(m.finishedAt)||Date.parse(m.finishedAt)||0;
  return stamp(a)-stamp(b)||a.matchNumber-b.matchNumber||a.matchId.localeCompare(b.matchId);
}
function relevant(records,season,stage){
  return records.filter(m=>m?.official===true&&m.season===season&&m.stage===stage);
}
function rosterCards(games){
  // Keep teams known from any included match present in the pre-match standings.
  return games.map(m=>({season:m.season,stage:m.stage,official:true,players:m.players}));
}
export function teamRows({season,stage,records,schedule,regular}){
  if(season===3&&stage==="regular"){
    if(!regular)throw Error("REGULAR成績を読み込み中…");
    return regularStageRows(regular).teams;
  }
  const carry=season===3&&stage==="final"?finalCarry(regular):null;
  const data=aggregateStage({season,stage,records,schedule,carry});
  if(carry){
    data.teams.push(...regular.order.slice(4).map(([name],i)=>({
      id:name,name,rank:i+5,total10:null,points10:null,carry10:null,games:null,eliminated:true
    })));
  }
  return data.teams;
}
export function matchSignature(m){
  return JSON.stringify([m.matchId,m.matchNumber,m.players.map(x=>[x.teamId,x.teamName,x.id,x.points10])]);
}
export function buildRanking({season,stage,records=[],schedule=[],regular=null,matchNumber=null}){
  const all=relevant(records,season,stage);
  const legacy=season===3&&stage==="regular";
  if(legacy)return {before:teamRows({season,stage,records:[],schedule,regular}),after:teamRows({season,stage,records:[],schedule,regular}),games:[],target:null,waiting:false};
  // Explicit match replays standings through that match number, not later matches.
  const selected=matchNumber==null?all:all.filter(m=>m.matchNumber<=matchNumber);
  // Validate all results with the shared engine before choosing an animation.
  const base={season,stage,schedule:[...schedule,...rosterCards(selected)],regular};
  const after=teamRows({...base,records:selected});
  const target=matchNumber==null?[...selected].sort(byCompletion).at(-1)||null:
    selected.find(m=>m.matchNumber===matchNumber)||null;
  const before=target?teamRows({...base,records:selected.filter(m=>m.matchId!==target.matchId)}):after;
  return {before,after,games:selected,target,waiting:matchNumber!==null&&!target};
}
export function rowDeltas(before,after){
  const old=new Map(before.map(t=>[t.id,t]));
  return new Map(after.map(t=>[t.id,t.eliminated?null:
    t.total10-(Number.isFinite(old.get(t.id)?.total10)?old.get(t.id).total10:0)]));
}
export function rankingSignature(model){
  return JSON.stringify({games:model.games.map(matchSignature).sort(),rows:model.after.map(t=>[
    t.id,t.rank,t.name,t.total10,t.teamColor,t.teamLogo,t.eliminated===true
  ]),waiting:model.waiting});
}
export function sampleInputs(){
  // Clearly labelled simulation; no Firebase reads or writes in demo mode.
  const names=["ツキMAKURI","The Unstoppables","Mavericks","Undefeated Victors","ストラスギア","Resurge","ブライト・イグニッション","絆"];
  const scores=[3200,3000,1100,1000,-1600,-1900,-2200,-2600];
  const regular={order:names.map((t,i)=>[t,scores[i]]),people:[],matches:112};
  const pts=[-310,610,-120,-180];
  const game={season:3,stage:"final",official:true,matchNumber:1,matchId:"S3-FINAL-01",table:"A",
    players:names.slice(0,4).map((name,i)=>({id:"sample-"+i,name:"DEMO "+(i+1),teamId:name,teamName:name,
      teamColor:SEASON3_TEAMS[name].color,rank:[4,1,2,3][i],score:[19000,41000,31000,29000][i],points10:pts[i]}))};
  return {season:3,stage:"final",records:[game],schedule:[],regular};
}

export function rankChanges(before,after){
  const old=new Map(before.map(t=>[t.id,t.rank]));
  return new Map(after.map(t=>[t.id,t.eliminated||!Number.isInteger(t.rank)||!Number.isInteger(old.get(t.id))?null:old.get(t.id)-t.rank]));
}

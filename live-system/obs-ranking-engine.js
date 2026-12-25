// HOM.LEAGUE OBS team / player ranking. Integer tenths, same aggregation as the website.
import {aggregateStage,finalCarry,regularStageRows,SEASON3_TEAMS} from "./standings-engine.js?v=3";
import {OFFICIAL_STAGES,getCompetitionSettings} from "./competition-config.js";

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
export function teamRows({season,stage,records,schedule,regular,settings}){
  if(season===3&&stage==="regular"){
    if(!regular)throw Error("REGULAR成績を読み込み中…");
    return regularStageRows(regular).teams;
  }
  const carry=season===3&&stage==="final"?finalCarry(regular):null;
  const data=aggregateStage({season,stage,records,schedule,carry,teamRoster:settings?.[season]?.teamRoster});
  if(carry){
    data.teams.push(...regular.order.slice(4).map(([name],i)=>({
      id:name,name,rank:i+5,total10:null,points10:null,carry10:null,games:null,eliminated:true
    })));
  }
  return data.teams;
}
export function playerRows({season,stage,records,schedule,regular,settings}){
  const legacy=season===3&&stage==="regular";
  const carry=season===3&&stage==="final"?finalCarry(regular):null;
  const data=legacy?regularStageRows(regular):aggregateStage({season,stage,records,schedule,carry,teamRoster:settings?.[season]?.teamRoster});
  return data.players.map(p=>{
    const team=data.teams.find(t=>t.id===p.teamId)||data.teams.find(t=>t.name===p.team);
    return {id:p.id||p.team+"\u0000"+p.name,name:p.name,teamName:p.team,teamId:p.teamId||team?.id||p.team,
      teamColor:team?.teamColor||p.teamColor||"",teamLogo:team?.teamLogo||p.teamLogo||"",
      total10:p.points10,points10:p.points10,rank:p.rank,games:p.games};
  });
}
export function rankingPage(rows,kind="team",page=1){
  return kind==="player"?rows.slice((page-1)*10,page*10):rows;
}
export function matchSignature(m){
  return JSON.stringify([m.matchId,m.matchNumber,m.players.map(x=>[x.teamId,x.teamName,x.id,x.points10])]);
}
export function buildRanking({season,stage,records=[],schedule=[],regular=null,matchNumber=null,kind="team",settings={}}){
  const rows=kind==="player"?playerRows:teamRows;
  const all=relevant(records,season,stage);
  const legacy=season===3&&stage==="regular";
  if(legacy)return {before:rows({season,stage,records:[],schedule,regular}),after:rows({season,stage,records:[],schedule,regular}),games:[],target:null,waiting:false};
  // Explicit match replays standings through that match number, not later matches.
  const selected=matchNumber==null?all:all.filter(m=>m.matchNumber<=matchNumber);
  // Validate all results with the shared engine before choosing an animation.
  const base={season,stage,schedule:[...schedule,...rosterCards(selected)],regular,settings};
  const after=rows({...base,records:selected});
  const target=matchNumber==null?[...selected].sort(byCompletion).at(-1)||null:
    selected.find(m=>m.matchNumber===matchNumber)||null;
  const before=target?rows({...base,records:selected.filter(m=>m.matchId!==target.matchId)}):after;
  return {before,after,games:selected,target,waiting:matchNumber!==null&&!target};
}
export function rowDeltas(before,after){
  const old=new Map(before.map(t=>[t.id,t]));
  return new Map(after.map(t=>[t.id,t.eliminated?null:
    t.total10-(Number.isFinite(old.get(t.id)?.total10)?old.get(t.id).total10:0)]));
}
export function rankingSignature(model){
  return JSON.stringify({games:model.games.map(matchSignature).sort(),rows:model.after.map(t=>[
    t.id,t.rank,t.name,t.total10,t.teamName,t.games,t.teamColor,t.teamLogo,t.eliminated===true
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

export function samplePlayerInputs(){
  const base=sampleInputs(),teams=base.regular.order.slice(0,4).map(([name])=>name);
  const match=(number,ids,points)=>{
    const ranks=points.map(p=>1+points.filter(v=>v>p).length);
    const players=ids.map((id,i)=>({id:"demo-player-"+id,name:"DEMO PLAYER "+String(id).padStart(2,"0"),
      teamId:teams[i],teamName:teams[i],teamColor:SEASON3_TEAMS[teams[i]].color,
      rank:ranks[i],score:30000+points[i]*20,points10:points[i]}));
    return {season:3,stage:"final",official:true,matchNumber:number,matchId:"S3-FINAL-"+String(number).padStart(2,"0"),table:"A",players};
  };
  return {...base,records:[
    match(1,[1,2,3,4],[520,90,-160,-450]),
    match(2,[5,6,7,8],[-320,550,-120,-110]),
    match(3,[9,10,11,12],[-110,-350,560,-100]),
    match(4,[5,2,7,12],[580,-110,-310,-160])
  ]};
}

// Explicit URL values retain historical views. Otherwise follow the newest published competition.
export function seasonLabel(n){
  const last=n%100, suffix=last>=11&&last<=13?"TH":({1:"ST",2:"ND",3:"RD"}[n%10]||"TH");
  return n+suffix+" SEASON";
}
export function rankingContext({season=null,stage=null,records=[],schedule=[],settings={},today=""}={}){
  const valid=n=>Number.isInteger(n)&&n>=1&&n<=99;
  const official=[...(records||[]),...(schedule||[])].filter(x=>x?.official===true&&valid(x.season)&&OFFICIAL_STAGES.includes(x.stage));
  const configured=Object.keys(settings||{}).map(Number).filter(n=>{
    if(!valid(n)||n<=3||!settings[n])return false;
    try{getCompetitionSettings(n,settings[n]);return true;}catch{return false;}
  });
  const current=valid(season)?season:Math.max(3,...configured,...official.map(x=>x.season));
  if(OFFICIAL_STAGES.includes(stage))return {season:current,stage};
  const completed=(records||[]).filter(x=>x?.official===true&&x.season===current&&OFFICIAL_STAGES.includes(x.stage));
  const due=(schedule||[]).filter(x=>x?.official===true&&x.season===current&&OFFICIAL_STAGES.includes(x.stage)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date||"")&&x.date<=today);
  const started=[...completed,...due].map(x=>x.stage);
  const inferred=[...OFFICIAL_STAGES].reverse().find(x=>started.includes(x));
  return {season:current,stage:inferred||(current===3?"final":"regular")};
}

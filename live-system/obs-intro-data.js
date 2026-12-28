// Read-only broadcast presentation helpers. Never count the featured match.
const stages=["regular","semifinal","final"];
const order=m=>stages.indexOf(m.stage);
const sameTeam=(a,b)=>a.teamId&&b.teamId?a.teamId===b.teamId:a.teamName===b.teamName;
export function previousResults(match,records){
 const seen=new Set();
 return (records||[]).filter(m=>{
  if(m?.official!==true||m.season!==match.season||!Array.isArray(m.players)||m.players.length!==4||!m.players.every(p=>p?.id&&Number.isFinite(p.points10)&&Number.isInteger(p.rank)&&p.rank>=1&&p.rank<=4))return false;
  if(order(m)<0||order(m)>order(match)||order(m)===order(match)&&!(m.matchNumber<match.matchNumber))return false;
  const k=m.matchId||[m.season,m.stage,m.matchNumber,m.table].join("|");if(seen.has(k))return false;seen.add(k);return true;
 });
}
const pct=v=>(v*100).toFixed(1)+"%";
const decimal=v=>v.toFixed(2);
const integer=v=>Math.round(v).toLocaleString("ja-JP");
const metrics=[
 ["top","トップ率",p=>p.ranks[0]/p.games,pct,1],
 ["avoid","4着回避率",p=>(p.games-p.ranks[3])/p.games,pct,1],
 ["rank","平均着順",p=>p.ranks.reduce((n,v,i)=>n+v*(i+1),0)/p.games,decimal,-1],
 ["win","和了率",p=>ratio(p,"wins","rounds"),pct,1],
 ["deal","放銃率",p=>ratio(p,"deals","rounds"),pct,-1],
 ["riichi","立直率",p=>ratio(p,"riichiCount","rounds"),pct,1],
 ["open","副露率",p=>ratio(p,"openRounds","rounds"),pct,1],
 ["winpoints","平均和了打点",p=>ratio(p,"winPointsRecorded","wins"),integer,1],
 ["dealpoints","平均放銃打点",p=>ratio(p,"dealPoints","deals"),integer,-1],
 ["highest","最高スコア",p=>p.highest,integer,1]
];
const counters=["rounds","wins","deals","riichiCount","openRounds","winPointsRecorded","dealPoints"];
function ratio(p,a,b){return Number.isFinite(p[a])&&Number.isFinite(p[b])&&p[b]>0?p[a]/p[b]:null}
export function introStats(match,records){
 const people=new Map();
 for(const m of previousResults(match,records))for(const x of m.players){
  if(!people.has(x.id))people.set(x.id,{id:x.id,games:0,points10:0,ranks:[0,0,0,0],highest:null,...Object.fromEntries(counters.map(k=>[k,0]))});
  const p=people.get(x.id);p.games++;p.points10+=x.points10;p.ranks[x.rank-1]++;
  if(Number.isFinite(x.score))p.highest=p.highest===null?x.score:Math.max(p.highest,x.score);
  for(const k of counters)p[k]=Number.isFinite(p[k])&&Number.isFinite(x[k])?p[k]+x[k]:null;
 }
 const pool=[...people.values()];
 return new Map(match.players.map(x=>{
  const p=people.get(x.id),choices=[];
  if(p)for(const [id,label,calc,fmt,dir] of metrics){
   const value=calc(p);if(!Number.isFinite(value))continue;
   const values=pool.map(calc).filter(Number.isFinite),n=values.length;
   const better=values.filter(v=>dir*(v-value)>1e-9).length,worse=values.filter(v=>dir*(v-value)<-1e-9).length;
   const top=better+1,bottom=worse+1,distinct=better+worse>0;
   const side=top<=bottom?"top":"bottom",rank=Math.min(top,bottom);
   // Only show extreme labels where there is a meaningful comparison.
   const tier=distinct&&n>=4&&rank<=3&&rank<=Math.ceil(n/2)?side:"";
   choices.push({id,label,value:fmt(value),rank:distinct?rank:Infinity,total:n,side,tier,position:distinct?(side==="top"?top:n-bottom+1):null,extreme:tier?0:1});
  }
  choices.sort((a,b)=>a.extreme-b.extreme||a.rank-b.rank||b.total-a.total);
  const picks=choices.slice(0,2).map(c=>({...c,note:c.position===null?"":c.total+"人中 "+c.position+"位"}));
  while(picks.length<2)picks.push({label:["和了率","平均着順"][picks.length],value:"—",tier:"",note:""});
  return [x.id,[{label:"個人ポイント",value:((p?.points10||0)>0?"+":"")+((p?.points10||0)/10).toFixed(1),unit:"pt"},...picks,{label:"出場試合数",value:String(p?.games||0),unit:"試合"}]];
 }));
}
// Prefer explicitly published roster snapshots. Older cards can only use public
// season cards/results; never invent a player or expose private master records.
export function teamMembers(match,player,schedule,records){
 const published=Array.isArray(match.introRoster)?match.introRoster.filter(p=>sameTeam(p,player)):[];
 const map=new Map();
 const add=p=>{if(p?.id&&typeof p.name==="string"&&p.name.trim()&&sameTeam(p,player))map.set(p.id,p)};
 if(published.length){published.forEach(add);}
 else{
  const seasonRecords=[...(records||[]),...(schedule||[])].filter(m=>m?.official===true&&m.season===match.season).sort((a,b)=>(Number(a.updatedAt)||0)-(Number(b.updatedAt)||0));
  seasonRecords.forEach(m=>(m.players||[]).forEach(add));
 }
 add(player);
 const members=[...map.values()];
 // Always keep the featured player in the lineup, even with roster changes.
 return members.length>4?[...members.filter(p=>p.id!==player.id).slice(0,3),player]:members;
}
export function matchProgress(match,settings,override=null){
 if(!match)return {current:null,total:null};
 const cfg=settings?.[match.season]?.stages?.[match.stage]?.maxMatches;
 const total=Number.isInteger(override)&&override>=match.matchNumber?override:Number.isInteger(cfg)&&cfg>=match.matchNumber&&cfg<=999?cfg:null;
 return {current:match.matchNumber,total};
}

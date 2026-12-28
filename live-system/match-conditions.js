// Broadcast-only hypothetical result conditions, never a playing aid.
import {calculateWin} from "./mahjong-engine.js";
const vals=x=>Array.isArray(x)?x:Object.values(x||{});
const rank=(scores,i)=>1+scores.filter(s=>s>scores[i]).length;
const pt=n=>(n/10).toFixed(1);
const fmt=n=>n.toLocaleString("ja-JP");
const teamId=p=>String(p.teamId||p.teamName||p.team||"");
export function projectedTeamTotals(players,scores,baseline,deposit=0){
 if(!baseline)return null;
 const totals={...baseline},order=players.map((_,i)=>i).sort((a,b)=>scores[b]-scores[a]||Number(players[a].initialSeat??a)-Number(players[b].initialSeat??b));
 const adjusted=[...scores];adjusted[order[0]]+=deposit;
 const points=[500,100,-100,-300];
 for(let start=0;start<4;){
  let end=start+1;while(end<4&&adjusted[order[end]]===adjusted[order[start]])end++;
  const pool=points.slice(start,end).reduce((a,b)=>a+b,0),n=end-start,base=Math.floor(pool/n);
  for(let j=start;j<end;j++){const i=order[j],id=teamId(players[i]);if(!Object.hasOwn(totals,id))return null;totals[id]+=base+(j-start<pool-base*n?1:0)+(adjusted[i]-30000)/100;}
  start=end;
 }
 return totals;
}
export function baselineTeams({season,stage,matchId,players,records,schedule,settings}){
 if(!matchId||!stage||Number(season)<4||!Array.isArray(players)||!records||!schedule||!settings)return null;
 const roster=vals(settings[season]?.teamRoster),cards=vals(schedule).filter(m=>m?.season===Number(season)&&m.stage===stage);
 const totals=Object.create(null);
 for(const p of [...(stage==="regular"?roster:[]),...cards.flatMap(m=>vals(m.players)),...players])if(teamId(p))totals[teamId(p)]=0;
 for(const m of vals(records)){
  if(m?.season!==Number(season)||m.stage!==stage||m.matchId===matchId||m.official!==true)continue;
  const ps=vals(m.players);if(ps.length!==4||ps.some(p=>!teamId(p)||!Number.isSafeInteger(p.points10)))return null;
  for(const p of ps)totals[teamId(p)]=(totals[teamId(p)]??0)+p.points10;
 }
 if(Object.keys(totals).length<(stage==="regular"?8:4)||players.some(p=>!Object.hasOwn(totals,teamId(p))))return null;
 return totals;
}
const teamRank=(t,id)=>t?1+Object.values(t).filter(v=>v>t[id]).length:null;
const possible=(dealer,method,honba,kyotaku)=>{
 const moves=new Map();
 for(let han=1;han<=13;han++)for(const fu of [20,25,30,40,50,60,70,80,90,100,110]){
  if(fu===20&&(method==="ron"||han<2)||fu===25&&han<(method==="ron"?2:3))continue;
  const p=calculateWin({han,fu,dealer,method,honba,kyotaku});moves.set(JSON.stringify(p),p);
 }
 const y=calculateWin({han:1,fu:30,yakuman:1,dealer,method,honba,kyotaku});moves.set(JSON.stringify(y),y);
 return [...moves.values()].sort((a,b)=>a.total-b.total);
};
export function allLastConditions({players,honba=0,kyotaku=0,teamTotals=null}){
 if(!Array.isArray(players)||players.length!==4||players.some(p=>!Number.isInteger(p.score)))return [];
 const scores=players.map(p=>p.score),base=projectedTeamTotals(players,scores,teamTotals,kyotaku*1000),dealer=players.findIndex(p=>p.seat==="東");if(dealer<0)return [];
 return players.map((p,i)=>{
  const r=rank(scores,i),tr=teamRank(base,teamId(p)),best={match:[],team:[]};
  for(const method of ["ron","tsumo"]){
   const payers=method==="ron"?players.map((_,j)=>j).filter(j=>j!==i):[-1];
   let match=null,team=null;
   for(const move of possible(i===dealer,method,honba,kyotaku)){
    for(const payer of payers){
     const next=[...scores];next[i]+=move.total;
     if(method==="ron")next[payer]-=move.ron+move.honba;
     else for(let j=0;j<4;j++)if(j!==i)next[j]-=(move.each??(j===dealer?move.parent:move.child))+move.eachHonba;
     const label=method==="ron"?players[payer].name+"から "+fmt(move.ron)+"ロン":move.each!=null?fmt(move.each)+"オール":fmt(move.child)+"/"+fmt(move.parent)+"ツモ";
     const nr=rank(next,i),t=projectedTeamTotals(players,next,teamTotals),nt=teamRank(t,teamId(p));
     if(nr<r&&!match)match=label+" → "+nr+"位";
     if(tr!=null&&nt<tr&&!team)team=label+" → "+nt+"位";
    }
    if((match||r===1)&&(team||tr==null||tr===1))break;
   }
   if(match)best.match.push(match);if(team)best.team.push(team);
  }
  return {id:String(p.id),name:p.name,team:p.team||p.teamName||"",rank:r,teamRank:tr,
   matchText:r===1?"現状1位":best.match.join(" / ")||"単独役満以内では条件なし",
   teamText:tr==null?"確定成績待ち":tr===1?"現状1位":best.team.join(" / ")||"単独役満以内では条件なし"};
 });
}
export function pregameConditions(rows,stage,semi=false){
 const active=rows.filter(r=>!r.eliminated&&Number.isSafeInteger(r.total10));
 const cut=stage==="final"?[["優勝",1]]:stage==="semifinal"?[["FINAL",4]]:semi?[["FINAL",4],["SEMI",6]]:[["FINAL",4]];
 return new Map(active.map(row=>[row.id,cut.map(([label,k])=>{
  const other=active.filter(t=>t.id!==row.id).sort((a,b)=>b.total10-a.total10)[k-1];
  if(!other)return label+" 圏内";
  const gap=other.total10-row.total10+1;
  return label+" "+(gap>0?"+"+pt(gap)+"pt 必要":gap===0?"±0.0pt":pt(-gap)+"pt 差の余裕");
 })]));
}
export async function readConditionBaseline(meta,rehearsal=false){
 const root="https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app/statistics/"+(rehearsal?"rehearsal/":"");
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),5000);
 try{
  const [records,schedule,settings]=await Promise.all(["officialMatches","schedule","competitionSettings"].map(async key=>{
   const r=await fetch(root+key+".json",{signal:ctrl.signal,credentials:"omit",cache:"no-store"});if(!r.ok)throw Error("成績取得不可");return await r.json();
  }));
  return baselineTeams({...meta,records:records??{},schedule,settings});
 }catch{return null;}finally{clearTimeout(timer);}
}

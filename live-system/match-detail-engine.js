import {parseCSV,readSeason3Regular} from "./standings-engine.js?v=2";
export const int=v=>Number.isInteger(v);
const list=v=>Object.values(v||{});
// Optional public detail. A missing/inconsistent timeline must never stop the existing result save.
export function makePublicMatchDetail(match){
  try{
    const roster=list(match.players),results=list(match.results),hands=list(match.hands);
    if(roster.length!==4||results.length!==4||!hands.length)return null;
    const ids=roster.map(p=>p.id);
    if(new Set(ids).size!==4)return null;
    const read=(seats,values)=>ids.map(id=>values[seats.findIndex(p=>p.id===id)]);
    const final=ids.map(id=>results.find(r=>r.id===id)?.score);
    if(!final.every(int))return null;
    const steps=[{label:"開始前",scores:ids.map(()=>25000)}];
    for(const h of hands){
      const seats=list(h.players),after=list(h.scoresAfter);
      if(seats.length!==4||after.length!==4||!after.every(int)||!ids.every(id=>seats.some(p=>p.id===id)))return null;
      const r=h.result;
      if(!r||!["win","draw"].includes(r.type))return null;
      steps.push({label:String(h.round||("第"+h.handNumber+"局")),scores:read(seats,after),
        result:r.type==="draw"?"流局":String(seats[r.winner]?.name||"")+" "+(r.method==="tsumo"?"ツモ":"ロン")});
    }
    if(steps.at(-1).scores.some((s,i)=>s!==final[i]))steps.push({label:"最終素点",scores:final,result:"終局時の調整"});
    return {playerIds:ids,steps};
  }catch{return null;}
}
function objects(csv,required){
  const [header,...rows]=parseCSV(csv),h=header.map(s=>s.replace(/^\uFEFF/,"").trim());
  if(required.some(k=>!h.includes(k)))throw Error("公開データの列が不足しています");
  return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,String(r[i]??"").trim()])));
}
function num(s){return s===undefined||s===""?null:Number(String(s).replaceAll(",",""));}
const blankStats=()=>({rounds:0,wins:0,deals:0,riichiCount:0,openRounds:0,draws:0,winPointsRecorded:0,dealPoints:0});
export function readLegacyMatchDetails(matchCsv,handCsv){
  readSeason3Regular(matchCsv);
  const rows=objects(matchCsv,["試合番号","選手","チーム","リーグポイント","素点","着順"]),games=new Map();
  for(const r of rows){
    const n=num(r["試合番号"]),name=r["選手"],team=r["チーム"];if(!int(n)||n<1||n>112||!name||!team)continue;
    const p={id:name,teamName:team,name,points10:Math.round(num(r["リーグポイント"])*10),score:num(r["素点"]),rank:num(r["着順"])};
    if(!int(p.score)||!int(p.rank)||p.rank<1||p.rank>4||num(r["リーグポイント"])===null||!int(p.points10))throw Error("試合の成績が不正です");
    if(!games.has(n))games.set(n,{matchId:"S3-LEGACY-"+n,season:3,stage:"regular",official:true,matchNumber:n,section:Math.ceil(n/4),table:(r["卓"]?.replace("卓","")||((n<=96?(n-1)%2:Math.floor(((n-1)%4)/2))===0?"A":"B")),players:[]});
    games.get(n).players.push(p);
  }
  if(games.size!==112||[...games.values()].some(g=>g.players.length!==4||new Set(g.players.map(p=>p.id)).size!==4))throw Error("3期の112試合を確認できません");
  if(!handCsv)return [...games.values()];
  let hands;
  try{hands=objects(handCsv,["試合番号","局","選手","行動","和了点","失点","流局支出","立直棒支出","オーラス立直棒分配"]);}catch{return [...games.values()];}
  const blocks=new Map();let current=null;
  for(const r of hands){const g=num(r["試合番号"]);if(!games.has(g)||!r["選手"])continue;
    if(r["局"]){current={g,label:r["局"],rows:[]};if(!blocks.has(g))blocks.set(g,[]);blocks.get(g).push(current);}
    if(current?.g===g)current.rows.push(r);
  }
  for(const [n,g] of games){
    const ids=g.players.map(p=>p.id),bs=blocks.get(n);
    if(!bs?.length||bs.some(b=>b.rows.length!==4||new Set(b.rows.map(r=>r["選手"])).size!==4||b.rows.some(r=>!ids.includes(r["選手"]))))continue;
    const totals=Object.fromEntries(ids.map(id=>[id,blankStats()])),scores=ids.map(()=>25000),steps=[{label:"開始前",scores:[...scores]}];
    let valid=true;
    for(const b of bs){
      const draw=b.rows.some(r=>r["行動"].includes("流局")),winner=b.rows.find(r=>r["行動"].includes("和了"));
      for(const r of b.rows){
        const i=ids.indexOf(r["選手"]),p=totals[ids[i]],a=r["行動"];
        const vals=["和了点","失点","流局支出","立直棒支出","オーラス立直棒分配"].map(k=>num(r[k])??0);
        if(!vals.every(int)){valid=false;break;}
        const [win,deal,drawDelta,riichi,deposit]=vals;
        scores[i]+=win-deal+drawDelta+riichi+deposit;
        p.rounds++;if(a.includes("和了")){p.wins++;p.winPointsRecorded+=win;}
        if(a.includes("放銃")){p.deals++;p.dealPoints+=deal;}
        if(a.includes("立直"))p.riichiCount++;
        if(a.includes("副露"))p.openRounds++;
        if(draw)p.draws++;
      }
      if(!valid)break;
      steps.push({label:b.label,scores:[...scores],result:draw?"流局":winner?winner["選手"]+" 和了":"局結果"});
    }
    if(!valid||scores.some((v,i)=>v!==g.players[i].score))continue;
    g.players=g.players.map(p=>({...p,...totals[p.id]}));g.recordedHands=bs.length;g.detail={playerIds:ids,steps};
  }
  return [...games.values()];
}
export function isMatchSummary(m){
  return m?.official===true&&int(m.season)&&["regular","semifinal","final"].includes(m.stage)&&int(m.matchNumber)&&typeof m.matchId==="string"&&Array.isArray(m.players)&&m.players.length===4&&new Set(m.players.map(p=>p.id)).size===4&&m.players.every(p=>p.id&&p.name&&int(p.rank)&&p.rank>=1&&p.rank<=4&&int(p.score)&&int(p.points10));
}
export function readDetail(m){
  const d=m?.detail;
  if(!d||!Array.isArray(d.playerIds)||d.playerIds.length!==4||new Set(d.playerIds).size!==4||!d.playerIds.every(id=>m.players.some(p=>p.id===id))||!Array.isArray(d.steps)||d.steps.length<2||d.steps.some(s=>typeof s.label!=="string"||!Array.isArray(s.scores)||s.scores.length!==4||!s.scores.every(int)))return null;
  if(d.steps.at(-1).scores.some((v,i)=>m.players.find(p=>p.id===d.playerIds[i])?.score!==v))return null;
  return d;
}

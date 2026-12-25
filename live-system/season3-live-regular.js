// 3rd Season regular: published match/hand data + verified 108-match baseline.
import {parseCSV,readSeason3Regular,SEASON3_REGULAR_URL} from "./standings-engine.js?v=2";
import {SEASON3_STATS,SEASON3_STATS_META} from "./historical-stats-season3.js";
import {getHistoricalPlayerByName} from "./historical-players.js";
export const SEASON3_HAND_URL=SEASON3_REGULAR_URL.replace("gid=1001379806","gid=393211329");
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==""&&Number.isFinite(Number(String(v).replaceAll(",","")));
const number=v=>numeric(v)?Number(String(v).replaceAll(",","")):null;
const idFor=name=>getHistoricalPlayerByName(name==="こぱちそ"?"こばちそ":name,3)?.id||"R3:"+name;
function objects(text,required){
  const [h,...rows]=parseCSV(text),head=h.map(x=>x.replace(/^\uFEFF/,"").trim());
  if(required.some(x=>!head.includes(x)))throw Error("公開データの列が不足しています");
  return rows.map(r=>Object.fromEntries(head.map((x,i)=>[x,(r[i]||"").trim()])));
}
const HAND_SUM=["rounds","wins","tsumoWins","ronWins","deals","riichiCount","riichiWins","riichiDeals","openRounds","openWins","damatenWins","draws","tenpaiDraws","winPointsRecorded","dealPoints"];
const maxFields=["maxWinPoints","maxDealPoints"];
const plus=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a+b:null;
const maximum=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Math.max(a,b):null;
function initHand(){return Object.fromEntries([...HAND_SUM,...maxFields].map(k=>[k,0]));}
function applyHand(rows,late){
  const draw=rows.some(r=>r["行動"].includes("流局"));
  for(const r of rows){
    const p=late.get(idFor(r["選手"])),a=r["行動"],v=number(r["和了点"]),loss=number(r["失点"]);
    if(!p)continue;
    p.rounds++;
    const riichi=a.includes("立直"),open=a.includes("副露"),win=a.includes("和了"),deal=a.includes("放銃");
    if(riichi)p.riichiCount++;
    if(open)p.openRounds++;
    if(win){
      p.wins++;
      if(riichi)p.riichiWins++;else if(open)p.openWins++;else p.damatenWins++;
      if(a.includes("ツモ"))p.tsumoWins=plus(p.tsumoWins,1);
      else if(a.includes("ロン"))p.ronWins=plus(p.ronWins,1);
      else{p.tsumoWins=null;p.ronWins=null;}
      p.winPointsRecorded=plus(p.winPointsRecorded,v);
      p.maxWinPoints=maximum(p.maxWinPoints,v);
    }
    if(deal){
      p.deals++;if(riichi)p.riichiDeals++;
      p.dealPoints=plus(p.dealPoints,loss);
      p.maxDealPoints=maximum(p.maxDealPoints,loss);
    }
    if(draw){
      p.draws++;
      const pay=number(r["流局支出"]);
      if(/ノーテン|不聴|ノー聴/.test(a)||pay<0){}
      else if(/テンパイ|聴牌/.test(a)||riichi||pay>0)p.tenpaiDraws=plus(p.tenpaiDraws,1);
      else p.tenpaiDraws=null;
    }
  }
}
export function buildRegularLive(matchText,handText){
  const regular=readSeason3Regular(matchText);
  const rows=objects(matchText,["試合番号","選手","チーム","素点","着順","リーグポイント"]);
  const matches=new Map(),totals=new Map(),late=new Map(),missing=new Set();
  for(const r of rows){
    const g=number(r["試合番号"]),name=r["選手"],team=r["チーム"],id=idFor(name);
    if(!Number.isInteger(g)||g<1||g>112||!name||!team)continue;
    const score=number(r["素点"]),rank=number(r["着順"]),pt=number(r["リーグポイント"]);
    if(!Number.isInteger(score)||!Number.isInteger(rank)||rank<1||rank>4||pt===null)throw Error("3期の試合結果の形式が不正です");
    if(!matches.has(g))matches.set(g,new Set());
    if(matches.get(g).has(id))throw Error("3期選手の試合記録が重複しています");
    matches.get(g).add(id);
    if(!totals.has(id))totals.set(id,{playerId:id,name,team,season:3,games:0,points10:0,rankCounts:[0,0,0,0],finalScoreSum:0,highestScore:null,lateGames:0});
    const p=totals.get(id);p.games++;p.points10+=Math.round(pt*10);p.rankCounts[rank-1]++;p.finalScoreSum+=score;p.highestScore=p.highestScore===null?score:Math.max(p.highestScore,score);
    if(g>SEASON3_STATS_META.matches){p.lateGames++;if(!late.has(id))late.set(id,initHand());}
  }
  if(matches.size!==112||[...matches.values()].some(x=>x.size!==4))throw Error("3期の全112試合の選手データが確認できません");
  let complete=true;
  try{
    if(!handText)throw Error("局データが取得できません");
    const hands=objects(handText,["試合番号","局","選手","行動","和了点","失点","流局支出"]);
    const blocks=new Map();let current=null;
    for(const r of hands){
      const g=number(r["試合番号"]);
      if(!g||g<=SEASON3_STATS_META.matches||g>112||!r["選手"])continue;
      if(r["局"]){current={g,rows:[]};if(!blocks.has(g))blocks.set(g,[]);blocks.get(g).push(current);}
      if(current?.g===g)current.rows.push(r);
    }
    for(let g=SEASON3_STATS_META.matches+1;g<=112;g++){
      const roster=matches.get(g),game=blocks.get(g)||[];
      if(!game.length||game.some(b=>b.rows.length!==4||new Set(b.rows.map(r=>idFor(r["選手"]))).size!==4||b.rows.some(r=>!roster.has(idFor(r["選手"]))))){
        complete=false;for(const id of roster)missing.add(id);continue;
      }
      game.forEach(b=>applyHand(b.rows,late));
    }
  }catch{complete=false;for(const id of late.keys())missing.add(id);}
  const stats={};
  for(const [id,p] of totals){
    const baseline=SEASON3_STATS[id],extra=late.get(id),oldGames=p.games-p.lateGames;
    const merged={...(baseline||{}),...p};
    const isBaselineValid=baseline?.games===oldGames||(!baseline&&oldGames===0);
    for(const k of HAND_SUM)merged[k]=!isBaselineValid||missing.has(id)?null:extra?plus(baseline?.[k]??(oldGames===0?0:null),extra[k]):baseline?.[k]??null;
    for(const k of maxFields)merged[k]=!isBaselineValid||missing.has(id)?null:extra?maximum(baseline?.[k]??(oldGames===0?0:null),extra[k]):baseline?.[k]??null;
    if(extra){merged.officialWinPointsRecorded=null;merged.depositNet=null;}
    stats[id]=merged;
  }
  return {...regular,fullStats:stats,regularMeta:{...SEASON3_STATS_META,matches:112,recordedPlayerMatches:448,lastSection:28,provisional:!complete,partialHandData:!complete,players:Object.keys(stats).length}};
}

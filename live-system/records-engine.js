// Ranking from the same official statistics as the source page; no separate persisted totals.
const lowerKeys=new Set(["averageRank","fourthCount","deals","dealRate","riichiDealRate","averageDealPoints","maxDealPoints"]);
const fewGames=new Set(["points","points10","firstCount","secondCount","thirdCount","fourthCount","firstRate"]);
const moreGames=new Set(["fourthAvoidance","fourthAvoidanceRate"]);
export const validNumber=v=>typeof v==="number"&&Number.isFinite(v);
export const playerKey=p=>String(p.playerId??p.id??(p.team+"\u0000"+p.name));
export function metric(key,label,type,read=p=>p[key]){
  return {key,label,type,read,lower:lowerKeys.has(key)};
}
export function rankRecords(players,def){
  const rows=players.map(player=>({player,value:def.read(player),id:playerKey(player)}))
    .filter(x=>validNumber(x.value));
  const games=p=>validNumber(p.games)?p.games:0;
  const topCount=p=>p.rankCounts?.[0]??p.firstCount??0;
  function compare(a,b){
    const primary=def.lower?a.value-b.value:b.value-a.value;
    if(primary)return primary;
    if(fewGames.has(def.key)){
      const diff=games(a.player)-games(b.player);if(diff)return diff;
      if(def.key==="points"||def.key==="points10")return topCount(b.player)-topCount(a.player);
    }
    if(moreGames.has(def.key))return games(b.player)-games(a.player);
    return 0;
  }
  rows.sort((a,b)=>compare(a,b)||a.player.name.localeCompare(b.player.name,"ja")||a.id.localeCompare(b.id));
  let rank=0,last=0;
  for(let i=0;i<rows.length;i++){
    if(!i||compare(rows[i-1],rows[i]))rank=i+1;
    rows[i].rank=rank;
  }
  for(let i=rows.length-1;i>=0;i--){
    if(i===rows.length-1||compare(rows[i],rows[i+1]))last=rows.length-i;
    rows[i].bottomRank=last;
  }
  return rows;
}
export function recordFormat(v,type){
  if(!validNumber(v))return "—";
  if(type==="rate")return (v*100).toFixed(1)+"%";
  if(type==="decimal")return v.toFixed(2);
  if(type==="point"||type==="point10"){
    const n=type==="point10"?v/10:v;
    return (n>0?"+":"")+n.toFixed(1)+" pt";
  }
  return Math.round(v).toLocaleString("ja-JP");
}
export const STAGE_METRICS=[
  metric("points10","総ポイント","point10"),metric("games","出場試合数","int"),
  ...["firstCount","secondCount","thirdCount","fourthCount"].map((key,i)=>metric(key,(i+1)+"着","int",p=>p.rankCounts?.[i])),
  metric("averageRank","平均順位","decimal"),metric("firstRate","トップ率","rate",p=>p.games>0&&validNumber(p.rankCounts?.[0])?p.rankCounts[0]/p.games:null),
  metric("fourthAvoidance","4着回避率","rate"),metric("winRate","和了率","rate"),metric("dealRate","放銃率","rate"),
  metric("riichiRate","立直率","rate"),metric("averageWinPoints","平均和了打点","int"),
  metric("averageDealPoints","平均放銃打点","int"),metric("highestScore","最高スコア","int")
];

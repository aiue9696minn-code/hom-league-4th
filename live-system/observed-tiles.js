// Display aid for a designated spectator. Concealed tiles used for calculation
// stay local; only explicitly selected waits and observed open groups are saved.
export const TILE_TYPES=Object.freeze([...["m","p","s"].flatMap(s=>Array.from({length:9},(_,i)=>(i+1)+s)),...Array.from({length:7},(_,i)=>(i+1)+"z")]);
const valid=id=>TILE_TYPES.includes(id);
const arr=value=>Array.isArray(value)?value:Object.values(value||{});
const idx=id=>TILE_TYPES.indexOf(id);
export function parseObservedNotation(text){
  text=String(text||"").toLowerCase().replace(/[\s,，、]/g,"");
  let rest=text,tiles=[];
  while(rest){const m=/^([0-9]+)([mpsz])/.exec(rest);if(!m)throw Error("牌の指定は 123m456p77z の形式で入力してください");for(const raw of m[1]){const id=(raw==="0"&&m[2]!=="z"?"5":raw)+m[2];if(!valid(id))throw Error("不正な牌です："+id);tiles.push(id)}rest=rest.slice(m[0].length);}
  return tiles;
}
export function inferMeld(ids){
  ids=arr(ids);
  if(![3,4].includes(ids.length)||ids.some(id=>!valid(id)))throw Error("副露牌は3枚（チー・ポン）または4枚（明槓）です");
  const sorted=[...ids].sort((a,b)=>idx(a)-idx(b));
  if(sorted.every(id=>id===sorted[0]))return {type:ids.length===4?"kan":"pon",tiles:sorted};
  if(sorted.length===3&&sorted.every(id=>id[1]===sorted[0][1])&&sorted[0][1]!=="z"&&Number(sorted[1][0])===Number(sorted[0][0])+1&&Number(sorted[2][0])===Number(sorted[0][0])+2)return {type:"chi",tiles:sorted};
  throw Error("副露牌の組み合わせが不正です");
}
export const MELD_SOURCES=Object.freeze(["unknown","left","opposite","right"]);
export const SOURCE_NAMES=Object.freeze({unknown:"不明",left:"上家",opposite:"対面",right:"下家"});
// The called tile is placed at the left, middle, or right according to
// the caller's seat perspective, not the fixed broadcast card position.
export function layoutMeld(meld){
 const {tiles,from="unknown",calledTile}=meld;
 const upright=tiles.map(id=>({id,called:false}));
 if(from==="unknown"||!calledTile)return upright;
 const i=tiles.indexOf(calledTile);if(i<0)return upright;
 const others=[...upright];others.splice(i,1);
 const at=from==="left"?0:from==="right"?others.length:1;
 others.splice(at,0,{id:calledTile,called:true});
 return others;
}
export function normalizeObserved({waits=[],melds=[],furiten="unknown"}={}){
  waits=arr(waits);melds=arr(melds);
  if(waits.length>13||waits.some(id=>!valid(id))||new Set(waits).size!==waits.length)throw Error("待ち牌は重複なしで13種類までです");
  if(melds.length>4)throw Error("副露は4組までです");
  if(!["unknown","no","yes"].includes(furiten))furiten="unknown";
  const groups=melds.map(m=>{
    const g=inferMeld(m?.tiles);
    if(m.type&&m.type!==g.type)throw Error("副露の種類が一致しません");
    const from=m.from??"unknown";if(!MELD_SOURCES.includes(from))throw Error("鳴いた相手が不正です");
    if(g.type==="chi"&&from!=="unknown"&&from!=="left")throw Error("チーは上家からのみです");
    const calledTile=m.calledTile??null;
    if(calledTile!==null&&!g.tiles.includes(calledTile))throw Error("鳴いた牌は副露内から選んでください");
    return {...g,from,...(calledTile?{calledTile}:{})};
  });
  const all=groups.flatMap(g=>g.tiles);
  if(all.some(id=>all.filter(x=>x===id).length>4))throw Error("同じ牌は4枚までです");
  return {waits:[...waits].sort((a,b)=>idx(a)-idx(b)),melds:groups,furiten:waits.length?furiten:"unknown"};
}
function sets(c,needed){
  const i=c.findIndex(n=>n>0);
  if(i<0)return needed===0;
  if(needed<=0)return false;
  if(c[i]>=3){c[i]-=3;const yes=sets(c,needed-1);c[i]+=3;if(yes)return true;}
  if(i<27&&i%9<=6&&c[i+1]&&c[i+2]){c[i]--;c[i+1]--;c[i+2]--;const yes=sets(c,needed-1);c[i]++;c[i+1]++;c[i+2]++;if(yes)return true;}
  return false;
}
function complete(c,m){
  if(m===0){
    if(c.filter(n=>n===2).length===7&&c.every(n=>n===0||n===2))return true;
    const terminals=[0,8,9,17,18,26,27,28,29,30,31,32,33];
    if(terminals.every(i=>c[i]>0)&&terminals.some(i=>c[i]===2)&&c.every((n,i)=>terminals.includes(i)||n===0))return true;
  }
  for(let i=0;i<34;i++)if(c[i]>=2){c[i]-=2;const yes=sets(c,4-m);c[i]+=2;if(yes)return true;}
  return false;
}
// Shape-based waits: does not determine yaku, furiten, or remaining wall counts.
export function calculateObservedWaits(concealed,melds=[]){
  const groups=normalizeObserved({melds}).melds;
  concealed=arr(concealed);
  if(concealed.length!==13-3*groups.length||concealed.some(id=>!valid(id)))throw Error("観戦で確認したツモ前の手牌を "+(13-3*groups.length)+" 枚入力してください（暗槓は現在未対応）");
  const c=Array(34).fill(0),used=Array(34).fill(0);
  for(const id of concealed){c[idx(id)]++;used[idx(id)]++}
  for(const g of groups)for(const id of g.tiles)used[idx(id)]++;
  if(used.some(n=>n>4))throw Error("同じ牌は4枚までです");
  const waits=[];
  for(let i=0;i<34;i++)if(used[i]<4){c[i]++;if(complete(c,groups.length))waits.push(TILE_TYPES[i]);c[i]--;}
  return waits;
}

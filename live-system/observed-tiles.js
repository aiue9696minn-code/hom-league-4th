// Display aid for a designated spectator. Concealed tiles used for calculation
// stay local; only explicitly selected waits and observed open groups are saved.
export const TILE_TYPES=Object.freeze([...["m","p","s"].flatMap(s=>Array.from({length:9},(_,i)=>(i+1)+s)),...Array.from({length:7},(_,i)=>(i+1)+"z")]);
export const MELD_TILE_TYPES=Object.freeze([...TILE_TYPES,"0m","0p","0s"]);
export const baseTile=id=>typeof id==="string"&&/^0[mps]$/.test(id)?"5"+id[1]:id;
export const MELD_LABELS=Object.freeze({chi:"チー",pon:"ポン",kan:"大明槓",daiminkan:"大明槓",ankan:"暗槓",kakan:"加槓"});
export const isOpenMeld=g=>g?.type!=="ankan";
export function winBlockReason(player,method){
 if(player?.yakuStatus==="no")return "役なしのため和了できません";
 if(method==="ron"&&player?.furiten==="yes")return "フリテンのためロンできません";
 return "";
}
const valid=id=>TILE_TYPES.includes(id);
const validMeld=id=>MELD_TILE_TYPES.includes(id);
const arr=value=>Array.isArray(value)?value:Object.values(value||{});
const idx=id=>TILE_TYPES.indexOf(id);
export function parseObservedNotation(text){
  text=String(text||"").toLowerCase().replace(/[\s,，、]/g,"");
  let rest=text,tiles=[];
  while(rest){const m=/^([0-9]+)([mpsz])/.exec(rest);if(!m)throw Error("牌の指定は 123m456p77z の形式で入力してください");for(const raw of m[1]){const id=(raw==="0"&&m[2]!=="z"?"5":raw)+m[2];if(!valid(id))throw Error("不正な牌です："+id);tiles.push(id)}rest=rest.slice(m[0].length);}
  return tiles;
}
export function inferMeld(ids,kind){
  ids=arr(ids);
  if(![3,4].includes(ids.length)||ids.some(id=>!validMeld(id)))throw Error("副露牌は3枚または4枚です");
  const sorted=[...ids].sort((a,b)=>idx(baseTile(a))-idx(baseTile(b))||a.localeCompare(b));
  const base=sorted.map(baseTile);
  if(base.every(id=>id===base[0])){
    if(ids.length===3){if(kind&&kind!=="pon")throw Error("ポンは3枚です");return {type:"pon",tiles:sorted};}
    const type=kind==="kan"||!kind?"daiminkan":kind;
    if(!["daiminkan","ankan","kakan"].includes(type))throw Error("槓の種類を指定してください");
    return {type,tiles:sorted};
  }
  if(sorted.length===3&&base.every(id=>id[1]===base[0][1])&&base[0][1]!=="z"&&Number(base[1][0])===Number(base[0][0])+1&&Number(base[2][0])===Number(base[0][0])+2){
    if(kind&&kind!=="chi")throw Error("チーの組み合わせです");return {type:"chi",tiles:sorted};
  }
  throw Error("副露牌の組み合わせが不正です");
}
export const MELD_SOURCES=Object.freeze(["unknown","left","opposite","right"]);
export const SOURCE_NAMES=Object.freeze({unknown:"不明",left:"上家",opposite:"対面",right:"下家"});
// The called tile is placed at the left, middle, or right according to
// the caller's seat perspective, not the fixed broadcast card position.
export function layoutMeld(meld){
 const {tiles,from="unknown",calledTile}=meld;
 const upright=tiles.map((id,i)=>({id,called:false,concealed:meld.type==="ankan"&&(i===0||i===tiles.length-1)}));
 if(from==="unknown"||!calledTile)return upright;
 const i=tiles.indexOf(calledTile);if(i<0)return upright;
 const others=[...upright];others.splice(i,1);
 const at=from==="left"?0:from==="right"?others.length:1;
 others.splice(at,0,{id:calledTile,called:true});
 return others;
}
export function normalizeObserved({waits=[],melds=[],furiten="unknown",yakuStatus="unknown"}={}){
  waits=arr(waits);melds=arr(melds);
  if(waits.length>13||waits.some(id=>!valid(id))||new Set(waits).size!==waits.length)throw Error("待ち牌は重複なしで13種類までです");
  if(melds.length>4)throw Error("副露は4組までです");
  if(!["unknown","no","yes"].includes(furiten))furiten="unknown";
  const groups=melds.map(m=>{
    const g=inferMeld(m?.tiles,m?.type);
    const from=m.from??"unknown";if(!MELD_SOURCES.includes(from))throw Error("鳴いた相手が不正です");
    if(g.type==="chi"&&from!=="unknown"&&from!=="left")throw Error("チーは上家からのみです");
    if(g.type==="ankan")return {...g,from:"unknown"};
    const calledTile=m.calledTile??null;
    if(calledTile!==null&&!g.tiles.includes(calledTile))throw Error("鳴いた牌は副露内から選んでください");
    return {...g,from,...(calledTile?{calledTile}:{})};
  });
  const all=groups.flatMap(g=>g.tiles.map(baseTile));
  if(all.some(id=>all.filter(x=>x===id).length>4))throw Error("同じ牌は4枚までです");
  return {waits:[...waits].sort((a,b)=>idx(a)-idx(b)),melds:groups,furiten:waits.length?furiten:"unknown",yakuStatus:waits.length&&["yes","no"].includes(yakuStatus)?yakuStatus:"unknown"};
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
  concealed=arr(concealed).map(baseTile);
  if(concealed.length!==13-3*groups.length||concealed.some(id=>!valid(id)))throw Error("観戦で確認したツモ前の手牌を "+(13-3*groups.length)+" 枚入力してください");
  const c=Array(34).fill(0),used=Array(34).fill(0);
  for(const id of concealed){c[idx(id)]++;used[idx(id)]++}
  for(const g of groups)for(const id of g.tiles)used[idx(baseTile(id))]++;
  if(used.some(n=>n>4))throw Error("同じ牌は4枚までです");
  const waits=[];
  for(let i=0;i<34;i++)if(used[i]<4){c[i]++;if(complete(c,groups.length))waits.push(TILE_TYPES[i]);c[i]--;}
  return waits;
}


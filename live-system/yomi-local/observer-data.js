// HOM.LEAGUE local interchange format. This is NOT a Mahjong Soul API schema.
// Only import data that the league is authorized to access, as a spectator.
import {SEATS} from "./analysis.js";
import {MELD_TILE_TYPES,inferMeld,baseTile} from "./observed-tiles.js";
const VALID=new Set(MELD_TILE_TYPES);
const POS=["bottom","right","top","left"];
const KINDS=new Set(["chi","pon","ankan","kakan","daiminkan"]);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function tiles(a,max,unknown=false){
 if(!Array.isArray(a)||a.length>max||a.some(t=>!VALID.has(t)&&!(unknown&&t===null)))throw Error("牌データの形式が不正です");
 return [...a];
}
function record(place,tile){return {place,tile,p:tile===null?0:1};}
export function importObserverData(raw){
 if(!raw||raw.schema!=="homleague.observer.v1")throw Error("HOM.LEAGUEのデータ連携形式ではありません");
 if(!["A","B"].includes(raw.table)||typeof raw.round!=="string"||! /^[東南西北][1-4]局$/.test(raw.round)||!integer(raw.honba,0,99)||!integer(raw.riichiSticks,0,100))throw Error("卓・局・本場・供託データが不正です");
 if(!Array.isArray(raw.players)||raw.players.length!==4)throw Error("4人分の観戦データが必要です");
 const result={source:"authorized-json",tiles:[],meta:{table:raw.table,round:raw.round,honba:raw.honba,riichiSticks:raw.riichiSticks,players:{}},explicitMelds:{}};
 const dora=tiles(raw.doraIndicators,5,true);result.tiles.push(...dora.map(t=>record("ドラ表示",t)));
 for(let i=0;i<POS.length;i++){
  const matches=raw.players.filter(p=>p&&p.position===POS[i]);if(matches.length!==1)throw Error("選手位置の指定が不正です");
  const p=matches[0],seat=SEATS[i];
  if(typeof p.name!=="string"||p.name.length>80||!integer(p.score,-1000000,1000000))throw Error("選手名・点数が不正です");
  if(!Array.isArray(p.melds)||p.melds.length>4)throw Error("副露データが不正です");
  const melds=p.melds.map(m=>{
   if(!m||!KINDS.has(m.type))throw Error("副露・槓の種類を明示してください");
   return inferMeld(tiles(m.tiles,4),m.type);
  });
  const hand=tiles(p.hand,14,true),river=tiles(p.river,30,true);
  const faceCount=13-3*melds.length;
  if(hand.length!==faceCount&&hand.length!==faceCount+1)throw Error("手牌枚数と副露数が一致しません");
  const all=[...hand,...melds.flatMap(m=>m.tiles)].filter(Boolean).map(baseTile);
  if(all.some(t=>all.filter(x=>x===t).length>4))throw Error("手牌と副露に同じ牌が5枚以上あります");
  result.meta.players[seat]={name:p.name,score:p.score};
  result.explicitMelds[seat]=melds;
  result.tiles.push(...hand.map(t=>record(seat+"の手牌",t)),...melds.flatMap(m=>m.tiles.map(t=>record(seat+"の鳴き",t))),...river.map(t=>record(seat+"の河",t)));
 }
 return result;
}

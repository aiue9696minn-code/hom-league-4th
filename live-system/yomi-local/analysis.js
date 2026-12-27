import {calculateObservedWaits,inferMeld,baseTile} from "./observed-tiles.js";
export const SEATS=["自分","下家","対面","上家"];
export const POSITIONS=["下側","右側","上側","左側"];
const ids=rs=>rs.map(r=>r.tile);
const valid=r=>r.tile&&Number(r.p)>=.8;
const norm=id=>baseTile(id);
export function splitMelds(tiles,wanted){
 const solutions=[];
 function rec(i,groups){
  if(i===tiles.length){if(groups.length===wanted)solutions.push(groups);return}
  if(groups.length>=wanted)return;
  for(const n of [3,4]){
   if(i+n>tiles.length)continue;
   try{const g=inferMeld(tiles.slice(i,i+n));rec(i+n,[...groups,g]);}catch{}
  }
 }
 rec(0,[]);
 return solutions.length===1?solutions[0]:null;
}
export function inferSeat(rows,seat,explicitMelds=null){
 const hand=rows.filter(r=>r.place===seat+"の手牌"),rawMeld=rows.filter(r=>r.place===seat+"の鳴き"),river=rows.filter(r=>r.place===seat+"の河");
 const reported=rows.filter(r=>r.place===seat+"の待ち"&&valid(r));
 const res={hand,rawMeld,river,reported,waits:[],melds:[],state:"hold",reason:"",furiten:"unknown"};
 if(!hand.length){res.reason="手牌未検出";return res}
 if([...hand,...rawMeld].some(r=>!valid(r))){res.reason="手牌・副露に判定保留あり";return res}
 let choices=[];
 for(let n=0;n<=4;n++){
  const expected=13-3*n,drawn=hand.length===expected+1;
  if(hand.length!==expected&&!drawn)continue;
  const groups=explicitMelds===null?splitMelds(ids(rawMeld),n):explicitMelds.length===n?explicitMelds:null;
  if(groups)choices.push({groups,drawn});
 }
 if(choices.length!==1){res.reason="手牌枚数・副露の組み合わせが未確定";return res}
 const {groups,drawn}=choices[0];res.melds=groups;
 if(drawn){res.reason="ツモ牌あり・打牌待ち（13枚相当になってから計算）";res.state="drawn";return res}
 try{res.waits=calculateObservedWaits(ids(hand),groups);res.state="ready";
  if(res.waits.some(w=>river.some(r=>valid(r)&&norm(r.tile)===w)))res.furiten="discard";
 }catch(e){res.reason=e.message}
 return res;
}

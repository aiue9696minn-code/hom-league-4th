// Four-player replay-only display. Counts are *unseen* copies, not live wall tiles.
import {inferSeat,SEATS,nextDora} from "./analysis.js";
import {TILE_TYPES,baseTile} from "./observed-tiles.js";
const valid=r=>TILE_TYPES.includes(baseTile(r.tile))&&Number(r.p)>=.8;
export function buildRehearsal(result,width=0){
 const rows=result.tiles, data=SEATS.map(s=>inferSeat(rows,s,result.explicitMelds?.[s]??null));
 const fourSeats=data.every(d=>d.hand.length>0);
 const dora=rows.filter(r=>r.place==="ドラ表示");
 const physical=rows.filter(r=>r.place==="ドラ表示"||SEATS.some(s=>["の手牌","の鳴き","の河"].some(t=>r.place===s+t)));
 const count=new Map(TILE_TYPES.map(t=>[t,0]));
 for(const r of physical)if(valid(r))count.set(baseTile(r.tile),count.get(baseTile(r.tile))+1);
 const ready=width>=900&&dora.length>=1&&dora.length<=5&&dora.length===1+data.reduce((n,d)=>n+d.melds.filter(g=>g.tiles.length===4).length,0)&&data.every(d=>["ready","drawn"].includes(d.state))&&data.filter(d=>d.state==="drawn").length<=1&&physical.every(valid)&&[...count.values()].every(n=>n<=4)&&!result.meta?.roundFinished&&!result.meta?.waitsHold;
 return {countsReady:ready,dora:dora.filter(valid).map(r=>r.tile),players:data.map((d,i)=>{
  const state=!fourSeats||width<750||result.meta?.roundFinished||result.meta?.waitsHold?"hold":d.state;
  return {name:result.meta?.players[SEATS[i]]?.name??["下側選手","右側選手","上側選手","左側選手"][i],
   score:result.meta?.players[SEATS[i]]?.score??null,state,
   waits:state==="ready"?d.waits.map(id=>({id,count:ready?4-count.get(id):null})):[],
   melds:state!=="hold"?d.melds.map(g=>({type:g.type,uncertain:g.type==="daiminkan"&&!result.explicitMelds?.[SEATS[i]],tiles:(g.observedRows??g.tiles.map((tile,j)=>({tile,concealedBack:g.type==="ankan"&&(j===0||j===g.tiles.length-1)}))).map(r=>({id:r.tile,back:!!r.concealedBack}))})):[]};
 })};
}

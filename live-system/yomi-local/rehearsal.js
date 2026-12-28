// Four-player replay-only display. Counts are *unseen* copies, not live wall tiles.
import {inferSeat,SEATS} from "./analysis.js";
import {TILE_TYPES,baseTile} from "./observed-tiles.js";
const valid=r=>TILE_TYPES.includes(baseTile(r.tile))&&Number(r.p)>=.8;
const strong=r=>valid(r)&&Number(r.p)>=.9;
export function buildRehearsal(result,width=0,seatData=null){
 const rows=result.tiles, data=seatData??SEATS.map(s=>inferSeat(rows,s,result.explicitMelds?.[s]??null));
 const fourSeats=data.every(d=>d.hand.length>0);
 const dora=rows.filter(r=>r.place==="ドラ表示");
 const physical=rows.filter(r=>r.place==="ドラ表示"||SEATS.some(s=>["の手牌","の鳴き","の河"].some(t=>r.place===s+t)));
 const count=new Map(TILE_TYPES.map(t=>[t,0]));
 for(const r of physical)if(valid(r))count.set(baseTile(r.tile),count.get(baseTile(r.tile))+1);
 const ready=width>=900&&dora.length>=1&&dora.length<=5&&dora.length===1+data.reduce((n,d)=>n+d.melds.filter(g=>g.tiles.length===4).length,0)&&data.every(d=>["ready","drawn"].includes(d.state))&&data.filter(d=>d.state==="drawn").length<=1&&physical.every(valid)&&[...count.values()].every(n=>n<=4)&&!result.meta?.roundFinished&&!result.meta?.waitsHold;
 return {countsReady:ready,strongCounts:ready&&physical.every(strong),strongDora:dora.length>0&&dora.every(strong),doraComplete:dora.length>=1&&dora.length<=5&&dora.every(valid)&&dora.length===1+data.reduce((n,d)=>n+d.melds.filter(g=>g.tiles.length===4).length,0),riverSizes:data.map(d=>d.river.length),active:fourSeats&&width>=900&&data.every(d=>["ready","drawn"].includes(d.state)),dora:dora.filter(valid).map(r=>r.tile),players:data.map((d,i)=>{
  const state=!fourSeats||width<750||result.meta?.roundFinished||result.meta?.waitsHold?"hold":d.state;
  return {name:result.meta?.players[SEATS[i]]?.name??["下側選手","右側選手","上側選手","左側選手"][i],
   score:result.meta?.players[SEATS[i]]?.score??null,state,strongHand:fourSeats&&width>=900&&state!=="hold"&&[...d.hand,...d.rawMeld].every(strong),
   waits:state==="ready"?d.waits.map(id=>({id,count:ready?4-count.get(id):null})):[],
   melds:state!=="hold"?d.melds.map(g=>displayMeld(g,!!result.explicitMelds?.[SEATS[i]])):[]};
 })};
}

// Detector walks from the player's right to left. Keep actual observed order,
// not the sorted tile IDs used for the hand-shape calculation.
function displayMeld(g,explicit){
 const rows=g.observedRows??g.tiles.map((tile,j)=>({tile,concealedBack:g.type==="ankan"&&(j===0||j===g.tiles.length-1)}));
 const baseSide=rows.filter(r=>r.calledSideways&&!r.stackedCalled);
 const stack=rows.filter(r=>r.stackedCalled);
 const good=g.type!=="ankan"&&baseSide.length===1&&stack.length<=1&&(!stack.length||(rows.length===4&&baseTile(stack[0].tile)===baseTile(baseSide[0].tile)&&rows.indexOf(stack[0])===rows.indexOf(baseSide[0])+1));
 const type=good&&stack.length===1?"kakan":g.type;
 const ordered=g.observedRows?[...rows].reverse():rows;
 return {type,uncertain:type==="daiminkan"&&!explicit,tiles:ordered.map(r=>({id:r.tile,back:!!r.concealedBack,turned:good&&!!r.calledSideways,stacked:good&&!!r.stackedCalled}))};
}

const sig=JSON.stringify;
const groupKey=g=>g.tiles.map(t=>baseTile(t.id)).sort().join(",");
const isUpgrade=(a,b)=>a.type==="pon"&&b.tiles.length===4&&a.tiles.every(t=>baseTile(t.id)===baseTile(b.tiles[0].id))&&b.tiles.every(t=>baseTile(t.id)===baseTile(b.tiles[0].id));
const hasTurn=g=>g.tiles.some(t=>t.turned);
const sameWait=(a,b)=>sig(a.map(w=>w.id))===sig(b.map(w=>w.id));

// Each replay tab owns this state. Reset for a new round, a rewind, or a
// manual sample correction. Never infer a new meld from incomplete frames.
export function createRehearsalStabilizer(){
 let previous=null,rivers=null,resetCandidate=0,epoch=0;
 let waitsPending=[],meldPending=[],doraPending=null,seekDoraPending=null,countsPending=new Map(),confirmedCounts=new Map();
 function reset(){previous=null;rivers=null;resetCandidate=0;waitsPending=[];meldPending=[];doraPending=null;seekDoraPending=null;countsPending.clear();confirmedCounts.clear();epoch++;}
 function confirm(pending,i,value){
  const key=sig(value),p=pending[i];pending[i]={key,n:p?.key===key?p.n+1:1};return pending[i].n>=2;
 }
 function merge(old,fresh){
  if(fresh.length<old.length)return null;
  const remaining=[...fresh],out=[];
  for(const prior of old){
   const i=remaining.findIndex(g=>groupKey(g)===groupKey(prior)||isUpgrade(prior,g));
   if(i<0)return null;
   const g=remaining.splice(i,1)[0];
   if(isUpgrade(prior,g))out.push(g);
   else if(!hasTurn(prior)&&hasTurn(g))out.push(g);
   else out.push(prior);
  }
  return [...out,...remaining];
 }
 function push(raw,{allowIncrease=true}={}){
  if(!raw)return null;
  // A changed indicator cannot be an in-round addition. Replay jumps can
  // land in a later round with MORE discards, or rewind past a kan.
  // Confirm a full, stable incompatible indicator list twice; hide old
  // dora while checking rather than presenting it as the current round.
  const priorDora=previous?.dora??[];
  const incompatible=priorDora.length>0&&raw.dora.length>0&&
   (raw.dora.length<priorDora.length||priorDora.some((id,i)=>raw.dora[i]!==id));
  const plausibleSeek=raw.active&&incompatible&&
   (raw.doraComplete||(raw.strongDora&&raw.dora[0]!==priorDora[0]));
  if(plausibleSeek){
   const key=sig(raw.dora);
   seekDoraPending={key,n:seekDoraPending?.key===key?seekDoraPending.n+1:1};
  }else if(raw.active&&raw.doraComplete)seekDoraPending=null;
  function pendingRound(){
   return {...previous,dora:[],doraHeld:true,roundPending:true,updatePending:true,countsReady:false,countsHeld:true,
    players:previous.players.map(p=>({...p,waits:[],melds:[],held:true,waitHeld:false,state:"hold"}))};
  }
  if(raw.active&&rivers){
   const drops=raw.riverSizes.map((n,i)=>rivers[i]-n);
   const suspected=drops.filter(n=>n>=2).length>=2&&drops.reduce((a,b)=>a+b,0)>=5;
   resetCandidate=suspected?resetCandidate+1:0;
   const opening=raw.countsReady&&raw.doraComplete&&raw.dora.length===1&&
    priorDora.length>0&&raw.dora[0]!==priorDora[0]&&
    raw.players.every(p=>p.melds.length===0)&&raw.riverSizes.every(n=>n<=2);
   if(resetCandidate>=2||(suspected&&opening)||(seekDoraPending?.n>=2&&raw.doraComplete))reset();
   else if((suspected||plausibleSeek)&&previous)return pendingRound();
  }else if(plausibleSeek&&previous){
   if(seekDoraPending?.n>=2&&raw.doraComplete)reset();
   else return pendingRound();
  }
  if(previous&&(seekDoraPending||resetCandidate)&&(!raw.active||!raw.doraComplete))return pendingRound();
  if(raw.active)rivers=rivers?raw.riverSizes.map((n,i)=>Math.max(n,rivers[i]-1)):raw.riverSizes.slice();
  const old=previous;
  let heldCounts=!raw.countsReady,updatePending=false;
  // Apply one common count per tile per round, so repeated waits agree.
  const candidates=new Map();
  if(raw.countsReady)for(const p of raw.players)for(const w of p.waits)if(w.count!==null)candidates.set(w.id,w.count);
  for(const [id,n] of candidates){
   const last=confirmedCounts.get(id);
   if(last===undefined){confirmedCounts.set(id,n);continue;}
   if(n===last){countsPending.delete(id);continue;}
   if(n>last&&!allowIncrease){countsPending.delete(id);heldCounts=true;continue;}
   const prev=countsPending.get(id),streak=prev?.n===n?prev.streak+1:1;
   countsPending.set(id,{n,streak});
   if(raw.strongCounts||streak>=2){confirmedCounts.set(id,n);countsPending.delete(id);}else{heldCounts=true;updatePending=true;}
  }
  for(const id of countsPending.keys())if(!candidates.has(id))countsPending.delete(id);
  const players=raw.players.map((p,i)=>{
   const prior=old?.players[i];
   let held=false,waitHeld=false,waits=p.waits,melds=p.melds;
   if(prior){
    if(p.state!=="ready"){waits=prior.waits;held=waits.length>0;waitHeld=held;waitsPending[i]=null;}
    else if(!sameWait(prior.waits,p.waits)){
     if(!p.strongHand&&!confirm(waitsPending,i,p.waits.map(w=>w.id))){waits=prior.waits;held=true;waitHeld=true;updatePending=true;}
     else waitsPending[i]=null;
    }else waitsPending[i]=null;
    if(p.state==="hold"){melds=prior.melds;held=held||melds.length>0;meldPending[i]=null;}
    else{
     const merged=merge(prior.melds,p.melds);
     if(!merged){melds=prior.melds;held=true;meldPending[i]=null;}
     else if(sig(merged)!==sig(prior.melds)&&!p.strongHand&&!confirm(meldPending,i,merged)){melds=prior.melds;held=true;updatePending=true;}
     else{melds=merged;meldPending[i]=null;}
    }
   }
   waits=waits.map(w=>({id:w.id,count:confirmedCounts.get(w.id)??null}));
   if(held&&waits.length)heldCounts=true;
   const {strongHand,...display}=p;return {...display,waits,melds,held,waitHeld};
  });
  let dora=old?.dora??[],doraHeld=false;
  if(raw.doraComplete&&raw.dora.length){
   if(!dora.length||sig(raw.dora)===sig(dora)){dora=raw.dora;doraPending=null;}
   else if(raw.dora.length>=dora.length&&dora.every((id,i)=>id===raw.dora[i])){
    const key=sig(raw.dora),n=doraPending?.key===key?doraPending.n+1:1;doraPending={key,n};
    if(raw.strongDora||n>=2){dora=raw.dora;doraPending=null;}else{doraHeld=true;updatePending=true;}
   }else{
    // An existing indicator cannot change mid-round. Hold until reset.
    doraHeld=true;doraPending=null;
   }
  }else{doraHeld=true;doraPending=null;}
  const out={epoch,roundPending:false,updatePending,countsReady:raw.countsReady&&!heldCounts&&!doraHeld,countsHeld:heldCounts||doraHeld,doraHeld,dora,players};
  previous=out;return out;
 }
 return {reset,push};
}

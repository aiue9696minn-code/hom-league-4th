// Four-player replay-only display. Counts are *unseen* copies, not live wall tiles.
import {createReplayFuriten} from "./replay-furiten.js";
import {inferSeat,splitMelds,SEATS} from "./analysis.js";
import {classifyReplayWaits,verifiedWindKey} from "./replay-yaku.js";
import {TILE_TYPES,baseTile} from "./observed-tiles.js";
const valid=r=>TILE_TYPES.includes(baseTile(r.tile))&&Number(r.p)>=.8;
const strong=r=>valid(r)&&Number(r.p)>=.9;
export function buildRehearsal(result,width=0,seatData=null,linked=null){
 const rows=result.tiles, data=seatData??SEATS.map(s=>inferSeat(rows,s,result.explicitMelds?.[s]??null));
 const fourSeats=data.every(d=>d.hand.length>0);
 const dora=rows.filter(r=>r.place==="ドラ表示");
 const physical=rows.filter(r=>r.place==="ドラ表示"||SEATS.some(s=>["の手牌","の鳴き","の河"].some(t=>r.place===s+t)));
 const count=new Map(TILE_TYPES.map(t=>[t,0])),strongVisible=new Map(TILE_TYPES.map(t=>[t,0]));
 for(const r of physical)if(valid(r)){const id=baseTile(r.tile);count.set(id,count.get(id)+1);if(strong(r))strongVisible.set(id,strongVisible.get(id)+1);}
 const windKey=dora.length&&dora.every(strong)?verifiedWindKey(linked,dora.map(r=>r.tile)):null;
 const ready=!result.partialCounts&&width>=900&&dora.length>=1&&dora.length<=5&&dora.length===1+data.reduce((n,d)=>n+d.melds.filter(g=>g.tiles.length===4).length,0)&&data.every(d=>["ready","drawn"].includes(d.state))&&data.filter(d=>d.state==="drawn").length<=1&&physical.every(valid)&&[...count.values()].every(n=>n<=4)&&!result.meta?.roundFinished&&!result.meta?.waitsHold;
 const history=ready&&physical.every(strong)&&result.frameId?{
  round:windKey?JSON.stringify([linked.key,linked.round,linked.honba,linked.players.map(p=>p.id)]):"",
  dora:dora.map(r=>baseTile(r.tile)),rivers:data.map(d=>d.river.map(r=>baseTile(r.tile))),
  players:data.map(d=>{
   const marks=d.river.map((r,j)=>r.riichiDiscard===true&&strong(r)?j:-1).filter(j=>j>=0);
   const closed=d.melds.every(g=>g.type==="ankan");
   const mark=closed&&marks.length===1?JSON.stringify([marks[0],baseTile(d.river[marks[0]].tile)]):null;
   return {mark,waits:d.state==="ready"?d.waits.slice().sort():[],hand:d.state==="ready"?d.hand.map(r=>baseTile(r.tile)).sort():[],melds:d.melds.map(g=>g.tiles.map(baseTile).sort()).sort()};
  })
 }:null;
 return {history,partialCounts:!!result.partialCounts,visibleCounts:Object.fromEntries(strongVisible),validVisible:Object.fromEntries(count),fullCounts:ready?Object.fromEntries(count):null,doraTailClosed:width>=900&&dora.length>=1&&dora.length<=4&&dora.every(strong)&&dora.at(-1)?.doraTailClosed===true,countsReady:ready,strongCounts:ready&&physical.every(strong),strongDora:dora.length>0&&dora.every(strong),doraComplete:dora.length>=1&&dora.length<=5&&dora.every(valid)&&dora.length===1+data.reduce((n,d)=>n+d.melds.filter(g=>g.tiles.length===4).length,0),riverSizes:data.map(d=>d.river.length),active:fourSeats&&width>=900&&data.every(d=>["ready","drawn"].includes(d.state)),dora:dora.filter(valid).map(r=>r.tile),players:data.map((d,i)=>{
  const state=!fourSeats||width<750||result.meta?.roundFinished||result.meta?.waitsHold?"hold":d.state;
  // A fully visible concealed kan has two identified faces and two marked
  // backs. It is independent of the concealed hand's wait calculation.
  const confirmedAnkan=width>=900&&fourSeats?visibleAnkan(d.rawMeld):[];
  const verifiedLayout=fourSeats&&width>=900&&state!=="hold"&&[...d.hand,...d.rawMeld].every(valid);
  const confirmedOpen=width>=900&&fourSeats?visibleOpenMelds(d.rawMeld,d.hand.length):[];
  const strongMelds=verifiedLayout&&d.rawMeld.every(strong);
  let roleEvidence=null;
  // Four equal visible tiles without sideways/back marks may be an ambiguous kan.
  const uncertainOnlyKan=d.melds.some(g=>g.type==="daiminkan")&&!d.melds.some(g=>["chi","pon","kakan"].includes(g.type)||g.type==="daiminkan"&&(result.explicitMelds?.[SEATS[i]]||g.observedRows?.some(r=>r.calledSideways)));
  if(verifiedLayout&&state==="ready"&&d.waits.length&&!uncertainOnlyKan){
   const ids=d.hand.map(r=>r.tile);
   const base=classifyReplayWaits(ids,d.melds,d.waits);
   const contextual=windKey&&Object.values(base).includes("unknown")?classifyReplayWaits(ids,d.melds,d.waits,{roundWind:linked.round[0],seatWind:linked.players[i].seat}):null;
   const windCases=Object.values(base).includes("unknown")?Object.fromEntries(["東","南"].flatMap(roundWind=>["東","南","西","北"].map(seatWind=>[roundWind+seatWind,classifyReplayWaits(ids,d.melds,d.waits,{roundWind,seatWind})]))):null;
   roleEvidence={base,contextual,windKey:contextual?windKey:null,windCases};
  }
  return {confirmedAnkan,confirmedOpen,strongMelds,verifiedLayout,roleEvidence,concealedIds:verifiedLayout?d.hand.map(r=>baseTile(r.tile)):[],
   openPending:width>=900&&fourSeats&&state==="hold"&&d.rawMeld.length>confirmedAnkan.length*4+confirmedOpen.length*3,
   ankanPending:width>=900&&fourSeats&&d.rawMeld.some(r=>r.concealedBack)&&confirmedAnkan.length*2<d.rawMeld.filter(r=>r.concealedBack).length,
   name:result.meta?.players[SEATS[i]]?.name??["下側選手","右側選手","上側選手","左側選手"][i],
   score:result.meta?.players[SEATS[i]]?.score??null,state,strongHand:fourSeats&&width>=900&&state!=="hold"&&[...d.hand,...d.rawMeld].every(strong),
   furiten:state==="ready"&&d.furiten==="discard"&&d.river.some(r=>strong(r)&&d.waits.includes(baseTile(r.tile)))?"yes":"unknown",
   furitenCandidate:state==="ready"&&d.furiten==="discard"?d.river.filter(r=>valid(r)&&d.waits.includes(baseTile(r.tile))).map(r=>baseTile(r.tile)).sort():[] ,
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

// Require the detector's full four-slot evidence and matching exposed
// faces. Never fill a missing or unconfirmed group from an orange area.
function visibleAnkan(rows){
 const out=[];
 for(let i=0;i+4<=rows.length;i++){
  const g=rows.slice(i,i+4),tag=g[0].kanGroup;
  if(!tag||!g.every(r=>r.kanGroup===tag&&strong(r))||!g[0].concealedBack||!g[3].concealedBack||g[1].concealedBack||g[2].concealedBack)continue;
  if(!g.every(r=>baseTile(r.tile)===baseTile(g[1].tile)))continue;
  out.push(displayMeld({type:"ankan",tiles:g.map(r=>r.tile),observedRows:g},true));i+=3;
 }
 return out;
}
// A high-confidence open group with all three matching/sequence faces and
// a confirmed sideways tile (or consistent physical hand size) can be displayed independently of another
// unrecognized concealed tile. Do not guess group boundaries or direction.
function visibleOpenMelds(rows,handLength){
 if(rows.length<3||rows.length>16||!rows.every(valid))return [];
 const choices=[];
 for(let n=1;n<=4;n++){
  const groups=splitMelds(rows.map(r=>r.tile),n,rows);
  if(groups)choices.push(groups);
 }
 if(choices.length!==1)return [];
 const expected=13-3*choices[0].length,layoutCount=handLength===expected||handLength===expected+1;
 return choices[0].filter(g=>{
  const sideways=g.observedRows.filter(r=>r.calledSideways).length;
  return ["pon","chi"].includes(g.type)&&g.observedRows.every(r=>strong(r)&&!r.concealedBack&&!r.stackedCalled)&&(sideways===1||(sideways===0&&layoutCount));
 }).map(g=>displayMeld(g,true));
}
const sig=JSON.stringify;
const groupKey=g=>g.tiles.map(t=>baseTile(t.id)).sort().join(",");
const isUpgrade=(a,b)=>a.type==="pon"&&b.type!=="ankan"&&b.tiles.length===4&&a.tiles.every(t=>baseTile(t.id)===baseTile(b.tiles[0].id))&&b.tiles.every(t=>baseTile(t.id)===baseTile(b.tiles[0].id));
const hasTurn=g=>g.tiles.some(t=>t.turned);
const sameWait=(a,b)=>sig(a.map(w=>w.id))===sig(b.map(w=>w.id));
// Match as a multiset, so two identical chi groups cannot hide a rewind.
function missingGroups(old,fresh,upgrades=false){
 const left=[...fresh],missing=[];
 for(const g of old){
  const j=left.findIndex(m=>groupKey(m)===groupKey(g)||(upgrades&&isUpgrade(g,m)));
  if(j<0)missing.push(g);else left.splice(j,1);
 }
 return missing;
}
// Verify the tiles that would have returned to a legal concealed hand.
// For an unknown called orientation, accept any two of the three for
// chi/pon, but consume tiles once across groups.
function returnedToHand(missing,fresh,ids){
 const available=new Map();
 for(const id of ids)available.set(id,(available.get(id)||0)+1);
 function choices(g){
  const tiles=g.tiles.map(t=>baseTile(t.id));
  if(fresh.some(m=>isUpgrade(m,g)))return [[tiles[0]]];
  if(g.type==="ankan")return [tiles];
  if(g.type==="pon"||g.type==="chi"){
   const upright=g.tiles.filter(t=>!t.turned).map(t=>baseTile(t.id));
   return upright.length===2?[upright]:tiles.map((_,i)=>tiles.filter((_,j)=>j!==i));
  }
  if(g.type==="daiminkan"&&!g.uncertain)return tiles.map((_,i)=>tiles.filter((_,j)=>j!==i));
  return []; // uncertain/added kan uses the two-frame confirmation below
 }
 function rec(i){
  if(i===missing.length)return true;
  for(const need of choices(missing[i])){
   const counts=new Map();for(const id of need)counts.set(id,(counts.get(id)||0)+1);
   if([...counts].some(([id,n])=>(available.get(id)||0)<n))continue;
   for(const [id,n] of counts)available.set(id,available.get(id)-n);
   const ok=rec(i+1);
   for(const [id,n] of counts)available.set(id,available.get(id)+n);
   if(ok)return true;
  }
  return false;
 }
 return rec(0);
}


// Each replay tab owns this state. Reset for a new round, a rewind, or a
// manual sample correction. Never infer a new meld from incomplete frames.
export function createRehearsalStabilizer(){
 let previous=null,previousRaw=null,rivers=null,resetCandidate=0,epoch=0;
 const replayFuriten=createReplayFuriten();
 let waitsPending=[],meldPending=[],rewindPending=[],rolePending=[],furitenPending=[],doraPending=null,seekDoraPending=null,countsPending=new Map(),visiblePending=new Map(),confirmedCounts=new Map();
 function reset(){replayFuriten.reset();previous=null;previousRaw=null;rivers=null;resetCandidate=0;waitsPending=[];meldPending=[];rewindPending=[];rolePending=[];furitenPending=[];doraPending=null;seekDoraPending=null;countsPending.clear();visiblePending.clear();confirmedCounts.clear();epoch++;}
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
  // A legal full hand that no longer contains a previously displayed
  // meld is positive rewind evidence, not simply a missed detection.
  // The corresponding tiles visibly back in the hand allow an immediate reset.
  // Other complete, consistent layouts must agree on two observations.
  let rewindCheck=false,rewind=false;
  if(previous)raw.players.forEach((p,i)=>{
   const prior=previous.players[i];
   const missing=missingGroups(prior.melds,p.melds,true);
   if(!missing.length){rewindPending[i]=null;return;}
   const downgrade=p.melds.length===prior.melds.length&&missing.every(g=>p.melds.some(m=>isUpgrade(m,g)));
   if(!p.verifiedLayout||(!downgrade&&p.melds.length>=prior.melds.length)){rewindPending[i]=null;return;}
   const ids=p.concealedIds??[];
   const decisive=p.strongHand&&returnedToHand(missing,p.melds,ids);
   const key=[p.melds.map(groupKey),ids.length,missing.map(groupKey)];
   if(decisive||confirm(rewindPending,i,key))rewind=true;else rewindCheck=true;
  });
  if(rewind){reset();rewindCheck=false;}
  // A changed indicator cannot be an in-round addition. Replay jumps can
  // land in a later round with MORE discards, or rewind past a kan.
  // Confirm a full, stable incompatible indicator list twice; hide old
  // dora while checking rather than presenting it as the current round.
  const priorDora=previous?.dora??[];
  const incompatible=priorDora.length>0&&raw.dora.length>0&&
   (raw.dora.length<priorDora.length||priorDora.some((id,i)=>raw.dora[i]!==id));
  // A kan can already exist before the next indicator is revealed. A
  // positively closed tail is independent of hand/meld completeness.
  const closedTailRewind=raw.doraTailClosed&&raw.dora.length>0&&raw.dora.length<priorDora.length&&raw.dora.every((id,i)=>id===priorDora[i]);
  const plausibleSeek=raw.active&&incompatible&&!closedTailRewind&&
   (raw.doraComplete||(raw.strongDora&&raw.dora[0]!==priorDora[0]));
  if(plausibleSeek){
   const key=sig(raw.dora);
   seekDoraPending={key,n:seekDoraPending?.key===key?seekDoraPending.n+1:1};
  }else if(closedTailRewind||(raw.active&&raw.doraComplete))seekDoraPending=null;
  function pendingRound(){
   replayFuriten.reset();
   return {...previous,dora:[],doraHeld:true,roundPending:true,updatePending:true,countsReady:false,countsHeld:true,
    players:previous.players.map(p=>({...p,waits:[],melds:[],autoRoles:null,furiten:"unknown",missedRiichi:false,held:true,waitHeld:false,state:"hold"}))};
  }
  if(raw.active&&!raw.partialCounts&&rivers){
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
  if(raw.active&&!raw.partialCounts)rivers=rivers?raw.riverSizes.map((n,i)=>Math.max(n,rivers[i]-1)):raw.riverSizes.slice();
  const old=previous;
  const missed=replayFuriten.push(raw.history);
  let heldCounts=!raw.countsReady,updatePending=rewindCheck||raw.players.some(p=>p.ankanPending||p.openPending);
  // Apply one common count per tile per round, so repeated waits agree.
  const candidates=new Map();
  if(raw.countsReady){
   for(const [id,n] of Object.entries(raw.fullCounts??{}))candidates.set(id,4-n);
   for(const p of raw.players)for(const w of p.waits)if(w.count!==null)candidates.set(w.id,w.count);
  }
  // Strong visible copies can safely lower the unseen upper bound without
  // waiting for an unrelated uncertain tile, including during a draw.
  if((raw.active||raw.strongDora&&priorDora.length&&raw.dora.every((id,i)=>id===priorDora[i]))&&!incompatible)for(const [id,n] of Object.entries(raw.visibleCounts??{})){
   const last=confirmedCounts.get(id);
   if(n<=4&&last!==undefined&&4-n<last&&!candidates.has(id)){confirmedCounts.set(id,4-n);countsPending.delete(id);}
  }
  // A one-tile gain in a verified concealed hand after a complete frame
  // is direct draw evidence even if a later river scan is incomplete.
  // Do not count calls, replay seeks, uncertain hands or repeated draw frames.
  if(previousRaw?.countsReady&&raw.strongDora&&!incompatible&&raw.dora.length===priorDora.length&&
     raw.players.every((p,i)=>p.verifiedLayout&&previousRaw.players[i]?.verifiedLayout&&
       sig(p.melds.map(groupKey))===sig(previousRaw.players[i].melds.map(groupKey)))){
   const drawn=raw.players.map((p,i)=>({p,prior:previousRaw.players[i]})).filter(({p,prior})=>p.state==="drawn"&&prior.state==="ready"&&p.strongHand&&prior.strongHand);
   if(drawn.length===1&&raw.players.every((p,i)=>p===drawn[0].p||sig([...p.concealedIds].sort())===sig([...previousRaw.players[i].concealedIds].sort()))){
    const {p,prior}=drawn[0],remaining=[...p.concealedIds];
    let same=true;for(const id of prior.concealedIds){const j=remaining.indexOf(id);if(j<0){same=false;break;}remaining.splice(j,1);}
    const id=remaining[0],before=previousRaw.fullCounts?.[id];
    if(same&&remaining.length===1&&Number.isInteger(before)&&before<4&&confirmedCounts.get(id)===4-before){
     const n=3-before,current=candidates.get(id);
     if(current===undefined||current<=n){confirmedCounts.set(id,n);countsPending.delete(id);heldCounts=true;}
    }
   }
  }
  // The same confident visible lower bound in two frames can reduce an
  // existing count even when another tile is unknown. Never increase from
  // an incomplete frame.
  if(raw.strongDora&&priorDora.length&&raw.dora.every((id,i)=>id===priorDora[i])&&!incompatible){
   for(const [id,n] of Object.entries(raw.validVisible??{})){
    const last=confirmedCounts.get(id),next=4-n,prev=visiblePending.get(id);
    if(n>4||last===undefined||next>=last||candidates.has(id)){visiblePending.delete(id);continue;}
    const streak=prev?.next===next?prev.streak+1:1;
    if(streak>=2){confirmedCounts.set(id,next);visiblePending.delete(id);heldCounts=true;}
    else visiblePending.set(id,{next,streak});
   }
  }else visiblePending.clear();
  for(const [id,n] of candidates){
   const last=confirmedCounts.get(id);
   if(last===undefined){confirmedCounts.set(id,n);continue;}
   if(n===last){countsPending.delete(id);continue;}
   if(n>last&&!allowIncrease){countsPending.delete(id);heldCounts=true;continue;}
   const prev=countsPending.get(id),streak=prev?.n===n?prev.streak+1:1;
   countsPending.set(id,{n,streak});
   if(raw.strongCounts||n<last&&raw.visibleCounts?.[id]>=4-n||streak>=2){confirmedCounts.set(id,n);countsPending.delete(id);}else{heldCounts=true;updatePending=true;}
  }
  for(const id of countsPending.keys())if(!candidates.has(id))countsPending.delete(id);
  const players=raw.players.map((p,i)=>{
   const prior=old?.players[i];
   let held=false,waitHeld=false,waits=p.waits,melds=p.melds;
   if(prior){
    if(p.state!=="ready"){waits=prior.waits;held=waits.length>0;waitHeld=held;waitsPending[i]=null;}
    else if(!sameWait(prior.waits,p.waits)){
     if(!p.strongHand&&!p.verifiedLayout&&!confirm(waitsPending,i,p.waits.map(w=>w.id))){waits=prior.waits;held=true;waitHeld=true;updatePending=true;}
     else waitsPending[i]=null;
    }else waitsPending[i]=null;
    if(p.state==="hold"){melds=prior.melds;held=held||melds.length>0;meldPending[i]=null;}
    else{
     const merged=merge(prior.melds,p.melds);
     if(!merged){melds=prior.melds;held=true;meldPending[i]=null;}
     else if(sig(merged)!==sig(prior.melds)&&!p.strongHand&&!p.strongMelds&&!confirm(meldPending,i,merged)){melds=prior.melds;held=true;updatePending=true;}
     else{melds=merged;meldPending[i]=null;}
    }
   }
   // Show directly confirmed groups even while the full hand is incomplete.
   // Match occurrences individually (two identical sequences are possible).
   const direct=[...(p.confirmedAnkan??[]),...(p.confirmedOpen??[])];
   const newDirect=missingGroups(direct,prior?.melds??[]).length>0;
   const matched=new Set();
   for(const g of direct){
    const j=melds.findIndex((m,k)=>!matched.has(k)&&groupKey(m)===groupKey(g));
    if(j<0){if(melds.length<4){matched.add(melds.length);melds=[...melds,g];}else updatePending=true;}
    else{
     matched.add(j);
     if((g.type==="ankan"&&melds[j].type!=="ankan")||(!hasTurn(melds[j])&&hasTurn(g)))melds=melds.map((m,k)=>k===j?g:m);
    }
   }
   if(newDirect&&(p.state!=="ready"||waitHeld)){waits=[];waitHeld=false;held=true;}
   waits=waits.map(w=>({id:w.id,count:confirmedCounts.get(w.id)??null}));
   if(held&&waits.length)heldCounts=true;
   let autoRoles=null;
   const roleMatch=p.state==="ready"&&!waitHeld&&p.roleEvidence&&sameWait(waits,p.waits)&&sig(melds.map(groupKey).sort())===sig(p.melds.map(groupKey).sort());
   if(roleMatch){
    const key=[p.concealedIds.slice().sort(),p.melds.map(groupKey).sort(),p.roleEvidence];
    const stable=confirm(rolePending,i,key);
    if(p.verifiedLayout||stable){autoRoles=p.roleEvidence;if(p.strongHand)rolePending[i].n=Math.max(2,rolePending[i].n);}
    else updatePending=true;
   }else rolePending[i]=null;
   if(waitHeld&&prior&&sameWait(waits,prior.waits)&&sig(melds.map(groupKey))===sig(prior.melds.map(groupKey)))autoRoles=prior.autoRoles;
   let furiten=waitHeld&&prior&&sameWait(waits,prior.waits)?prior.furiten:"unknown";
   if(!waitHeld&&p.state==="ready"&&sameWait(waits,p.waits)&&p.furitenCandidate?.length){
    const repeat=confirm(furitenPending,i,[p.waits.map(w=>w.id),p.furitenCandidate]);
    if(p.furiten==="yes"||repeat){furiten="yes";if(p.furiten==="yes")furitenPending[i].n=Math.max(2,furitenPending[i].n);}else updatePending=true;
   }else furitenPending[i]=null;
   const {strongHand,confirmedAnkan,confirmedOpen,strongMelds,verifiedLayout,concealedIds,ankanPending,openPending,roleEvidence,furitenCandidate,...display}=p;const missedRiichi=waitHeld?!!prior?.missedRiichi:p.state==="ready"&&sameWait(waits,p.waits)&&missed[i];
   return {...display,autoRoles,furiten:missedRiichi?"yes":furiten,missedRiichi,waits,melds,held,waitHeld};
  });
  let dora=old?.dora??[],doraHeld=false;
  if((raw.doraComplete||raw.doraTailClosed)&&raw.dora.length){
   if(!dora.length||sig(raw.dora)===sig(dora)){dora=raw.dora;doraPending=null;}
   else if(raw.dora.length>=dora.length&&dora.every((id,i)=>id===raw.dora[i])){
    const key=sig(raw.dora),n=doraPending?.key===key?doraPending.n+1:1;doraPending={key,n};
    if(raw.strongDora||n>=2){dora=raw.dora;doraPending=null;}else{doraHeld=true;updatePending=true;}
   }else if(raw.doraTailClosed&&raw.dora.length<dora.length&&raw.dora.every((id,i)=>id===dora[i])){
    // Before the reveal, the kan itself may still be present. Do not
    // clear it or wait for unrelated hands; confirm the covered slots twice.
    const key=sig(raw.dora),n=doraPending?.key===key?doraPending.n+1:1;doraPending={key,n};
    if(n>=2){dora=raw.dora;doraPending=null;}else{doraHeld=true;updatePending=true;}
   }else{
    // An existing indicator cannot change mid-round. Hold until reset.
    doraHeld=true;doraPending=null;
   }
  }else{doraHeld=true;doraPending=null;}
  const out={epoch,roundPending:false,updatePending,countsReady:raw.countsReady&&!heldCounts&&!doraHeld,countsHeld:heldCounts||doraHeld,doraHeld,dora,players};
  previous=out;previousRaw=raw;return out;
 }
 return {reset,push};
}

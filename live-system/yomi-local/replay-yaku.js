// Completed-replay spectator annotations only. No discard recommendations.
// Test ordinary (non-event) yaku for every complete interpretation of an
// completed hand on ron (menzen-tsumo is conditional). Missing round/seat winds are deliberately treated as unknown.
import {baseTile,TILE_TYPES,inferMeld} from "./observed-tiles.js";
const index=id=>TILE_TYPES.indexOf(baseTile(id));
const terminal=i=>i<27&&(i%9===0||i%9===8);
const outside=i=>i>=27||terminal(i);
const seq=g=>g.kind==="seq";
const trip=g=>g.kind==="trip";
const windSet=[27,28,29,30];
const green=new Set([19,20,21,23,25,32]); // 2/3/4/6/8 sou and green dragon
function completeGroups(counts,needed,groups,visit){
 const i=counts.findIndex(n=>n>0);
 if(i<0){if(needed===0)visit(groups);return;}
 if(needed<=0)return;
 if(counts[i]>=3){
  counts[i]-=3;completeGroups(counts,needed-1,[...groups,{kind:"trip",at:i,closed:true,kan:false}],visit);counts[i]+=3;
 }
 if(i<27&&i%9<=6&&counts[i+1]&&counts[i+2]){
  counts[i]--;counts[i+1]--;counts[i+2]--;
  completeGroups(counts,needed-1,[...groups,{kind:"seq",at:i,closed:true,kan:false}],visit);
  counts[i]++;counts[i+1]++;counts[i+2]++;
 }
}
function ordinaryYaku(groups,pair,all,winds,closed,winningGroup,at){
 const sequences=groups.filter(seq),triples=groups.filter(trip),tripIds=new Set(triples.map(g=>g.at)),seqIds=new Set(sequences.map(g=>g.at));
 // Suited/honor families, tanyao, toitoi, three concealed triplets (tsumo
 // interpretation), three/four kans, dragon and wind yakuman.
 if(all.every(i=>!outside(i))||!sequences.length||triples.filter(g=>g.closed&&g!==winningGroup).length>=3||groups.filter(g=>g.kan).length>=3)return "yes";
 if(triples.some(g=>g.at>=31)||triples.filter(g=>windSet.includes(g.at)).length>=3&&windSet.includes(pair))return "yes";
 if(new Set(all.filter(i=>i<27).map(i=>Math.floor(i/9))).size<=1||all.every(i=>green.has(i)))return "yes";
 // Three-color same sequence/triplet and pure straight.
 for(let i=0;i<9;i++){
  if(tripIds.has(i)&&tripIds.has(i+9)&&tripIds.has(i+18))return "yes";
  if(i<=6&&seqIds.has(i)&&seqIds.has(i+9)&&seqIds.has(i+18))return "yes";
 }
 for(let suit=0;suit<3;suit++)if([0,3,6].every(n=>seqIds.has(9*suit+n)))return "yes";
 // Chanta/junchan: every set and the pair contains a terminal/honor.
 if(sequences.length&&outside(pair)&&groups.every(g=>seq(g)?g.at%9===0||g.at%9===6:outside(g.at)))return "yes";
 // Closed-only sequence yaku. The winning tile must complete a
 // ryanmen set for pinfu, with a non-value pair.
 if(closed){
  if(sequences.some((g,i)=>sequences.slice(i+1).some(h=>h.at===g.at)))return "yes";
  const twoSided=winningGroup?.kind==="seq"&&(
   at===winningGroup.at&&winningGroup.at%9!==6||
   at===winningGroup.at+2&&winningGroup.at%9!==0);
  if(sequences.length===4&&twoSided&&pair<31&&!winds.includes(pair)){
   if(pair<27||winds.length===2)return "yes";
   return "unknown";
  }
 }
 const windTrips=triples.filter(g=>windSet.includes(g.at));
 if(windTrips.some(g=>winds.includes(g.at)))return "yes";
 return windTrips.length&&winds.length<2?"unknown":"no";
}
const windIndex=v=>({東:27,南:28,西:29,北:30})[v];
export function classifyReplayWaits(concealed,melds,waits,{roundWind,seatWind}={}){
 const output=Object.fromEntries(waits.map(id=>[id,"unknown"]));
 if(!waits.length||!Array.isArray(concealed)||!Array.isArray(melds)||concealed.length!==13-3*melds.length)return output;
 let fixed;
 try{
  fixed=melds.map(m=>{
   const g=inferMeld(m.tiles,m.type),at=index(g.tiles[0]);
   return {kind:g.type==="chi"?"seq":"trip",at,closed:g.type==="ankan",kan:g.tiles.length===4,ids:g.tiles.map(index)};
  });
 }catch{return output;}
 const hand=concealed.map(index),all=hand.concat(fixed.flatMap(g=>g.ids));
 if(all.some(i=>i<0)||all.some(i=>all.filter(x=>x===i).length>4))return output;
 const closed=fixed.every(g=>g.closed);
 const winds=[windIndex(roundWind),windIndex(seatWind)].filter(Number.isInteger);
 for(const id of waits){
  const at=index(id);if(at<0||all.filter(x=>x===at).length>=4)continue;
  const c=Array(34).fill(0);for(const i of [...hand,at])c[i]++;
  let found=false,verdict="no";
  if(closed&&fixed.length===0){
   const terminals=[0,8,9,17,18,26,27,28,29,30,31,32,33];
   if(c.filter(n=>n===2).length===7||terminals.every(i=>c[i]>=1)&&terminals.some(i=>c[i]===2)){output[id]="yes";continue;}
  }
  for(let pair=0;pair<34;pair++)if(c[pair]>=2){
   c[pair]-=2;
   completeGroups(c,4-fixed.length,[],groups=>{
    found=true;
    // Enumerate possible winning groups. A ron-completed triplet is not
    // concealed; a pair completion leaves every triplet concealed.
    const choices=groups.filter(g=>g.kind==="seq"?at>=g.at&&at<=g.at+2:g.at===at);
    if(pair===at)choices.push(null);
    for(const g of choices){
     const role=ordinaryYaku([...fixed,...groups],pair,[...all,at],winds,closed,g,at);
     if(role==="yes"||role==="unknown"&&verdict==="no")verdict=role;
    }
   });c[pair]+=2;
  }
  if(found)output[id]=verdict;
 }
 return output;
}
export function summarizeRoles(waits){
 return !waits.length?"unknown":waits.some(w=>w.role==="yes")?"yes":waits.every(w=>w.role==="no")?"no":"unknown";
}

// Refine wind-dependent results only with corroborated, read-only operator
// metadata. The capture itself must agree on all dora indicators.
export function verifiedWindKey(linked,dora){
 const ids=linked?.doraIndicators;
 if(!linked?.key||!/^([東南])[1-4]局$/.test(linked.round)||!Array.isArray(ids)||!ids.length||!Array.isArray(dora)||ids.length!==dora.length||!ids.every((id,i)=>baseTile(id)===baseTile(dora[i])))return null;
 return JSON.stringify([linked.key,linked.round,linked.honba,linked.players.map(p=>[p.id,p.seat]),ids.map(baseTile)]);
}

// The operator is the authoritative source for round/seat winds in the
// explicitly linked rehearsal. These fields are independent of the optional
// manually entered dora indicators; no actual match data is written here.
export function replayWindSelection(linked,manual,i){
 const names=["東","南","西","北"];
 if(!Number.isInteger(i)||i<0||i>3)return null;
 if(manual&&["東","南"].includes(manual.round)&&names.includes(manual.bottom))
  return {roundWind:manual.round,seatWind:names[(names.indexOf(manual.bottom)+i)%4],source:"manual"};
 if(!linked?.key||!/^([東南])[1-4]局$/.test(linked.round)||!Array.isArray(linked.players)||linked.players.length!==4||
    new Set(linked.players.map(p=>p?.seat)).size!==4||!linked.players.every(p=>names.includes(p?.seat)))return null;
 return {roundWind:linked.round[0],seatWind:linked.players[i].seat,source:"operator"};
}
export function selectReplayRoles(evidence,wind){
 if(!evidence)return null;
 return wind?evidence.windCases?.[wind.roundWind+wind.seatWind]??evidence.base:evidence.base;
}

// Replay-only inference. Never claim a missed ron merely from a still frame.
// Require a visible declaration, a subsequent new matching discard, and
// positive evidence that replay continued to another discard.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const prefix=(a,b)=>a.length<=b.length&&a.every((x,i)=>x===b[i]);
const blank=()=>Array.from({length:4},()=>({pending:false,latched:false,shape:null}));
export function createReplayFuriten(){
 let prior=null,states=blank();
 function reset(){prior=null;states=blank();}
 function push(current){
  if(!current)return [false,false,false,false]; // never show on incomplete frames
  const old=prior;
  prior=current;
  if(!old||old.round!==current.round||!prefix(old.dora,current.dora)||!old.rivers.every((r,i)=>prefix(r,current.rivers[i]))){
   states=blank();return [false,false,false,false];
  }
  const additions=current.rivers.map((r,i)=>r.slice(old.rivers[i].length));
  const n=additions.reduce((a,r)=>a+r.length,0);
  const single=n===1?additions.findIndex(r=>r.length===1):-1;
  for(let i=0;i<4;i++){
   const a=old.players[i],b=current.players[i],s=states[i];
   // Marker index and tile must persist. The wait must be identical, and
   // a change in the concealed-kan layout invalidates this inference.
   if(!a.mark||!b.mark||a.mark!==b.mark||!same(a.melds,b.melds)){states[i]={pending:false,latched:false,shape:null};continue;}
   const shape=p=>p.waits.length?[p.waits,p.hand]:null;
   const before=shape(a),after=shape(b);
   if(!s.shape)s.shape=before??after;
   if(!s.shape||before&&!same(s.shape,before)||after&&!same(s.shape,after)){
    states[i]={pending:false,latched:false,shape:after};continue;
   }
   if(single>=0){
    if(s.pending&&after)s.latched=true;
    // Do not establish a new pass during an ambiguous drawn frame.
    if(after&&before)s.pending=!s.latched&&single!==i&&b.waits.includes(additions[single][0]);
    else if(!s.latched&&single!==i)s.pending=false;
   }else if(n>1)s.pending=false;
  }
  return states.map((s,i)=>s.latched&&!!current.players[i].mark&&current.players[i].waits.length>0);
 }
 return {push,reset};
}

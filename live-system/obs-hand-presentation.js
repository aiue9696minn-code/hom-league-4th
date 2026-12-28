// Shared absolute timeline for the two OBS browser sources.
// Firebase's server timestamp is stable across subsequent edits to a hand.
export const HAND_TIMING=Object.freeze({lead:350,gains:0,losses:2000,count:4000,countEnd:5000,yaku:5300,winEnd:10800,drawEnd:5300});
const list=x=>Array.isArray(x)?x:Object.values(x||{});
const num=x=>x!=null&&Number.isFinite(Number(x))?Number(x):null;
export function handIdentity(data){
 const hand=data?.lastHand;
 return hand?.result&&["win","draw"].includes(hand.result.type)?`${hand.handNumber}:${hand.recordedAt}`:"";
}
export function matchIdentity(data){return data?.matchId?JSON.stringify([data.matchId,data.startedAt??null]):"";}
export function makeHandEvent(data,start){
 const hand=data.lastHand,r=hand.result,players=list(hand.players),after=list(hand.scoresAfter),live=list(data.players);
 if(players.length!==4||after.length!==4||live.length!==4)return null;
 const rows=players.map((p,i)=>{
   const next=live.find(x=>String(x.id)===String(p.id));
   // Use the recorded post-hand points (not the next hand's riichi payment).
   // Final draw may also distribute leftover deposits at match end.
   const from=num(p.score),to=num(data.status==="finished"?next?.score:after[i]);
   return {id:String(p.id),from,to,delta:from===null||to===null?null:to-from};
 });
 if(rows.some(x=>x.delta===null)||new Set(rows.map(x=>x.id)).size!==4)return null;
 return {key:handIdentity(data),match:matchIdentity(data),hand,kind:r.type,rows,start,end:start+(r.type==="win"?HAND_TIMING.winEnd:HAND_TIMING.drawEnd)};
}
export function handFrame(event,now){
 const ms=now-event.start;
 const t=HAND_TIMING;
 const p=Math.min(1,Math.max(0,(ms-t.count)/(t.countEnd-t.count)));
 return {ms,gains:ms>=t.gains,losses:ms>=t.losses,progress:p*p*(3-2*p),yaku:event.kind==="win"&&ms>=t.yaku,done:now>=event.end};
}
export function dealerChanged(hand,data){
 if(!data||data.status==="finished")return false;
 const old=list(hand?.players).find(p=>p.seat==="東");
 const next=list(data.players).find(p=>p.seat==="東");
 return !!old&&!!next&&String(old.id)!==String(next.id);
}
export function createHandGate({now=()=>Date.now(),onStart,onFinish,onIdle,onCancel=()=>{}}){
 let priorMatch=null,priorKey="",priorNumber=0,active=null,latest=null,timer=null;
 function cancel(){clearTimeout(timer);timer=null;if(active){active=null;onCancel();}}
 function finish(){if(!active)return;const event=active;active=null;timer=null;onFinish(latest,event);}
 function receive(data){
   const match=matchIdentity(data),key=handIdentity(data),number=Number(data?.lastHand?.handNumber||0),first=priorMatch===null;
   const same=!!match&&match===priorMatch;
   const newHand=same&&key!==priorKey&&number>priorNumber;
   const rewound=same&&key!==priorKey&&number<=priorNumber;
   priorMatch=match;priorKey=key;priorNumber=number;latest=data;
   if(active&&active.match===match&&active.key===key)return;
   cancel();
   // Rejoin an in-progress timed presentation after a source reload, but
   // never replay an old result when opening OBS later.
   const stamp=data?.obsPresentation?.key===key?num(data.obsPresentation.at):null;
   const at=stamp!==null?stamp:(!first&&newHand?num(data?.updatedAt):null);
   if(key&&(newHand||((first||!same)&&stamp!==null))){
     const current=now();
     const base=at??current;
     // Ignore a bad clock rather than freezing the broadcast.
     const start=(base>current+5000?current:base)+HAND_TIMING.lead;
     const event=makeHandEvent(data,start);
     if(event&&current<event.end){
       active=event;onStart(event,data);
       timer=setTimeout(finish,Math.max(0,event.end-now()));
       return;
     }
   }
   onIdle(data,{same,newHand,rewound});
 }
 return {receive,isActive:()=>!!active,cancel};
}

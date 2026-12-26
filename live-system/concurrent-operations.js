// A concurrent edit may be replayed only when its target is still unchanged.
const array=value=>Array.isArray(value)?value:Object.values(value||{});
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function sameHand(a,b){
 return !!a&&!!b&&a.matchId===b.matchId&&a.startedAt===b.startedAt&&a.status==="playing"&&b.status==="playing"&&a.handNumber===b.handNumber&&a.kyoku===b.kyoku&&a.honba===b.honba&&eq(array(a.players).map(p=>p.id),array(b.players).map(p=>p.id));
}
const playerState=p=>p?{id:p.id,score:p.score,riichi:!!p.riichi,open:!!p.open,waits:array(p.waits),melds:array(p.melds),furiten:p.furiten||"unknown",yakuStatus:p.yakuStatus||"unknown"}:null;
export function canRebaseEdit(before,latest,target){
 if(!sameHand(before,latest)||!target)return false;
 if(target.kind==="dora")return eq(array(before.doraIndicators),array(latest.doraIndicators));
 if(target.kind==="player")return eq(playerState(before.players[target.index]),playerState(latest.players[target.index]));
 return false;
}

// HOM.LEAGUE adapter for authorized local spectator JSON from the
// user-provided ねぐBot kansen.py output format. This file does not contact the game.
import {importObserverData} from "./observer-data.js";
const positions=["bottom","right","top","left"];
const winds={E:"東",S:"南",W:"西",N:"北"};
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function convertKansen(raw,{table="A",bottom=0}={}){
 if(!int(bottom,0,3)||!["A","B"].includes(table))throw Error("卓・下側席の指定が不正です");
 if(!raw||typeof raw!=="object")throw Error("観戦データがまだ届いていません");
 const state=raw.state??raw;
 if(!state.round||!Array.isArray(state.seats)||!state.seats.length)throw Error("対局開始を待っています");
 if(state.seats.length!==4||!Array.isArray(state.players)||state.players.length!==4||!Array.isArray(state.scores)||state.scores.length!==4)throw Error("四人麻雀の完全な観戦データが必要です");
 const m=/^([ESWN])([1-4])$/.exec(state.round);
 if(!m)throw Error("局の形式が不正です");
 const players=positions.map((position,i)=>{
  const k=(bottom+i)%4,p=state.seats[k];
  if(!p||!Array.isArray(p.river)||!Array.isArray(p.melds))throw Error("選手の観戦データが不足しています");
  return {position,name:state.players[k],score:state.scores[k],
   hand:p.hand,
   melds:p.melds.map(x=>({type:x.type==="kan"?"daiminkan":x.type,tiles:x.tiles})),
   river:p.river.map(x=>typeof x==="string"?x:x?.tile)};
 });
 const normalized=importObserverData({schema:"homleague.observer.v1",table,round:winds[m[1]]+m[2]+"局",honba:state.honba,riichiSticks:state.kyotaku,doraIndicators:state.dora,players});
 normalized.source="kansen-json";
 normalized.meta.bottom=bottom;
 normalized.meta.left=int(state.left,0,136)?state.left:null;
 normalized.meta.event=typeof raw.event==="string"?raw.event:null;
 normalized.meta.roundFinished=["win","draw","abort"].includes(raw.event);
 // The source may carry outdated waits after a new action; prefer calculation
 // from the current hand and explicit meld groups rather than stale source waits.
 return normalized;
}

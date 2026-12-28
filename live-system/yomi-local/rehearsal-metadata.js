import {getDisplayYakuNames} from "./yaku-display.js";
// Read only the explicitly selected HOM.LEAGUE rehearsal table.
// Never query official/live or activeMatches, and never write to Firebase.
const ROOT="https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app";
const list=x=>Array.isArray(x)?x:Object.values(x||{});
const words=v=>typeof v==="string"?v.trim().slice(0,80):"";
const state=v=>["yes","no"].includes(v)?v:"unknown";
const validTile=id=>typeof id==="string"&&/^[1-9][mps]$|^[1-7]z$/.test(id);
const color=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)?v:"#354761";
const score=v=>Number.isInteger(v)&&Math.abs(v)<=200000;
const WINDS=["東","南","西","北"];
export function rehearsalMetadataURL(table){
 if(!["A","B"].includes(table))throw Error("模擬卓を選択してください");
 return ROOT+"/statistics/rehearsal/live/"+table+".json";
}
export function normalizeMetadata(raw,table){
 if(!raw||raw.table!==table||!["A","B"].includes(table)||!["playing","finished"].includes(raw.status))return null;
 if(typeof raw.matchId!=="string"||!raw.matchId||!Number.isFinite(raw.startedAt))return null;
 if(!Array.isArray(raw.players)||raw.players.length!==4)return null;
 const str=v=>typeof v==="string"?v.trim().slice(0,80):"";
 const players=raw.players.map(p=>{
  if(!p||!["number","string"].includes(typeof p.id)||!String(p.id)||!WINDS.includes(p.seat)||!str(p.name)||!Number.isInteger(p.score)||Math.abs(p.score)>200000)return null;
  return {id:String(p.id),teamId:typeof p.teamId==="string"?p.teamId:String(p.teamId??""),seat:p.seat,name:str(p.name),team:str(p.teamName),teamColor:color(p.teamColor),score:p.score,
   riichi:p.riichi===true,open:p.open===true,waits:list(p.waits).filter(validTile).slice(0,13),furiten:state(p.furiten),yakuStatus:state(p.yakuStatus)};
 });
 if(players.some(p=>!p)||new Set(players.map(p=>p.id)).size!==4||new Set(players.map(p=>p.seat)).size!==4)return null;
 if(!Number.isInteger(raw.kyoku)||raw.kyoku<0||!Number.isInteger(raw.honba)||raw.honba<0||raw.honba>999||!Number.isInteger(raw.kyotaku)||raw.kyotaku<0||raw.kyotaku>999)return null;
 const round=raw.status==="finished"?"試合終了":(raw.kyoku<4?"東":"南")+(raw.kyoku%4+1)+"局";
 const key=JSON.stringify([table,raw.matchId,raw.startedAt]);
 return {key,round,season:raw.season,stage:raw.stage,matchNumber:raw.matchNumber,matchId:raw.matchId,kyotaku:raw.kyotaku,honba:raw.honba,sticks:raw.status==="playing"?Math.max(0,raw.kyotaku-players.filter(p=>p.riichi).length):raw.kyotaku,doraIndicators:list(raw.doraIndicators).filter(id=>typeof id==="string"&&/^[0-9][mps]$|^[1-7]z$/.test(id)).slice(0,5),players,event:normalizeEvent(raw,players,key)};
}
export function mapMetadata(meta,bottomId){
 if(!meta||!bottomId)return null;
 const bottom=bottomId==="dealer"?meta.players.find(p=>p.seat==="東"):meta.players.find(p=>p.id===bottomId);
 if(!bottom)return null;
 const start=WINDS.indexOf(bottom.seat);
 const players=WINDS.map((_,i)=>meta.players.find(p=>p.seat===WINDS[(start+i)%4]));
 return {...meta,key:meta.key,round:meta.round,honba:meta.honba,sticks:meta.sticks,doraIndicators:meta.doraIndicators,players,displayOrder:meta.players.map(p=>p.id),event:meta.event};
}

export const roundIdentity=meta=>meta?JSON.stringify([meta.key,meta.round,meta.honba]):null;
export function orderByPlayer(players,linked){
 if(!linked)return players;
 const byId=new Map(players.map(p=>[p.id,p]));
 return linked.displayOrder.map(id=>byId.get(id)).filter(Boolean);
}

// Only the recorded result and authoritative server timestamp can start a
// presentation; never manufacture a win from the recognized replay frame.
function normalizeEvent(raw,players,match){
 const h=raw.lastHand,r=h?.result,pres=raw.obsPresentation;
 if(!r||!["win","draw"].includes(r.type)||!Number.isInteger(h.handNumber)||!Number.isFinite(h.recordedAt))return null;
 const key=h.handNumber+":"+h.recordedAt;
 if(pres?.key!==key||!Number.isFinite(pres.at)||pres.at<=0)return null;
 const before=list(h.players),after=list(h.scoresAfter);
 if(before.length!==4||after.length!==4)return null;
 const rows=before.map((p,i)=>{
  const live=players.find(x=>x.id===String(p?.id)),to=raw.status==="finished"?live?.score:after[i];
  return live&&score(p.score)&&score(to)?{id:live.id,from:p.score,to,seat:WINDS.includes(p.seat)?p.seat:null}:null;
 });
 if(rows.some(x=>!x)||new Set(rows.map(x=>x.id)).size!==4)return null;
 const event={key,match,at:pres.at,kind:r.type,rows,round:words(h.round)};
 if(r.type==="draw")return event;
 const winner=players.find(x=>x.id===String(before[r.winner]?.id)),loser=players.find(x=>x.id===String(before[r.loser]?.id)),p=r.points||{};
 if(!winner||!["ron","tsumo"].includes(r.method))return null;
 const base=r.method==="ron"?p.ron:p.each!=null?p.each*3:p.parent+p.child*2;
 if(!Number.isFinite(base)||base<0||base>200000||!Number.isFinite(p.total)||p.total<0||p.total>200000)return null;
 const fmt=n=>Number.isFinite(n)?n.toLocaleString("ja-JP"):"―";
 return {...event,winner:winner.id,name:winner.name,team:winner.team,color:winner.teamColor,base,total:p.total,
  payment:r.method==="ron"?"ロン"+(loser?" ／ 放銃："+loser.name:""):"ツモ　"+(p.each!=null?fmt(p.each)+"オール":fmt(p.child)+" / "+fmt(p.parent)),
  value:Number(r.yakuman)>0?(r.yakuman===1?"役満":r.yakuman+"倍役満"):[words(r.limit),Number.isInteger(r.han)&&r.han>0?r.han+"翻":"",Number.isInteger(r.fu)&&r.fu>0?r.fu+"符":""].filter(Boolean).join("　"),
  yaku:getDisplayYakuNames(r).map(words).filter(Boolean).slice(0,24)};
}
export function linkedWaitStatus(player,meta){
 const ids=player.waits.map(w=>w.id).sort(),manual=[...meta.waits].sort();
 const same=ids.length>0&&JSON.stringify(ids)===JSON.stringify(manual)&&player.state==="ready"&&!player.waitHeld;
 return {furiten:player.furiten==="yes"||same&&meta.furiten==="yes"?"yes":"unknown",yakuStatus:same&&!meta.riichi?meta.yakuStatus:"unknown"};
}

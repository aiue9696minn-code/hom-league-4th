// Read only the explicitly selected HOM.LEAGUE rehearsal table.
// Never query official/live or activeMatches, and never write to Firebase.
const ROOT="https://homleague-4th-season-default-rtdb.asia-southeast1.firebasedatabase.app";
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
  return {id:String(p.id),seat:p.seat,name:str(p.name),team:str(p.teamName),score:p.score};
 });
 if(players.some(p=>!p)||new Set(players.map(p=>p.id)).size!==4||new Set(players.map(p=>p.seat)).size!==4)return null;
 if(!Number.isInteger(raw.kyoku)||raw.kyoku<0||!Number.isInteger(raw.honba)||raw.honba<0||raw.honba>999||!Number.isInteger(raw.kyotaku)||raw.kyotaku<0||raw.kyotaku>999)return null;
 const round=raw.status==="finished"?"試合終了":(raw.kyoku<4?"東":"南")+(raw.kyoku%4+1)+"局";
 return {key:JSON.stringify([table,raw.matchId,raw.startedAt]),round,honba:raw.honba,sticks:raw.kyotaku,players};
}
export function mapMetadata(meta,bottomId){
 if(!meta||!bottomId)return null;
 const bottom=meta.players.find(p=>p.id===bottomId);
 if(!bottom)return null;
 const start=WINDS.indexOf(bottom.seat);
 const players=WINDS.map((_,i)=>meta.players.find(p=>p.seat===WINDS[(start+i)%4]));
 return {round:meta.round,honba:meta.honba,sticks:meta.sticks,players};
}

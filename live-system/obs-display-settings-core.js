export const STAGES=Object.freeze(["regular","semifinal","final"]);
export function normalizeDisplaySettings(raw,rehearsal=false){
 if(!raw||typeof raw!=="object"||!Number.isInteger(raw.season)||raw.season<1||raw.season>99||!STAGES.includes(raw.stage)||(rehearsal&&raw.season!==4))return null;
 return {season:raw.season,stage:raw.stage};
}
export function settingsPath(rehearsal=false){return rehearsal?"statistics/rehearsal/obsDisplaySettings":"statistics/obsDisplaySettings";}
export function shouldFollowDisplaySettings(search,isObs=false){
 const q=new URLSearchParams(search);
 return q.get("demo")!=="1"&&q.get("fixed")!=="1"&&(isObs||q.get("follow")==="1");
}
export function displaySettingsURL(href,settings){
 const u=new URL(href);
 const clean=normalizeDisplaySettings(settings,u.searchParams.get("rehearsal")==="1");
 if(!clean)return u.href;
 u.searchParams.set("season",String(clean.season));
 u.searchParams.set("stage",clean.stage);
 return u.href;
}

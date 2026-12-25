import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
// Public read-only Firebase feed. Existing SDK/config; no authentication required.
import {db} from "./firebase-config.js";
import {onValue,ref} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
export function watchPublicStats(onData,onError,keys=["schedule","results","settings"]){
  const paths={schedule:statsPath("schedule"),results:statsPath("officialMatches"),settings:statsPath("competitionSettings"),portraits:"statistics/playerPortraits"};
  const unsub=keys.map(key=>onValue(ref(db,paths[key]),s=>onData(key,key==="settings"?s.val()||{}:Object.values(s.val()||{})),e=>onError(key,e)));
  return ()=>unsub.forEach(f=>f());
}

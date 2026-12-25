// Rehearsal storage never writes to official match or result paths.
export const REHEARSAL=typeof location!=="undefined"&&new URLSearchParams(location.search).get("rehearsal")==="1";
export const statsPath=name=>REHEARSAL?"statistics/rehearsal/"+name:"statistics/"+name;
export const activePath=table=>REHEARSAL?"activeMatches/rehearsal/"+table:"activeMatches/"+table;
export const archivePath=id=>REHEARSAL?"matches/rehearsal/"+id:"matches/"+id;
export const livePath=table=>REHEARSAL?statsPath("live")+"/"+table:"live/"+table;
export function markRehearsal({badge=true}={}){
 if(!REHEARSAL||typeof document==="undefined")return;
 document.documentElement.dataset.rehearsal="true";
 document.title="【模擬対局】"+document.title;
 if(badge&&!document.getElementById("rehearsal-banner")){
  const b=document.createElement("div");b.id="rehearsal-banner";b.textContent="模擬対局 / REHEARSAL　｜　本番成績に反映されません";
  b.style.cssText="position:relative;z-index:9999;padding:7px 12px;background:#ffd16a;color:#172035;text-align:center;font:bold 13px sans-serif;";
  document.body.prepend(b);
 }
 for(const a of document.querySelectorAll("a[href]")){
  const u=new URL(a.href,location.href);
  if(u.origin!==location.origin||a.hasAttribute("data-production"))continue;
  if(/(?:historical-stats|player-compare|master|final)\.html$/.test(u.pathname)){a.hidden=true;a.style.display="none";continue;}
  if(/(?:index|control|live|obs-links|match-data|overlay|obs-team-ranking|obs-player-ranking|obs-match-card|obs-match-stats)\.html$/.test(u.pathname)){
    u.searchParams.set("rehearsal","1");a.href=u.href;
  }
 }
}

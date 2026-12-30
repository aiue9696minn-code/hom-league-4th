import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {REHEARSAL,markRehearsal} from "./data-scope.js?v=1";
import {playAligned} from "./obs-cue-playback.js?v=1";
import {CUES} from "./obs-ranking-cues.js?v=2";
import {applyBroadcastDisplaySettings} from "./obs-display-settings.js?v=1";
await applyBroadcastDisplaySettings();
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),scene=$("scene");
const stageKey=["regular","semifinal","final"].includes(q.get("stage"))?q.get("stage"):"regular";
const season=REHEARSAL?4:Number(q.get("season"))||3,stage=({regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"})[q.get("stage")]||"REGULAR";
const type=["waiting","start","break","end"].includes(q.get("view"))?q.get("view"):"waiting";
const section=Number(q.get("section")),game=Number(q.get("game"));
const label=Number.isInteger(section)&&section>0&&[1,2].includes(game)?`第${section}節 第${game}試合`:"";
const texts={waiting:["COMING SOON","まもなく配信を開始します"],start:["MATCH START",label?label+"　まもなく対局開始":"まもなく対局開始"],break:["INTERMISSION","次の対局までしばらくお待ちください"],end:["THANK YOU","ご視聴ありがとうございました"]};
$("season").textContent=(REHEARSAL?"REHEARSAL":season+(season%100>=11&&season%100<=13?"th":({1:"st",2:"nd",3:"rd"}[season%10]||"th"))+" SEASON")+"  /  "+stage;
$("title").textContent=texts[type][0];$("detail").textContent=texts[type][1];$("rehearsal").hidden=!REHEARSAL;
if(REHEARSAL)markRehearsal({badge:false});
const scale=()=>scene.style.setProperty("--scale",Math.min(innerWidth/1920,innerHeight/1080));scale();addEventListener("resize",scale);
const audio=new Audio(CUES.intro);audio.preload="auto";audio.volume=.72;audio.muted=false;
const life=window.homObsLifecycle,sceneMode=!!window.obsstudio&&!!life&&q.get("trigger")!=="load";
let serial=0;function stop(){++serial;if(sceneMode){scene.classList.add("stage-standby");if(type!=="waiting")document.documentElement.classList.add("stage-pending");}scene.classList.remove("intro");audio.pause();audio.currentTime=0;$("sound").hidden=true}
async function enter(){
 stop();const n=serial;audio.muted=false;audio.volume=.72;
 const ok=await playAligned(audio,{isCurrent:()=>n===serial&&(!sceneMode||life.isOnAir())});
 if(n!==serial||(sceneMode&&!life.isOnAir()))return;
 scene.classList.add("intro");scene.classList.remove("stage-standby");document.documentElement.classList.remove("stage-pending");
 $("sound").hidden=ok||!!window.obsstudio;
}
$("sound").onclick=enter;
if(sceneMode){stop();life.subscribe(active=>active?enter():stop());if(life.isOnAir())enter()}else enter();

watchObsCue({target:"stage-"+type,context:()=>({season,stage:stageKey}),onCue:command=>{
 if(type==="start"&&Number.isInteger(command.section)&&[1,2].includes(command.game))$("detail").textContent="第"+command.section+"節 第"+command.game+"試合　まもなく対局開始";
 if(!sceneMode||life.isOnAir())enter();
},onError:e=>console.warn("OBS cue:",e.message)});

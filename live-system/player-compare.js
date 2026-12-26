import {historicalMatches} from "./historical-match-archive.js";
import {startPublicFeed,readPublic} from "./public-stats-feed.js?v=2";
import {SEASON3_REGULAR_URL,readSeason3Regular} from "./standings-engine.js?v=2";
import {SEASON3_HAND_URL,buildRegularLive} from "./season3-live-regular.js?v=2";
import {getHistoricalRanking,updateHistoricalSources} from "./historical-stats-engine.js";
import {readLegacyMatches,validOfficialMatches,selectMatches,getScopePlayers,headToHead,AXES,radarValues} from "./player-compare-engine.js?v=1";
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const qs=new URLSearchParams(location.search);
let season=Number(qs.get("season"))||3,scope=["regular","post","career"].includes(qs.get("scope"))?qs.get("scope"):"regular";
if(!Number.isInteger(season)||season<1||season>99)season=3;
let regular=null,legacyGames=[],official=[],raw=[],officialStatus="公式成績取得中…",legacyStatus="3期REGULAR取得中…",busy=false;
let players=[],games=[],matrix=new Map(),selected=["","","",""],chosenPair=null;
const palette=["#f5a8d0","#94d9ed","#eac36b","#8bd7a7"];
const controls=Array.from({length:4},(_,i)=>{let l=node("label","選手 "+(i+1)),s=node("select");s.setAttribute("aria-label","比較する選手"+(i+1));s.addEventListener("change",()=>{selected[i]=s.value;for(let j=0;j<4;j++)if(j!==i&&selected[j]===s.value)selected[j]="";renderSelections();renderRadar()});l.append(s);$("player-selects").append(l);return s});
function updateUrl(){const u=new URL(location.href);u.searchParams.set("season",season);u.searchParams.set("scope",scope);history.replaceState(null,"",u);}
function renderSelections(){
  controls.forEach((s,i)=>{s.replaceChildren(new Option("選択なし",""),...players.map(p=>new Option(p.name,p.id)));s.value=selected[i];s.disabled=!players.length;});
}
function svg(tag,attrs,text){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!=null)n.textContent=text;return n}
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const fmtPt=v=>(v>0?"+":"")+(Math.abs(v)<0.000001?0:v).toFixed(1);
function renderRadar(){
  const root=$("radar");root.replaceChildren();
  const cx=195,cy=175,r=124,coords=[[0,-1],[1,0],[0,1],[-1,0]];
  const point=(i,k)=>[cx+coords[i][0]*r*k,cy+coords[i][1]*r*k];
  for(let k=0.25;k<=1;k+=0.25)root.append(svg("polygon",{points:coords.map((_,i)=>point(i,k).join(",")).join(" "),stroke:"#3b506d",fill:"none"}));
  for(let i=0;i<4;i++){
    const [x,y]=point(i,1);root.append(svg("line",{x1:cx,y1:cy,x2:x,y2:y,stroke:"#3b506d"}));
    const [lx,ly]=point(i,1.19);root.append(svg("text",{x:lx,y:ly+4,class:"radar-label"},AXES[i].label));
  }
  const chosen=selected.map((id,i)=>({p:players.find(p=>p.id===id),i})).filter(x=>x.p);
  const vals=radarValues(players,chosen.map(x=>x.p)),legend=$("radar-legend");legend.replaceChildren();
  chosen.forEach(({p,i},j)=>{
    const value=vals[j],color=palette[i];
    if(value.every(finite))root.append(svg("polygon",{points:value.map((v,k)=>point(k,v).join(",")).join(" "),stroke:color,fill:color,class:"radar-area"}));
    value.forEach((v,k)=>{if(finite(v)){const [x,y]=point(k,v);root.append(svg("circle",{cx:x,cy:y,r:4,fill:color,stroke:"#0d182a","stroke-width":1.5}));}});
    const row=node("div",null,"radar-legend-row"),sw=node("i",null,"radar-swatch");sw.style.backgroundColor=color;row.append(sw,node("span",p.name));legend.append(row);
  });
  const tbl=node("table"),thead=node("thead"),hr=node("tr");
  hr.append(node("th","成績"));chosen.forEach(({p,i})=>{let th=node("th",p.name);th.style.borderBottom="3px solid "+palette[i];hr.append(th)});thead.append(hr);tbl.append(thead);
  const body=node("tbody");for(const a of AXES){const tr=node("tr");tr.append(node("th",a.label));for(const {p} of chosen){const v=a.read(p);tr.append(node("td",finite(v)?a.format(v):"—"));}body.append(tr);}
  const tr=node("tr");tr.append(node("th","出場試合数"));for(const {p} of chosen)tr.append(node("td",p.games??"—"));body.append(tr);tbl.append(body);
  $("compare-values").replaceChildren(chosen.length?tbl:node("p","比較する選手を選択してください。","compare-empty"));
}
function displayPair(a,b){
  chosenPair=[a.id,b.id];const c=matrix.get(a.id)?.get(b.id);
  $("pair-detail").textContent=c?a.name+" vs "+b.name+" ｜ "+c.games+"試合 ｜ 累計 "+fmtPt(c.diff10/10)+" pt ｜ "+c.wins+"勝 "+c.losses+"敗 "+c.ties+"分（ポイント比較）":a.name+" vs "+b.name+" ｜ 収録済みの同卓記録なし";
}
function renderMatrix(){
  const root=$("matrix"),left=root.scrollLeft,top=root.scrollTop,mode=$("matrix-mode").value;
  if(!players.length){root.replaceChildren(node("p","確定試合・成績を取得すると表示します。","compare-empty"));return;}
  const tbl=node("table"),head=node("thead"),hr=node("tr");hr.append(node("th","選手 ↓ ／ 相手 →"));players.forEach(p=>hr.append(node("th",p.name)));head.append(hr);tbl.append(head);
  const body=node("tbody");
  for(const a of players){const tr=node("tr");tr.append(node("th",a.name));for(const b of players){
    const c=matrix.get(a.id)?.get(b.id),td=node("td",null,"compare-none");
    if(c){td.className=mode==="count"?"compare-neutral":c.diff10>0?"compare-positive":c.diff10<0?"compare-negative":"compare-neutral";const label=mode==="count"?String(c.games):fmtPt(c.diff10/10/(mode==="average"?c.games:1));const btn=node("button",label);btn.type="button";btn.title=a.name+" vs "+b.name+" ("+c.games+"試合)";btn.setAttribute("aria-label",btn.title+" "+label);btn.onclick=()=>displayPair(a,b);td.append(btn);}
    else td.textContent=a.id===b.id?"×":"—";
    tr.append(td);
  }body.append(tr)}tbl.append(body);root.replaceChildren(tbl);root.scrollLeft=left;root.scrollTop=top;
  if(chosenPair){const [a,b]=chosenPair.map(id=>players.find(p=>p.id===id));if(a&&b)displayPair(a,b);else chosenPair=null;}
  if(!chosenPair)$("pair-detail").textContent="マスを選ぶと対戦結果の内訳を確認できます。";
}
function render(){
  const seasons=[...new Set([1,2,3,4,season,...official.map(m=>m.season)])].sort((a,b)=>a-b);
  $("season").replaceChildren(...seasons.map(n=>new Option(n+({1:"st",2:"nd",3:"rd"}[n]||"th")+" Season",n)));
  $("season").value=season;$("season").disabled=scope==="career";
  if(season<3&&scope==="post")scope="regular";
  document.querySelectorAll("[data-scope]").forEach(b=>{b.setAttribute("aria-pressed",String(scope===b.dataset.scope));b.disabled=season<3&&scope!=="career"&&b.dataset.scope==="post";if(b.dataset.scope==="regular")b.textContent=season<3&&scope!=="career"?"収録全試合":"REGULAR";});
  try{
    games=scope==="career"?[...historicalMatches,...selectMatches({scope,season,legacyGames,official})]:season<3?historicalMatches.filter(m=>m.season===season):selectMatches({scope,season,legacyGames,official});
    players=(scope==="career"||season>=3?getScopePlayers({scope,season,games,regular,careerRows:scope==="career"?getHistoricalRanking("all"):[]}):getHistoricalRanking(season).map(p=>({...p,id:p.playerId,fourthAvoidance:p.fourthAvoidanceRate}))).sort((a,b)=>a.name.localeCompare(b.name,"ja"));
    matrix=headToHead(games);selected=selected.map(id=>players.some(p=>p.id===id)?id:"");
    if(!selected.some(Boolean)&&players.length)selected[0]=players[0].id;
    $("status").textContent=officialStatus+" ／ "+legacyStatus+" ／ "+players.length+"人";
    $("coverage").textContent=(scope==="career"?"1期96試合、2期112試合、3期以降の取得済み試合を集計。2期の対局ID16・23は西家欠損のため確認できる選手同士のみ集計。":season<3?"当該シーズンの収録全試合。節・ステージの区分は未確認。"+(season===2?"対局ID16・23は西家欠損。":""):scope==="post"?"SEMI FINALとFINALの確定試合を合算。":"選択シーズンのREGULAR確定試合。")+" 収録 "+games.length+" 試合。縦の選手のpt − 横の相手のptを同卓した試合だけで合計。";
    renderSelections();renderRadar();renderMatrix();
  }catch(e){$("status").textContent="比較データを確認できません："+e.message;players=[];matrix=new Map();renderSelections();renderRadar();renderMatrix();}
}
document.querySelectorAll("[data-scope]").forEach(b=>b.onclick=()=>{scope=b.dataset.scope;chosenPair=null;updateUrl();render()});
$("season").onchange=()=>{season=Number($("season").value);chosenPair=null;updateUrl();render()};
$("matrix-mode").onchange=renderMatrix;
startPublicFeed({keys:["results"],onData(key,records,live){
  try{official=validOfficialMatches(records);raw=records;updateHistoricalSources({records:raw});officialStatus=live?"公式成績リアルタイム":"公式成績定期更新";}
  catch(e){officialStatus="公式成績検証エラー（前回データ維持）";}render();
},onError(){officialStatus="公式成績接続エラー（前回データ維持）";render();}});
async function refreshLegacy(){
  if(busy)return;busy=true;
  try{
    const [m,h]=await Promise.allSettled([readPublic(SEASON3_REGULAR_URL,true),readPublic(SEASON3_HAND_URL,true)]);
    if(m.status!=="fulfilled")throw m.reason;
    const validated=readLegacyMatches(m.value);
    let data;try{data=buildRegularLive(m.value,h.status==="fulfilled"?h.value:null)}catch{data=readSeason3Regular(m.value)}
    regular=data;legacyGames=validated;
    if(data.fullStats)updateHistoricalSources({regular:data});
    legacyStatus="3期REGULAR 112試合"+(data.regularMeta?.partialHandData||!data.fullStats?"（詳細の一部未確認）":"");
  }catch{legacyStatus="3期REGULAR取得エラー（前回データ維持）";}
  finally{busy=false;render();}
}
render();refreshLegacy();setInterval(()=>{if(!document.hidden)refreshLegacy()},60000);

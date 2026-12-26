import {historicalMatches} from "./historical-match-archive.js";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {startPublicFeed,readPublic} from "./public-stats-feed.js?v=4";
import {SEASON3_TEAMS,SEASON3_REGULAR_URL} from "./standings-engine.js?v=2";
import {SEASON3_HAND_URL} from "./season3-live-regular.js?v=2";
import {readLegacyMatchDetails,isMatchSummary,readDetail} from "./match-detail-engine.js?v=1";
import {FIELDS,getFilterOptions,matchesFilter,matchLabel} from "./match-data-filter.js?v=2";
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{let e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const params=new URLSearchParams(location.search);
let season=REHEARSAL?4:Number(params.get("season"))||3,stage=["regular","semifinal","final"].includes(params.get("stage"))?params.get("stage"):"regular",chosen=params.get("match")||"",legacy=[],official=[],status1="公式成績取得中…",status2="3期REGULAR取得中…",busy=false,model=null,hidden=new Set();
const filters=Object.fromEntries(FIELDS.map(([key])=>[key,new Set(params.getAll("filter-"+key))]));
let allParticipants=params.get("participants")==="all";
const filterControls=new Map();
for(const [key,label] of FIELDS){
 const d=node("details",null,"md-filter-field"),summary=node("summary",label),list=node("div",null,"md-filter-options");
 d.append(summary,list);$("filters").append(d);filterControls.set(key,{summary,list,signature:null,label});
}
function clearFilters(){for(const [key] of FIELDS)filters[key].clear();allParticipants=false;}
function renderFilters(scope,items){
 const options=getFilterOptions(scope);
 for(const [key] of FIELDS){
  const {summary,list,label}=filterControls.get(key),selected=filters[key];
  const choices=[...options[key]];
  for(const value of selected)if(!choices.some(([v])=>v===value))choices.push([value,value+"（該当なし）"]);
  summary.textContent=label+" / "+(selected.size?selected.size+"件選択":"すべて");
  const signature=JSON.stringify(choices);
  if(filterControls.get(key).signature!==signature){
   list.replaceChildren(...choices.map(([value,text])=>{
    const l=node("label",null,"md-filter-option"),i=node("input");i.type="checkbox";i.value=value;i.checked=selected.has(value);
    i.onchange=()=>{if(i.checked)selected.add(value);else selected.delete(value);render();};l.append(i,node("span",text));return l;
   }));
   if(!choices.length)list.append(node("p","選択肢なし","hint"));
   filterControls.get(key).signature=signature;
  }else for(const i of list.querySelectorAll("input"))i.checked=selected.has(i.value);
 }
 $("filter-all").checked=allParticipants;
 $("filter-count").textContent=items.length+" / "+scope.length+" 試合";
 const old=$("filter-results").scrollTop;
 const rows=items.slice().reverse().map(m=>{
  const b=node("button",null,"md-filter-match");b.type="button";b.setAttribute("aria-pressed",String(m.matchId===chosen));
  b.append(node("strong",matchLabel(m)),node("span",m.players.map(p=>p.name).join(" / ")));
  b.onclick=()=>{chosen=m.matchId;render();$("title").scrollIntoView({block:"start",behavior:"smooth"});};return b;
 });
 $("filter-results").replaceChildren(...(rows.length?rows:[node("p","条件に一致する試合がありません。","matchdata-empty")]));
 $("filter-results").scrollTop=old;
}
$("filter-reset").onclick=()=>{clearFilters();render();};
$("filter-all").onchange=()=>{allParticipants=$("filter-all").checked;render();};
if(!Number.isInteger(season)||season<1||season>99)season=3;
const labels={archive:"収録全試合",regular:"REGULAR",semifinal:"SEMI FINAL",final:"FINAL"};
const colors=["#f4a8ce","#93dcf0","#f0cc70","#91dfab"],finite=v=>typeof v==="number"&&Number.isFinite(v);
const integer=v=>finite(v)?Math.round(v).toLocaleString("ja-JP"):"—",point=v=>finite(v)?(v>0?"+":"")+(v/10).toFixed(1)+" pt":"—";
const rate=(a,b)=>finite(a)&&finite(b)&&b>0?(a/b*100).toFixed(1)+"%":"—";
const average=(a,b)=>finite(a)&&finite(b)&&b>0?integer(a/b):"—";
const color=(p,i)=>/^#[0-9a-f]{6}$/i.test(p.teamColor||"")?p.teamColor:SEASON3_TEAMS[p.teamName]?.color||colors[i];
function chartColor(p,i){const c=color(p,i);const rgb=c.slice(1).match(/../g).map(v=>parseInt(v,16));if(Math.max(...rgb)<145)return "#"+rgb.map(v=>Math.round(v*.65+255*.35).toString(16).padStart(2,"0")).join("");return c;}
function url(){const u=new URL(location.href);u.searchParams.set("season",season);u.searchParams.set("stage",stage);if(chosen)u.searchParams.set("match",chosen);else u.searchParams.delete("match");for(const [k] of FIELDS){u.searchParams.delete("filter-"+k);for(const v of filters[k])u.searchParams.append("filter-"+k,v);}if(allParticipants)u.searchParams.set("participants","all");else u.searchParams.delete("participants");history.replaceState(null,"",u);}
function empty(id,message){$(id).replaceChildren(node("p",message,"matchdata-empty"));}
function table(id,headers,rows){
  const t=node("table"),h=node("thead"),hr=node("tr");headers.forEach(v=>{const th=node("th",v);th.scope="col";hr.append(th);});h.append(hr);const b=node("tbody");
  for(const row of rows){const tr=node("tr");row.forEach((v,i)=>tr.append(node("td",v,i===0?"md-text":"")));b.append(tr);}t.append(h,b);$(id).replaceChildren(t);
}
function svg(tag,attrs,txt){const n=document.createElementNS("http://www.w3.org/2000/svg",tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(txt!=null)n.textContent=txt;return n}
function renderChart(){
  const detail=readDetail(model);$("legend").replaceChildren();
  if(!detail){empty("chart","局ごとの持ち点が未収録、または最終素点と一致しないため、推移は表示できません。");empty("hands","局別明細なし");return;}
  const {playerIds,steps}=detail,players=orderedPlayers(model);
  // Keep the result cards, metric columns, legend and hand table in the same order.
  // Scores remain linked to the original player ID, never to the sorted array index.
  const scoreIndex=players.map(p=>playerIds.indexOf(p.id));
  const old=$("chart").scrollLeft,w=Math.max(780,steps.length*68+100),h=380,pad={l:68,r:24,t:15,b:68};
  const graph=svg("svg",{width:w,height:h,viewBox:"0 0 "+w+" "+h,role:"img","aria-label":"局別持ち点推移"});
  const all=steps.flatMap(s=>s.scores),min=Math.floor(Math.min(...all)/10000)*10000,max=Math.ceil(Math.max(...all)/10000)*10000||10000,x=i=>pad.l+(w-pad.l-pad.r)*i/(steps.length-1),y=v=>pad.t+(h-pad.t-pad.b)*(max-v)/Math.max(10000,max-min);
  for(let v=min;v<=max;v+=10000){let yy=y(v);graph.append(svg("line",{x1:pad.l,x2:w-pad.r,y1:yy,y2:yy,stroke:v===0?"#a9b8ce":"#32435b"}),svg("text",{x:pad.l-8,y:yy+4,fill:"#a9b8ce","text-anchor":"end","font-size":11,"font-family":"Orbitron"},integer(v)));}
  steps.forEach((s,i)=>{let xx=x(i);graph.append(svg("line",{x1:xx,x2:xx,y1:pad.t,y2:h-pad.b,stroke:"#25364d"}),svg("text",{x:xx,y:h-pad.b+16,fill:"#c4d0e4","font-size":11,"text-anchor":"end",transform:"rotate(-48 "+xx+" "+(h-pad.b+16)+")"},s.label));});
  players.forEach((p,i)=>{
    const c=chartColor(p,i),active=!hidden.has(p.id);
    if(active)graph.append(svg("polyline",{points:steps.map((s,j)=>x(j)+","+y(s.scores[scoreIndex[i]])).join(" "),"stroke-width":3.1,stroke:c,fill:"none","stroke-linejoin":"round"}));
    const b=node("button",null),sw=node("i");sw.style.backgroundColor=c;b.append(sw,node("span",p.name));b.setAttribute("aria-pressed",String(active));b.onclick=()=>{if(hidden.has(p.id))hidden.delete(p.id);else hidden.add(p.id);renderChart()};$("legend").append(b);
  });
  $("chart").replaceChildren(graph);$("chart").scrollLeft=old;
  table("hands",["局","結果",...players.map(p=>p.name)],steps.slice(1).map(s=>[s.label,s.result||"—",...scoreIndex.map(i=>integer(s.scores[i]))]));
}
const orderedPlayers=m=>[...m.players].sort((a,b)=>a.rank-b.rank||b.score-a.score);
function renderMatch(){
  if(!model){$("title").textContent="試合結果";$("handcount").textContent="";for(const id of ["results","stats","chart","hands"])empty(id,"表示できる確定試合がありません。");$("legend").replaceChildren();return;}
  const players=orderedPlayers(model),rows=players.map((p,i)=>{
    const c=node("div",null,"matchdata-card");c.classList.toggle("light-team",String(p.teamName||"").trim().toLowerCase()==="mavericks");c.style.setProperty("--match-team",color(p,i));
    c.append(node("strong",p.rank+"位","matchdata-rank"),node("span",p.name,"matchdata-name"),node("span",p.teamName,"matchdata-team"),node("strong",integer(p.score)+" 点","matchdata-score"),node("strong",point(p.points10),"matchdata-point"));return c;});
  $("title").textContent=matchLabel(model);$("handcount").textContent=(finite(model.recordedHands)?model.recordedHands+"局":"局数未確認")+(model.partial?" ／ 西家の記録なし":"");
  $("results").replaceChildren(...rows);
  const fields=[["和了数",p=>integer(p.wins)],["放銃数",p=>integer(p.deals)],["立直回数",p=>integer(p.riichiCount)],["副露局数",p=>integer(p.openRounds)],["和了率",p=>rate(p.wins,p.rounds)],["放銃率",p=>rate(p.deals,p.rounds)],["立直率",p=>rate(p.riichiCount,p.rounds)],["副露率",p=>rate(p.openRounds,p.rounds)],[model.archive?"平均和了打点（総合）":"平均和了打点",p=>average(model.archive?p.winPointsTotal:p.winPointsRecorded,p.wins)],["平均放銃打点",p=>average(p.dealPoints,p.deals)]];
  if(model.archive)fields.push(["立直和了率",p=>rate(p.riichiWins,p.riichiCount)],["立直放銃率",p=>rate(p.riichiDeals,p.riichiCount)],["平均和了打点（基本）",p=>average(p.winPointsBase,p.wins)],["流局時テンパイ率",p=>rate(p.tenpaiDraws,p.draws)]);
  $("stats-note").textContent=model.archive?"1・2期は原本の和了点数（総合・基本）を区別して表示。未収録・整合しない項目は — です。":"平均打点は記録された和了点（本場込み、供託除外）。未収録・未確認の項目は — です。";
  table("stats",["項目",...players.map(p=>p.name)],fields.map(([k,f])=>[k,...players.map(f)]));renderChart();
}
function render(){
  const all=[...(REHEARSAL?[]:historicalMatches),...legacy,...official],seasons=(REHEARSAL?[4]:[...new Set([1,2,3,4,season,...all.map(m=>m.season)])]).sort((a,b)=>a-b);
  $("season").replaceChildren(...seasons.map(s=>new Option(REHEARSAL?"模擬対局":s+({1:"st",2:"nd",3:"rd"}[s]||"th")+" Season",s)));$("season").value=season;$("season").disabled=REHEARSAL;
  const stages=season<3?["archive"]:["regular",...(all.some(m=>m.season===season&&m.stage==="semifinal")||stage==="semifinal"?["semifinal"]:[]),"final"];
  if(!stages.includes(stage))stage=stages[0];
  $("stage").replaceChildren(...stages.map(s=>new Option(labels[s],s)));$("stage").value=stage;
  const scope=all.filter(m=>m.season===season&&m.stage===stage).sort((a,b)=>a.matchNumber-b.matchNumber);
  const items=scope.filter(m=>matchesFilter(m,filters,allParticipants));
  if(items.length&&!items.some(m=>m.matchId===chosen))chosen=items.at(-1)?.matchId||"";
  if(!items.length&&scope.length)chosen="";
  if(model?.matchId!==chosen)hidden.clear();model=items.find(m=>m.matchId===chosen);$("match").replaceChildren(...items.map(m=>new Option(matchLabel(m),m.matchId)));$("match").disabled=!items.length;$("match").value=chosen;
  $("status").textContent=season<3?"過去の試合別集計 ／ "+items.length+"試合（節・試合順・卓・局別明細は未収録"+(season===2?"、対局ID16・23は西家欠損":"")+"）":status1+" ／ "+status2+" ／ "+items.length+"試合";
  renderFilters(scope,items);url();renderMatch();
}
$("season").onchange=()=>{season=Number($("season").value);stage="regular";chosen="";clearFilters();render()};
$("stage").onchange=()=>{stage=$("stage").value;chosen="";clearFilters();render()};
$("match").onchange=()=>{chosen=$("match").value;render()};
startPublicFeed({keys:["results"],onData(k,records,live){
  const values=records.filter(m=>!(m.season===3&&m.stage==="regular")&&m.official===true);
  if(values.every(isMatchSummary)){official=values;status1=live?"公式成績リアルタイム":"公式成績定期更新";}else status1="公式成績の形式不正（前回結果維持）";render();
},onError(){status1="公式成績接続エラー（前回結果維持）";render()}});
async function refresh(){
 if(busy)return;busy=true;try{const [m,h]=await Promise.allSettled([readPublic(SEASON3_REGULAR_URL,true),readPublic(SEASON3_HAND_URL,true)]);if(m.status!=="fulfilled")throw m.reason;legacy=readLegacyMatchDetails(m.value,h.status==="fulfilled"?h.value:null);status2="3期REGULAR "+legacy.length+"試合（局別明細 "+legacy.filter(m=>m.detail).length+"試合）";}catch{status2="3期REGULAR取得エラー（前回結果維持）";}finally{busy=false;render();}
}
if(REHEARSAL){status2="模擬成績のみ";markRehearsal();render();}else{render();refresh();setInterval(()=>{if(!document.hidden)refresh()},60000);}

import {buildTeamTrend,trendScale,trendPoint} from "./team-trend-engine.js?v=1";

const PALETTE=["#65b4ff","#e8a7ff","#70dbc0","#ffc85b","#fa8e86","#aebdff","#9ed776","#e0ad82","#b9b7c7","#76dce9"];
function contrastLine(color,index){
  if(!/^#[0-9a-f]{6}$/i.test(color||""))return PALETTE[index%PALETTE.length];
  const rgb=color.slice(1).match(/../g).map(x=>parseInt(x,16));
  const L=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const bg=L([13,24,42]);
  let line=rgb;for(let t=.08;(L(line)+.05)/(bg+.05)<3.6&&t<=1;t+=.08)line=rgb.map(v=>Math.round(v+(255-v)*t));
  return "#"+line.map(x=>x.toString(16).padStart(2,"0")).join("");
}

export function createTeamTrendView(){
  const $=id=>document.getElementById(id),panel=$("trend-panel"),empty=$("trend-empty"),canvas=$("trend-canvas"),axis=$("trend-axis"),scroll=$("trend-scroll"),
    legend=$("trend-legend"),input=$("trend-select"),position=$("trend-position"),note=$("trend-note");
  if(!panel||!empty||!canvas||!axis||!scroll||!legend||!input||!position||!note)return {update(){}};
  let model=null,key="",signature="",selected=0,hiddenIds=new Set(),legendButtons=[],frame=0,geometry=null,followLatest=true,shouldScroll=false;
  function shownIndices(){return model.teams.flatMap((t,i)=>hiddenIds.has(t.id)?[]:[i]);}
  function labelFor(index){const s=model?.steps[index];return s?.number?("第"+s.number+"試合終了時点"):(model?.hasCarry?"開始時点（持ち越し）":"開始時点");}
  function renderDetails(){
    if(!model)return;
    const step=model.steps[selected];
    position.textContent=labelFor(selected);input.value=String(selected);
    input.setAttribute("aria-valuetext",labelFor(selected));
    for(const [i,item] of legendButtons.entries()){
      const active=!hiddenIds.has(model.teams[i].id);
      item.button.setAttribute("aria-pressed",String(active));
      item.button.classList.toggle("trend-hidden-team",!active);
      item.value.textContent=trendPoint(step.values[i]);
      item.value.classList.toggle("negative",step.values[i]<0);
      item.value.classList.toggle("positive",step.values[i]>0);
    }
  }
  function makeLegend(){
    legend.replaceChildren();legendButtons=[];
    for(const [i,t] of model.teams.entries()){
      const button=document.createElement("button");button.type="button";button.className="trend-team";
      const swatch=document.createElement("span");swatch.className="trend-swatch";swatch.style.backgroundColor=t.line;swatch.setAttribute("aria-hidden","true");
      const name=document.createElement("span");name.className="trend-team-name";name.textContent=t.name;
      const value=document.createElement("strong");value.className="trend-value";button.append(swatch,name,value);
      button.addEventListener("click",()=>{
        if(hiddenIds.has(t.id))hiddenIds.delete(t.id);
        else if(shownIndices().length>1)hiddenIds.add(t.id);
        else hiddenIds.clear();
        renderDetails();requestDraw();
      });
      legend.append(button);legendButtons.push({button,value});
    }
  }
  function select(index,scrollTo=false){
    if(!model)return;
    const next=Math.max(0,Math.min(model.steps.length-1,Math.round(index)));
    selected=next;followLatest=selected===model.steps.length-1;
    renderDetails();requestDraw();
    if(scrollTo){shouldScroll=true;}
  }
  function requestDraw(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
  function draw(){
    if(!model||panel.hidden||scroll.clientWidth<1)return;
    const n=model.steps.length,indices=shownIndices();
    const w=Math.max(scroll.clientWidth,Math.min(1500,Math.max(650,650+Math.max(0,n-25)*7)));
    const h=scroll.clientWidth<600?345:390,axisW=64;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.style.width=w+"px";canvas.style.height=h+"px";axis.style.width=axisW+"px";axis.style.height=h+"px";
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    if(axis.width!==Math.round(axisW*dpr)||axis.height!==Math.round(h*dpr)){
      axis.width=Math.round(axisW*dpr);axis.height=Math.round(h*dpr);
    }
    const g=canvas.getContext("2d"),a=axis.getContext("2d");if(!g||!a)return;
    a.setTransform(dpr,0,0,dpr,0,0);a.clearRect(0,0,axisW,h);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    const pad={left:24,right:30,top:22,bottom:58},pw=w-pad.left-pad.right,ph=h-pad.top-pad.bottom;
    const scale=trendScale(model.steps,indices);
    const x=i=>pad.left+(n===1?pw/2:pw*i/(n-1));
    const y=v=>pad.top+ph*(scale.max-v)/(scale.max-scale.min);
    geometry={w,h,pad,pw,n,x};
    g.fillStyle="#0d182a";g.fillRect(0,0,w,h);
    a.fillStyle="#0d182a";a.fillRect(0,0,axisW,h);
    a.textAlign="right";a.textBaseline="middle";a.font="700 12px Orbitron, system-ui";
    for(let v=scale.min,k=0;v<=scale.max+scale.step/100&&k<25;v+=scale.step,k++){
      const yy=y(v),zero=Math.abs(v)<scale.step/100;
      g.strokeStyle=zero?"#b8c8e3a6":"#a5b8d129";g.lineWidth=zero?1.35:1;
      g.beginPath();g.moveTo(pad.left,yy);g.lineTo(w-pad.right,yy);g.stroke();
      a.fillStyle=zero?"#eef3fb":"#aebed3";a.fillText(String(v/10),axisW-7,yy,axisW-10);
    }
    a.fillStyle="#b9c8dc";a.font="700 12px Orbitron, system-ui";a.fillText("pt",axisW-7,10);
    const tickStep=Math.max(1,Math.ceil((n-1)/Math.max(5,Math.floor(pw/95))));
    const ticks=new Set([0,n-1]);for(let i=tickStep;i<n-1;i+=tickStep)if(n-1-i>=tickStep*.6)ticks.add(i);
    g.font="700 12px 'M PLUS 1p', system-ui";g.textBaseline="top";g.textAlign="center";
    for(const i of [...ticks].sort((a,b)=>a-b)){
      const xx=x(i),s=model.steps[i];g.strokeStyle="#a5b8d129";g.lineWidth=1;g.beginPath();g.moveTo(xx,pad.top);g.lineTo(xx,pad.top+ph);g.stroke();
      g.fillStyle="#b9c8dc";g.fillText(s.number?String(s.number):"開始",xx,pad.top+ph+11);
    }
    g.fillStyle="#b9c8dc";g.fillText("確定試合番号",pad.left+pw/2,h-18);
    g.save();g.beginPath();g.rect(pad.left-6,pad.top-7,pw+12,ph+14);g.clip();
    g.lineCap="round";g.lineJoin="round";g.lineWidth=2.8;
    for(const i of indices){
      g.strokeStyle=model.teams[i].line;g.beginPath();
      model.steps.forEach((step,j)=>{const xx=x(j),yy=y(step.values[i]);if(j===0)g.moveTo(xx,yy);else g.lineTo(xx,yy);});
      g.stroke();
    }
    const xx=x(selected);g.strokeStyle="#e6c477b5";g.lineWidth=1.5;g.setLineDash([4,4]);g.beginPath();g.moveTo(xx,pad.top);g.lineTo(xx,pad.top+ph);g.stroke();g.setLineDash([]);
    for(const i of indices){
      const yy=y(model.steps[selected].values[i]);
      g.fillStyle=model.teams[i].line;g.strokeStyle="#0d182a";g.lineWidth=2.2;g.beginPath();g.arc(xx,yy,5,0,Math.PI*2);g.fill();g.stroke();
    }
    g.restore();
    if(shouldScroll){
      shouldScroll=false;scroll.scrollLeft=Math.max(0,x(selected)-scroll.clientWidth*.80);
    }
  }
  function update(state,standings){
    let next;
    try{next=buildTeamTrend({season:state.season,stage:state.stage,regular:state.regular,standings});}
    catch(e){panel.hidden=true;empty.hidden=false;empty.textContent=e.message;model=null;signature="";return;}
    if(!next.teams.length||(!next.hasMatches&&!next.hasCarry)){
      panel.hidden=true;empty.hidden=false;empty.textContent="公式試合の結果が確定すると、チームポイントの推移を表示します。";model=null;signature="";return;
    }
    const newKey=state.season+":"+state.stage;
    const newSignature=JSON.stringify([newKey,next.teams,next.steps]);
    if(signature===newSignature){requestDraw();return;}
    const previousNumber=model?.steps[selected]?.number;
    if(newKey!==key){hiddenIds.clear();followLatest=true;}
    const wasFollowing=followLatest||!model;
    next.teams.forEach((t,i)=>t.line=contrastLine(t.teamColor,i));
    model=next;key=newKey;signature=newSignature;
    hiddenIds=new Set([...hiddenIds].filter(id=>model.teams.some(t=>t.id===id)));
    if(!shownIndices().length)hiddenIds.clear();
    const priorIndex=model.steps.findIndex(s=>s.number===previousNumber);
    selected=wasFollowing||priorIndex<0?model.steps.length-1:priorIndex;
    followLatest=selected===model.steps.length-1;
    empty.hidden=true;panel.hidden=false;
    input.max=String(model.steps.length-1);input.disabled=model.steps.length<2;
    note.textContent="確定試合を試合番号順に集計。チーム名を押すと線を表示・非表示にできます。"+(model.hasCarry?" 開始時点に持ち越しポイントを含みます。":"");
    makeLegend();renderDetails();shouldScroll=wasFollowing;requestDraw();
  }
  input.addEventListener("input",()=>select(Number(input.value),true));
  $("trend-latest").addEventListener("click",()=>{if(model)select(model.steps.length-1,true);});
  $("trend-reset").addEventListener("click",()=>{if(model){hiddenIds.clear();renderDetails();requestDraw();}});
  function pick(event){
    if(!geometry||!model)return;
    const rect=canvas.getBoundingClientRect(),x=(event.clientX-rect.left)*geometry.w/rect.width;
    const i=geometry.n===1?0:Math.round((x-geometry.pad.left)/geometry.pw*(geometry.n-1));
    select(i);
  }
  canvas.addEventListener("pointermove",event=>{if(event.pointerType==="mouse")pick(event);});
  canvas.addEventListener("click",pick);
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(requestDraw).observe(scroll);
  else window.addEventListener("resize",requestDraw);
  document.fonts?.ready?.then(requestDraw);
  return {update};
}

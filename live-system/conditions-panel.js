// Shared spectator-only conditions: one card per player, one 15s window per hand.
export const CONDITIONS_MS=15000;
const reduced=()=>typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
const make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const declarations=new WeakMap();
export function clearDeclaration(card){
 const state=declarations.get(card);if(!state)return;
 for(const t of state.timers)clearTimeout(t);
 state.overlay.hidden=true;state.wipe.hidden=true;state.wipe.className="future-wipe future-action-wipe";declarations.delete(card);
}
export function showDeclaration(card,type){
 if(!["riichi","open"].includes(type)||card.parentElement?.classList.contains("conditions-active")||card.parentElement?.classList.contains("conditions-transition"))return;
 clearDeclaration(card);
 let overlay=card.querySelector(".future-declaration"),wipe=card.querySelector(".future-action-wipe");
 if(!overlay){overlay=make("div","future-declaration");card.append(overlay);}
 if(!wipe){wipe=make("div","future-wipe future-action-wipe");card.append(wipe);}
 const accent=type==="riichi"?"riichi":"open",times=[];
 overlay.className="future-declaration "+accent;overlay.replaceChildren(make("strong","future-action-text",type==="riichi"?"立直":"副露"));overlay.hidden=true;
 wipe.className="future-wipe future-action-wipe "+accent;wipe.hidden=false;
 const state={overlay,wipe,timers:times};declarations.set(card,state);
 const later=(fn,ms)=>times.push(setTimeout(()=>{if(declarations.get(card)===state)fn();},ms));
 const sweep=()=>{wipe.hidden=false;wipe.classList.remove("sweep");void wipe.offsetWidth;wipe.classList.add("sweep");};
 const hold=type==="riichi"?2400:1100;
 if(reduced()){wipe.hidden=true;overlay.hidden=false;later(()=>clearDeclaration(card),hold);return;}
 sweep();later(()=>{overlay.hidden=false;},300);later(()=>{wipe.hidden=true;},620);
 later(()=>{sweep();later(()=>{overlay.hidden=true;},300);later(()=>clearDeclaration(card),620);},620+hold);
}
export function createConditionsPanel(board,getCards,{duration=CONDITIONS_MS}={}){
 let key=null,timers=[],visible=false,signature="",latest=null,latestTeam=false;
 const title=make("div","future-condition-title", "オーラス条件"),wipe=make("div","future-wipe future-condition-wipe");
 title.hidden=wipe.hidden=true;board.append(title,wipe);
 const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
 const conceal=()=>{visible=false;signature="";board.classList.remove("conditions-active");for(const {card} of getCards()){const el=card.querySelector(".condition-body");if(el)el.hidden=true;}};
 const sweep=()=>{wipe.hidden=false;wipe.classList.remove("sweep");void wipe.offsetWidth;wipe.classList.add("sweep");};
 const clear=()=>{for(const t of timers)clearTimeout(t);timers=[];conceal();title.hidden=wipe.hidden=true;wipe.classList.remove("sweep");title.classList.remove("title-in");board.classList.remove("conditions-transition");};
 const element=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;};
 function draw(rows,team){
  const cards=getCards(),byId=new Map(rows.map(p=>[String(p.id),p]));
  const sig=JSON.stringify([rows,team,cards.map(c=>c.id)]);
  if(sig===signature)return;signature=sig;
  for(const {card,id} of cards){
   let body=card.querySelector(".condition-body");
   if(!body){body=element("div","condition-body");card.append(body);}
   const p=byId.get(String(id));body.hidden=!p;
   if(!p)continue;
   const section=(title,options,fallback)=>{
    const group=element("section","condition-group");
    group.append(element("div","condition-label",title));
    const list=element("div","condition-options");
    if(options?.length)for(const o of options){
     const option=element("div","condition-option");
     const line=element("strong","condition-line");
     for(const part of String(o.label).split(/([0-9,／/]+)/)){if(!part)continue;line.append(element("span",/^[0-9,／/]+$/.test(part)?"condition-number":"condition-word",part));}
     option.append(line);
     const names=o.whoNames?.length?o.whoNames:o.who?[o.who]:[];
     if(names.length){const target=element("div","condition-target");for(const name of names)target.append(element("span","condition-who",name));option.append(target);}
     list.append(option);
    }else list.append(element("div","condition-fallback",fallback));
    group.append(list);return group;
   };
   const sameTop=p.rank===2&&p.matchOptions?.length&&JSON.stringify(p.matchOptions)===JSON.stringify(p.topOptions);
   body.replaceChildren(
    section(sameTop?"トップ条件":"着順アップ",p.matchOptions,p.rank===1?"現在1位":"条件なし"),
    ...(!sameTop&&!p.soleTop?[section("トップ条件",p.topOptions,"条件なし")]:[]),
    ...(team?[section("チーム順位",p.teamOptions,p.teamRank==null?"成績取得待ち":p.teamRank===1?"現在1位":"条件なし")]:[])
   );
   body.dataset.groups=String(body.children.length);
  }
  board.classList.add("conditions-active");
  // Measure once after a changed panel (not per frame). Preserve a single line
  // even when a long payment or name must fit alongside another option.
  const fit=()=>{
   if(!visible||typeof getComputedStyle!=="function")return;
   for(const {card} of getCards())for(const line of card.querySelectorAll(".condition-line,.condition-who")){
    if(line.clientWidth>0&&line.scrollWidth>line.clientWidth){
     const size=parseFloat(getComputedStyle(line).fontSize);
     line.style.fontSize=Math.max(9,Math.floor(size*line.clientWidth/line.scrollWidth)-1)+"px";
    }
   }
  };
  if(typeof requestAnimationFrame==="function")requestAnimationFrame(fit);
 }
 return (nextKey,rows,team=false)=>{
  if(!nextKey){clear();key=null;return;}
  if(!rows?.length)return;
  latest=rows;latestTeam=team;
  if(key!==nextKey){
   clear();key=nextKey;
   for(const {card} of getCards())clearDeclaration(card);
   board.classList.add("conditions-transition");
   const enter=()=>{visible=true;draw(latest,latestTeam);};
   const finish=()=>{if(reduced()){clear();return;}sweep();later(conceal,300);later(clear,620);};
   if(reduced()){enter();later(finish,duration);return;}
   title.hidden=false;title.classList.add("title-in");
   later(()=>{sweep();},1050);
   later(()=>{title.hidden=true;enter();},1350);
   later(()=>{wipe.hidden=true;},1670);
   later(finish,1670+duration);
  }else if(visible){draw(rows,team);}
 };
}

export function createConditionsPanel(node){
 let key=null,current=[],index=0,timer=0,hide=0,shown="";
 function clear(){clearTimeout(timer);clearTimeout(hide);node.hidden=true;}
 function draw(){
  const p=current[index];if(!p){node.hidden=true;return;}
  const signature=JSON.stringify(p);if(!node.hidden&&signature===shown)return;shown=signature;node.replaceChildren();
  const add=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;node.append(e);};
  add("strong","オーラス 条件","condition-heading");
  add("b",p.name,"condition-name");
  add("small","個人 "+p.rank+"位","condition-label");
  add("div",p.matchText,"condition-line");
  add("small","チーム "+(p.teamRank==null?"":p.teamRank+"位"),"condition-label");
  add("div",p.teamText,"condition-line");
  add("small","暫定・他卓変動なし／本場・供託込み","condition-note");
  node.hidden=false;
 }
 return (nextKey,rows)=>{
  if(!nextKey){clear();key=null;current=[];return;}
  if(!rows?.length)return;
  current=rows;
  if(key===nextKey){if(!node.hidden)draw();return;}
  clear();key=nextKey;index=0;
  timer=setTimeout(()=>{draw();function step(){index++;if(index>=current.length){node.hidden=true;return;}draw();hide=setTimeout(step,5000);}hide=setTimeout(step,5000);},3200);
 };
}

import {rankRecords,recordFormat,playerKey} from "./records-engine.js?v=1";
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
export function createRecordsView(root,metrics,{theme=null,historical=false}={}){
  if(!root)return {update(){}};
  let players=[],scope="",error="",key=metrics[0]?.key??"",chosen="",rankings=new Map(),signature="";
  const toolbar=node("div",null,"record-toolbar"),label=node("label","記録項目"),selector=node("select");
  selector.setAttribute("aria-label","記録項目");selector.replaceChildren(...metrics.map(m=>new Option(m.label,m.key)));label.append(selector);toolbar.append(label);
  const summary=node("p",null,"record-summary"),boards=node("div",null,"record-boards");
  const individual=node("section",null,"record-individual"),head=node("div",null,"record-toolbar"),pLabel=node("label","選手別記録"),pSelect=node("select");
  pSelect.setAttribute("aria-label","選手別記録");pLabel.append(pSelect);head.append(pLabel);
  const legend=node("div",null,"record-legend");
  for(const [label,cls] of [["TOP 3","top"],["WORST 3","worst"]]){
    const entry=node("span",null,cls),swatch=node("i");swatch.setAttribute("aria-hidden","true");entry.append(swatch,node("span",label));legend.append(entry);
  }
  legend.append(node("small","枠が太いほど1位に近い"));
  const pGrid=node("div",null,"record-metrics");individual.append(head,legend,pGrid);
  const note=node("p","同率は同順位。総ポイント・着順回数・4着回避率などは試合数等で順位を決定します。未集計の値は順位対象外です。","record-note");
  root.replaceChildren(toolbar,summary,boards,individual,note);
  function rowsFor(def){if(!rankings.has(def.key))rankings.set(def.key,rankRecords(players,def));return rankings.get(def.key);}
  function board(title,rows,def,bottom=false){
    const panel=node("section",null,"record-board "+(bottom?"record-bottom":"record-top"));panel.append(node("h3",title));
    if(!rows.length){panel.append(node("p","対象データなし","record-empty"));return panel;}
    for(const rec of rows){
      const row=node("div",null,"record-row");if(theme)theme(row,rec.player);
      const rank=bottom?rec.bottomRank:rec.rank;
      const rankBadge=node("span",String(rank),"record-rank record-rank-"+rank);
      const who=node("div",null,"record-who"),name=node("span",rec.player.name,"record-name");
      who.append(name);
      if(!historical&&rec.player.team)who.append(node("small",rec.player.team,"record-team"));
      const val=node("strong",recordFormat(rec.value,def.type),"record-value");
      row.append(rankBadge,who,val);panel.append(row);
    }
    return panel;
  }
  function renderBoards(){
    const def=metrics.find(m=>m.key===key)||metrics[0],rows=rowsFor(def);
    summary.textContent=error||scope+" ／ "+rows.length+"人の記録"+(rows.length>0&&rows.length<6?"（人数が少ないため上位・下位が重なる場合があります）":"");
    boards.replaceChildren(board("TOP 3",rows.filter(r=>r.rank<=3),def),board("WORST 3",rows.length>1?rows.filter(r=>r.bottomRank<=3).reverse():[],def,true));
  }
  function renderPerson(){
    const p=players.find(p=>playerKey(p)===chosen);
    pGrid.replaceChildren();
    if(!p){pGrid.append(node("p","対象データなし","record-empty"));return;}
    for(const def of metrics){
      const ranks=rowsFor(def),rec=ranks.find(r=>r.id===chosen),cell=node("div",null,"record-metric");
      if(theme)theme(cell,p);
      const detail=rec?rec.rank+"位 / "+ranks.length+"人":"順位なし";
      if(rec&&rec.rank<=3&&rec.bottomRank>3)cell.classList.add("record-metric-top","record-metric-place-"+rec.rank);
      if(rec&&rec.bottomRank<=3&&rec.rank>3)cell.classList.add("record-metric-bottom","record-metric-place-"+rec.bottomRank);
      cell.append(node("span",def.label,"record-label"),node("strong",recordFormat(rec?.value,def.type),"record-value"),node("small",detail,"record-detail"));
      pGrid.append(cell);
    }
  }
  selector.addEventListener("change",()=>{key=selector.value;renderBoards();});
  pSelect.addEventListener("change",()=>{chosen=pSelect.value;renderPerson();});
  return {update(next,{label="",error:issue=""}={}){
    const newSig=JSON.stringify([label,issue,next]);
    if(signature===newSig)return;
    signature=newSig;scope=label;error=issue;players=issue?[]:next;rankings.clear();
    if(!players.some(p=>playerKey(p)===chosen))chosen=players[0]?playerKey(players[0]):"";
    pSelect.replaceChildren(...players.slice().sort((a,b)=>a.name.localeCompare(b.name,"ja")).map(p=>new Option(p.name,playerKey(p))));
    pSelect.disabled=!players.length;pSelect.value=chosen;selector.value=key;
    renderBoards();renderPerson();
  }};
}

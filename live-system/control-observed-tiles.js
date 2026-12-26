import {TILES,createTile} from "./mahjong-tiles.js";
import {normalizeObserved,inferMeld,parseObservedNotation,calculateObservedWaits} from "./observed-tiles.js?v=1";
import {setObservedTiles} from "./match-engine.js?v=3";
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const tileRow=(ids,width=30)=>{const row=el("span","observed-row");for(const id of ids)row.append(createTile(id,width));return row};
const signature=p=>JSON.stringify(normalizeObserved({waits:p.waits,melds:p.melds}));
export function openObservedTiles(match,index,execute){
  const p=match.players[index];if(!p||match.status!=="playing")return;
  let d=document.getElementById("observed-tiles-dialog");
  if(!d){d=el("dialog","observed-dialog");d.id="observed-tiles-dialog";document.getElementById("control-panel").append(d);}
  let {waits,melds}=normalizeObserved({waits:p.waits,melds:p.melds});
  const baseline=signature(p);let draft=[],mode="wait";
  d.replaceChildren();
  const title=el("h2",null,p.seat+"家 "+p.name+"｜観戦用の牌表示");
  const warning=el("p","observed-warning","登録した待ち牌・副露牌は公開LIVEデータに含まれます。観戦担当者が確認した情報だけを入力し、対局選手には配信・速報を見せない運用にしてください。計算用の手牌は保存されません。");
  const status=el("p","observed-status");status.setAttribute("role","status");
  const modes=el("div","observed-modes"),waitMode=el("button",null,"待ち牌を選ぶ"),meldMode=el("button",null,"副露牌を選ぶ");waitMode.type=meldMode.type="button";modes.append(waitMode,meldMode);
  const selected=el("div","observed-summary"),palette=el("div","observed-palette");
  const add=el("button",null,"副露グループを追加"),clearDraft=el("button",null,"副露の選択をクリア");add.type=clearDraft.type="button";
  const groupOps=el("div","observed-modes");groupOps.append(add,clearDraft);
  const auto=el("details");auto.append(el("summary",null,"観戦手牌から待ち牌を自動計算（任意）"));
  auto.append(el("p","help-text","ツモ前の手牌を 123m456p789s1122z のように入力。萬=m、筒=p、索=s、字=z。字牌は東南西北白發中の順。副露を先に登録してください。形の待ちのみ計算し、役・フリテン・残り枚数は判定しません。暗槓は未対応です。"));
  const hand=el("input");hand.type="text";hand.placeholder="例：123m456p789s1122z";hand.autocomplete="off";hand.maxLength=48;
  const calc=el("button",null,"待ち牌を計算");calc.type="button";auto.append(hand,calc);
  const footer=el("div","dialog-buttons"),save=el("button",null,"表示を確定・同期"),cancel=el("button",null,"閉じる");save.type=cancel.type="button";footer.append(save,cancel);
  d.append(title,warning,modes,selected,palette,groupOps,auto,status,footer);
  function render(){
    selected.replaceChildren();selected.append(el("h3",null,"待ち牌"));
    const w=el("div","observed-row");if(!waits.length)w.append(el("span",null,"未登録"));
    for(const id of waits){const btn=el("button","observed-tile");btn.type="button";btn.title="待ち牌を削除";btn.append(createTile(id,32));btn.onclick=()=>{waits=waits.filter(x=>x!==id);render()};w.append(btn)}
    selected.append(w,el("h3",null,"副露牌"));
    const groups=el("div","observed-row");
    melds.forEach((g,i)=>{const group=el("span","observed-group");group.append(el("span","meld-label",({chi:"チー",pon:"ポン",kan:"明槓"})[g.type]),tileRow(g.tiles,29));const remove=el("button",null,"×");remove.type="button";remove.title="副露グループを削除";remove.onclick=()=>{melds=melds.filter((_,j)=>j!==i);render()};group.append(remove);groups.append(group)});
    if(!melds.length)groups.append(el("span",null,"未登録"));selected.append(groups);
    if(mode==="meld"){selected.append(el("h3",null,"追加する組 ("+draft.length+"枚)"),tileRow(draft,32));}
    groupOps.hidden=mode!=="meld";
    waitMode.classList.toggle("active",mode==="wait");meldMode.classList.toggle("active",mode==="meld");meldMode.disabled=p.riichi===true;
    palette.replaceChildren();
    for(const t of TILES){const b=el("button","observed-tile");b.type="button";b.title=t.name;b.append(createTile(t.id,38));b.classList.toggle("active",mode==="wait"&&waits.includes(t.id));b.disabled=mode==="wait"?(!waits.includes(t.id)&&waits.length>=13):draft.length>=4||melds.flatMap(g=>g.tiles).concat(draft).filter(x=>x===t.id).length>=4;
      b.onclick=()=>{if(mode==="wait")waits=waits.includes(t.id)?waits.filter(x=>x!==t.id):[...waits,t.id];else draft.push(t.id);render()};palette.append(b);}
    add.disabled=draft.length<3||melds.length>=4;clearDraft.disabled=!draft.length;
  }
  waitMode.onclick=()=>{mode="wait";render()};
  meldMode.onclick=()=>{if(!p.riichi){mode="meld";render()}};
  clearDraft.onclick=()=>{draft=[];render()};
  add.onclick=()=>{try{const g=inferMeld(draft);melds=normalizeObserved({melds:[...melds,g]}).melds;draft=[];waits=[];status.textContent="副露を追加しました。待ち牌は必要に応じて再登録してください。";render()}catch(e){status.textContent=e.message}};
  calc.onclick=()=>{try{waits=calculateObservedWaits(parseObservedNotation(hand.value),melds);status.textContent=waits.length?"待ち牌を算出しました（表示確定が必要です）":"形としての待ち牌はありません";render()}catch(e){status.textContent=e.message}};
  cancel.onclick=()=>{hand.value="";d.close()};
  save.onclick=async()=>{try{if(draft.length)throw Error("追加中の副露を登録するかクリアしてください");const info=normalizeObserved({waits,melds});const ok=await execute(current=>{if(current.matchId!==match.matchId||current.handNumber!==match.handNumber||current.kyoku!==match.kyoku||current.honba!==match.honba||current.players[index]?.id!==p.id||signature(current.players[index])!==baseline)throw Error("局・表示牌の状態が変わりました。開き直してください");return setObservedTiles(current,index,info)});if(ok){hand.value="";d.close()}else status.textContent="保存できませんでした。運営画面で最新状態を確認してください。"}catch(e){status.textContent=e.message}};
  d.addEventListener("close",()=>{hand.value=""},{once:true});render();d.showModal();
}

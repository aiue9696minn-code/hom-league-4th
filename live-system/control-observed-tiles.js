import {TILES,createTile,getTile} from "./mahjong-tiles.js?v=147";
import {normalizeObserved,inferMeld,parseObservedNotation,calculateObservedWaits,layoutMeld,SOURCE_NAMES,MELD_LABELS,baseTile,MELD_TILE_TYPES} from "./observed-tiles.js?v=3";
import {setObservedTiles} from "./match-engine.js?v=5";
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const tileRow=(ids,width=30)=>{const row=el("span","observed-row");for(const id of ids)row.append(createTile(id,width));return row};
const meldRow=(g,width=29)=>{const row=el("span","observed-row meld-preview");row.style.setProperty("--tile-w",width+"px");for(const {id,called} of layoutMeld(g)){const wrap=el("span","meld-tile"+(called?" called":""));wrap.append(createTile(id,width));row.append(wrap)}return row};
const signature=p=>JSON.stringify(normalizeObserved({waits:p.waits,melds:p.melds,furiten:p.furiten,yakuStatus:p.yakuStatus}));
export function openObservedTiles(match,index,execute){
  const p=match.players[index];if(!p||match.status!=="playing")return;
  let d=document.getElementById("observed-tiles-dialog");
  if(!d){d=el("dialog","observed-dialog");d.id="observed-tiles-dialog";document.getElementById("control-panel").append(d);}
  let {waits,melds,furiten,yakuStatus}=normalizeObserved({waits:p.waits,melds:p.melds,furiten:p.furiten,yakuStatus:p.yakuStatus});
  if(p.riichi&&waits.length)yakuStatus="yes";
  const baseline=signature(p);let draft=[],mode="wait",draftFrom="unknown",draftCalled=null,draftKind=p.riichi?"ankan":"auto",upgradeIndex=-1;
  d.replaceChildren();
  const title=el("h2",null,p.seat+"家 "+p.name+"｜観戦用の牌表示");
  const warning=el("p","observed-warning","登録した待ち牌・フリテン・副露情報は公開LIVEデータに含まれます。観戦担当者が確認した情報だけを入力し、対局選手には配信・速報を見せない運用にしてください。計算用の手牌は保存されません。");
  const status=el("p","observed-status");status.setAttribute("role","status");
  const modes=el("div","observed-modes"),waitMode=el("button",null,"待ち牌を選ぶ"),meldMode=el("button",null,"副露牌を選ぶ");waitMode.type=meldMode.type="button";modes.append(waitMode,meldMode);
  const selected=el("div","observed-summary"),palette=el("div","observed-palette");
  const add=el("button",null,"副露グループを追加"),clearDraft=el("button",null,"副露の選択をクリア");add.type=clearDraft.type="button";
  const groupOps=el("div","observed-meld-controls");
  const fromLabel=el("label",null,"誰から鳴いたか"),fromSelect=el("select"),calledLabel=el("label",null,"鳴いた牌"),calledSelect=el("select");
  fromLabel.append(fromSelect);calledLabel.append(calledSelect);
  const kindLabel=el("label",null,"副露・槓の種類"),kindSelect=el("select");
  for(const [v,l] of [["auto","チー・ポン（自動）"],["ankan","暗槓"],["daiminkan","大明槓"],["kakan","加槓（ポンを選択）"]]){const o=el("option",null,l);o.value=v;o.disabled=p.riichi&&v!=="ankan";kindSelect.append(o)}
  kindSelect.value=draftKind;kindLabel.append(kindSelect);
  const upgradeLabel=el("label",null,"加槓にするポン"),upgradeSelect=el("select");upgradeLabel.append(upgradeSelect);
  groupOps.append(kindLabel,upgradeLabel,fromLabel,calledLabel,add,clearDraft);
  const furitenOps=el("div","observed-modes furiten-options");furitenOps.append(el("strong",null,"フリテン"));
  for(const [value,label] of [["unknown","未確認"],["no","なし"],["yes","あり"]]){
    const button=el("button",null,label);button.type="button";button.dataset.value=value;button.onclick=()=>{furiten=value;render()};furitenOps.append(button);
  }
  const yakuOps=el("div","observed-modes yaku-options");yakuOps.append(el("strong",null,"役の状態"));
  for(const [value,label] of [["unknown","未確認"],["yes","役あり"],["no","役なし"]]){
    const b=el("button",null,label);b.type="button";b.dataset.value=value;b.onclick=()=>{yakuStatus=value;render()};yakuOps.append(b);
  }
  const sourceLabel=from=>{
    const relative={left:3,opposite:2,right:1}[from],other=relative?match.players[(index+relative)%4]:null;
    return SOURCE_NAMES[from]+(other?"（"+other.seat+"家 "+other.name+"）":"");
  };
  function option(select,value,label){const n=el("option",null,label);n.value=value;select.append(n)}
  const clearDraftState=()=>{draft=[];draftFrom="unknown";draftCalled=null;upgradeIndex=-1};
  const resetWaits=()=>{waits=[];furiten="unknown";yakuStatus="unknown"};
  function draftGroup(){
    try{
      if(draftKind==="kakan"){
        const old=melds[upgradeIndex];if(old?.type!=="pon"||draft.length!==1)return null;
        return {...inferMeld([...old.tiles,...draft],"kakan"),from:old.from,calledTile:old.calledTile};
      }
      if(draftKind==="auto"&&draft.length!==3)return null;
      return inferMeld(draft,draftKind==="auto"?undefined:draftKind);
    }catch{return null}
  }
  function editSelects(g){
    upgradeLabel.hidden=draftKind!=="kakan";upgradeSelect.replaceChildren();option(upgradeSelect,"-1","ポンを選択");
    melds.forEach((m,i)=>{if(m.type==="pon")option(upgradeSelect,String(i),m.tiles.map(id=>getTile(id).name).join("・"));});
    upgradeSelect.value=String(upgradeIndex);
    const direct=draftKind==="ankan"||draftKind==="kakan";
    fromLabel.hidden=calledLabel.hidden=direct;
    fromSelect.replaceChildren();
    const sources=g?.type==="chi"?["left"]:["unknown","left","opposite","right"];
    if(g?.type==="chi")draftFrom="left";
    if(!sources.includes(draftFrom))draftFrom="unknown";
    sources.forEach(from=>option(fromSelect,from,from==="unknown"?"相手を選択":sourceLabel(from)));
    fromSelect.value=draftFrom;fromSelect.disabled=!g||g.type==="chi";
    calledSelect.replaceChildren();option(calledSelect,"","鳴いた牌を選択");
    const ids=g?[...new Set(g.tiles)]:[];
    if(ids.length===1)draftCalled=ids[0];
    if(!ids.includes(draftCalled))draftCalled=null;
    for(const id of ids)option(calledSelect,id,getTile(id).name);
    calledSelect.value=draftCalled||"";calledSelect.disabled=!g||ids.length===1;
  }
  kindSelect.onchange=()=>{draftKind=kindSelect.value;clearDraftState();render()};
  upgradeSelect.onchange=()=>{upgradeIndex=Number(upgradeSelect.value);draft=[];render()};
  fromSelect.onchange=()=>{draftFrom=fromSelect.value;render()};
  calledSelect.onchange=()=>{draftCalled=calledSelect.value||null;render()};
  const auto=el("details");auto.append(el("summary",null,"観戦手牌から待ち牌を自動計算（任意）"));
  auto.append(el("p","help-text","ツモ前の手牌を 123m456p789s1122z のように入力。萬=m、筒=p、索=s、字=z。字牌は東南西北白發中の順。副露を先に登録してください。形の待ちのみ計算し、役・フリテン・残り枚数は自動判定しません。フリテン・役の有無は上のボタンで登録してください。"));
  const hand=el("input");hand.type="text";hand.placeholder="例：123m456p789s1122z";hand.autocomplete="off";hand.maxLength=48;
  const calc=el("button",null,"待ち牌を計算");calc.type="button";auto.append(hand,calc);
  const footer=el("div","dialog-buttons"),save=el("button",null,"表示を確定・同期"),cancel=el("button",null,"閉じる");save.type=cancel.type="button";footer.append(save,cancel);
  d.append(title,warning,modes,selected,palette,groupOps,auto,status,footer);
  function render(){
    selected.replaceChildren();selected.append(el("h3",null,"待ち牌"));
    const w=el("div","observed-row");if(!waits.length)w.append(el("span",null,"未登録"));
    for(const id of waits){const btn=el("button","observed-tile");btn.type="button";btn.title="待ち牌を削除";btn.append(createTile(id,32));btn.onclick=()=>{waits=waits.filter(x=>x!==id);furiten="unknown";yakuStatus="unknown";render()};w.append(btn)}
    w.classList.toggle("furiten-waits",furiten==="yes");w.classList.toggle("no-yaku-waits",yakuStatus==="no");selected.append(w,furitenOps,yakuOps,el("small",null,"待ち牌変更時は未確認に戻ります。役なしは和了不可（状況役が成立したときは役ありへ更新）。"),el("h3",null,"副露牌"));
    for(const button of furitenOps.querySelectorAll("button")){button.disabled=!waits.length;button.classList.toggle("active",button.dataset.value===furiten);button.setAttribute("aria-pressed",String(button.dataset.value===furiten));}
    for(const b of yakuOps.querySelectorAll("button")){b.disabled=!waits.length||(p.riichi&&b.dataset.value==="no");b.classList.toggle("active",b.dataset.value===yakuStatus);b.setAttribute("aria-pressed",String(b.dataset.value===yakuStatus));}
    const groups=el("div","observed-row");
    melds.forEach((g,i)=>{const group=el("span","observed-group");group.append(el("span","meld-label",MELD_LABELS[g.type]||g.type),meldRow(g),el("small",null,g.type==="ankan"?"門前":sourceLabel(g.from||"unknown")));const remove=el("button",null,"×");remove.type="button";remove.title="副露グループを削除";remove.onclick=()=>{melds=melds.filter((_,j)=>j!==i);clearDraftState();resetWaits();render()};group.append(remove);groups.append(group)});
    if(!melds.length)groups.append(el("span",null,"未登録"));selected.append(groups);
    const g=draftGroup();editSelects(g);
    if(mode==="meld"){selected.append(el("h3",null,"追加する組 ("+draft.length+"枚)"),g&&draftFrom!=="unknown"&&draftCalled?meldRow({...g,from:draftFrom,calledTile:draftCalled},32):tileRow(draft,32));}
    groupOps.hidden=mode!=="meld";
    waitMode.classList.toggle("active",mode==="wait");meldMode.classList.toggle("active",mode==="meld");meldMode.disabled=false;
    palette.replaceChildren();
    for(const id of (mode==="wait"?TILES.map(t=>t.id):MELD_TILE_TYPES)){const t=getTile(id);const b=el("button","observed-tile");b.type="button";b.title=t.name;b.append(createTile(t.id,38));b.classList.toggle("active",mode==="wait"&&waits.includes(t.id));
      const cap=draftKind==="kakan"?1:draftKind==="auto"?3:4;
      b.disabled=mode==="wait"?(!waits.includes(t.id)&&waits.length>=13):draft.length>=cap||melds.flatMap(g=>g.tiles).concat(draft).filter(x=>baseTile(x)===baseTile(t.id)).length>=4||(draftKind==="kakan"&&(melds[upgradeIndex]?.type!=="pon"||baseTile(t.id)!==baseTile(melds[upgradeIndex].tiles[0])));
      b.onclick=()=>{if(mode==="wait"){waits=waits.includes(t.id)?waits.filter(x=>x!==t.id):[...waits,t.id];furiten="unknown";yakuStatus=p.riichi&&waits.length?"yes":"unknown";}else draft.push(t.id);render()};palette.append(b);}
    add.disabled=!g||(draftKind!=="ankan"&&draftKind!=="kakan"&&(draftFrom==="unknown"||!draftCalled))||(draftKind!=="kakan"&&melds.length>=4);clearDraft.disabled=!draft.length;
  }
  waitMode.onclick=()=>{mode="wait";render()};
  meldMode.onclick=()=>{mode="meld";render()};
  clearDraft.onclick=()=>{clearDraftState();render()};
  add.onclick=()=>{try{const g=draftGroup();if(!g)throw Error("牌の組み合わせを確認してください");
    if(draftKind==="kakan"){const next=[...melds];next[upgradeIndex]=g;melds=normalizeObserved({melds:next}).melds;}
    else{if(g.type!=="ankan"&&(draftFrom==="unknown"||!draftCalled))throw Error("鳴いた相手と牌を選択してください");melds=normalizeObserved({melds:[...melds,{...g,from:draftFrom,calledTile:draftCalled}]}).melds;}clearDraftState();resetWaits();status.textContent="副露を追加しました。待ち牌は必要に応じて再登録してください。";render()}catch(e){status.textContent=e.message}};
  calc.onclick=()=>{try{waits=calculateObservedWaits(parseObservedNotation(hand.value),melds);furiten="unknown";yakuStatus=p.riichi&&waits.length?"yes":"unknown";status.textContent=waits.length?"待ち牌を算出しました（表示確定が必要です）":"形としての待ち牌はありません";render()}catch(e){status.textContent=e.message}};
  cancel.onclick=()=>{hand.value="";d.close()};
  save.onclick=async()=>{try{if(draft.length)throw Error("追加中の副露を登録するかクリアしてください");const info=normalizeObserved({waits,melds,furiten,yakuStatus});const ok=await execute(current=>{if(current.matchId!==match.matchId||current.handNumber!==match.handNumber||current.kyoku!==match.kyoku||current.honba!==match.honba||current.players[index]?.id!==p.id||signature(current.players[index])!==baseline||!!current.players[index].riichi!==!!p.riichi||!!current.players[index].open!==!!p.open)throw Error("局・表示牌の状態が変わりました。開き直してください");return setObservedTiles(current,index,info)},{kind:"player",index});if(ok){hand.value="";d.close()}else status.textContent="保存できませんでした。運営画面で最新状態を確認してください。"}catch(e){status.textContent=e.message}};
  d.addEventListener("close",()=>{hand.value=""},{once:true});render();d.showModal();
}


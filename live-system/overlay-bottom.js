import {createConditionsPanel,showDeclaration,clearDeclaration} from "./conditions-panel.js?v=141";
import {allLastConditions,readConditionBaseline} from "./match-conditions.js?v=141";
import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {formatObsRound,renderObsRound} from "./obs-round-format.js?v=2";
import {createTile} from "./mahjong-tiles.js?v=5";
import {HAND_TIMING,handFrame,createHandGate,dealerChanged} from "./obs-hand-presentation.js?v=2";
import {normalizeObserved,layoutMeld,SOURCE_NAMES,MELD_LABELS} from "./observed-tiles.js?v=3";
// HOM.LEAGUE
// OBS Bottom Engine v1.1

import {
  subscribeLive,
  subscribeConnection,subscribeServerClock
} from "./firebase-sync.js?v=17";
import {REHEARSAL,markRehearsal} from "./data-scope.js?v=1";

import {
  getDisplayYakuNames
} from "./yaku-display.js?v=2";

const $ = id => document.getElementById(id);

const table =
  new URLSearchParams(location.search)
    .get("table") === "B" ? "B" : "A";

const WINDS = ["東", "南", "西", "北"];

const SHOW_MS = 7000;
const FADE_MS = 280;
const SCORE_MS=850;
const SCORE_STEP_MS=33;
const SHOW_TILES=new URLSearchParams(location.search).get("tiles")!=="0";
$("players").classList.toggle("reserve-tiles",SHOW_TILES);
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;

let clockOffset=0;
const now=()=>Date.now()+clockOffset;
subscribeServerClock(value=>{clockOffset=value});

let target = "score";
let swapTimer, returnTimer;

let online = null;
let currentData = null;
let finishedData = null;
let errorMessage = "";

// ====================
// 点数の表示形式
// ====================

function fmt(value) {

  return value != null &&
    Number.isFinite(Number(value))

    ? Number(value).toLocaleString("ja-JP")
    : "―";

}

// ====================
// チームカラー・文字色
// ====================

function teamStyle(node, value, logo) {
  node.style.setProperty("--team-logo","none");
  if(logo){try{const u=new URL(logo,location.href);if(["https:","http:"].includes(u.protocol))node.style.setProperty("--team-logo",`url(${JSON.stringify(u.href)})`);}catch{}}

  const color =
    /^#[0-9a-f]{6}$/i.test(value || "")
      ? value
      : "#354761";

  const rgb = [1, 3, 5].map(i =>
    parseInt(color.slice(i, i + 2), 16) / 255
  );

  const [r, g, b] = rgb.map(v =>
    v <= .04045
      ? v / 12.92
      : ((v + .055) / 1.055) ** 2.4
  );

  const dark =
    r * .2126 +
    g * .7152 +
    b * .0722 > .179;

  node.style.setProperty(
    "--team-color",
    color
  );

  node.style.setProperty(
    "--team-text",
    dark ? "#000" : "#fff"
  );

  node.style.setProperty(
    "--team-shade",
    dark ? "#fff" : "#000"
  );

}

// ====================
// 選手カード作成
// ====================

const cards = WINDS.map(() => {

  const card = document.createElement("article");

  card.className = "player-card";

  card.innerHTML = `
    <div class="color-band">

      <div class="team-name"></div>

      <div class="player-heading">
        <span class="seat"></span>
        <span class="player-name"></span>
      </div>

      <div class="flags">
        <span class="flag dealer-flag" hidden>親</span>
        <span class="flag riichi-flag" hidden>立直</span>
        <span class="flag open-flag" hidden>副露</span>
      </div>

    </div>

    <div class="player-score"></div>
    <div class="score-delta" hidden></div>
    <div class="tile-strip" hidden></div>
  `;

  card.addEventListener(
    "animationend",
    e => {if(e.animationName==="flag-enter")card.classList.remove("riichi-enter","open-enter");if(e.animationName==="dealer-arrive")card.classList.remove("dealer-enter")}
  );

  $("players").append(card);

  return card;

});

// ====================
// 持ち点・最終ポイント表示
// ====================

function renderScoreValue(score, player, result) {

  const validFinal =
    result?.rank != null &&
    Number.isInteger(Number(result.rank)) &&
    result.leaguePoint != null &&
    Number.isFinite(Number(result.leaguePoint));

  score.classList.toggle(
    "score-final",
    validFinal
  );

  // 通常時の持ち点表示

  if (!validFinal) {

    const text=fmt(player.score);
    if(score.textContent!==text||score.children.length)score.textContent=text;

    score.classList.toggle(
      "negative",
      Number(player.score) < 0
    );

    return;

  }

  // 最終成績

  const point = Number(result.leaguePoint);

  const rank = document.createElement("span");

  rank.className = "finish-rank";

  rank.textContent =
    `${result.rank}位${result.tied ? "タイ" : ""}`;

  rank.classList.toggle(
    "is-tied",
    result.tied === true
  );

  const value = document.createElement("span");

  value.className = "finish-point";

  value.textContent =
    (point > 0 ? "+" : "") +
    point.toFixed(1);

  const unit = document.createElement("span");

  unit.className = "finish-unit";
  unit.textContent = "pt";

  score.replaceChildren(
    rank,
    value,
    unit
  );

  score.classList.toggle(
    "negative",
    point < 0
  );

}

// ====================
// Score count: keep the previous visible score during win graphics and count
// toward the authoritative value when the score view returns.
// ====================
const scoreStates=new Map();
function scoreVisible(){return target==="score"&&$("score-view").classList.contains("active")}
function stopCount(st){if(st.frame)clearTimeout(st.frame);st.frame=0;st.running=false;clearTimeout(st.hideTimer);}
function flushScore(score){
  const st=scoreStates.get(score);if(!st||!scoreVisible())return;
  const delta=score.parentElement.querySelector(".score-delta");
  if(st.running&&st.goal===st.value)return;
  if(st.shown===st.value&&st.renderedFinal===!!st.result&&st.finalSignature===JSON.stringify(st.result))return;
  if(st.shown===st.value||!Number.isFinite(st.shown)||!Number.isFinite(st.value)||reduced){
    stopCount(st);delta.hidden=true;
    st.shown=st.value;renderScoreValue(score,{score:st.value},st.result);st.renderedFinal=!!st.result;st.finalSignature=JSON.stringify(st.result);return;
  }
  stopCount(st);
  const start=st.shown,goal=st.value,diff=goal-start;
  st.goal=goal;st.running=true;st.renderedFinal=false;
  delta.textContent=(diff>0?"+":"")+fmt(diff);delta.className="score-delta "+(diff>0?"gain":"loss");delta.hidden=false;
  const started=performance.now();let last=-Infinity;
  function tick(now){
    if(!scoreVisible()){st.frame=0;st.running=false;return;}
    const p=Math.min(1,(now-started)/SCORE_MS);
    if(now-last>=25||p===1){last=now;st.shown=Math.round(start+diff*(1-Math.pow(1-p,3)));renderScoreValue(score,{score:st.shown},null);}
    if(p<1){st.frame=setTimeout(()=>tick(performance.now()),SCORE_STEP_MS);return;}
    st.frame=0;st.running=false;st.shown=goal;renderScoreValue(score,{score:goal},st.result);
    st.renderedFinal=!!st.result;st.finalSignature=JSON.stringify(st.result);
    st.hideTimer=setTimeout(()=>{delta.hidden=true},850);
  }
  st.frame=setTimeout(()=>tick(performance.now()),SCORE_STEP_MS);
}
function renderScore(score,player,result,matchId,instant=false){
  const id=String(matchId)+"|"+String(player.id??"");
  const value=player.score==null?null:Number(player.score);
  let st=scoreStates.get(score);
  if(instant||!st||st.id!==id){
    if(st)stopCount(st);
    score.parentElement.querySelector(".score-delta").hidden=true;
    st={id,shown:value,value,result,frame:0,running:false,renderedFinal:!!result,finalSignature:JSON.stringify(result)};
    scoreStates.set(score,st);renderScoreValue(score,{score:value},result);return;
  }
  st.value=value;st.result=result;
  if(scoreVisible())flushScore(score);
}
function flushScores(){for(const score of scoreStates.keys())flushScore(score)}
function renderObserved(card,p,playing){
  const strip=card.querySelector(".tile-strip");
  let info={waits:[],melds:[],furiten:"unknown",yakuStatus:"unknown"};
  if(SHOW_TILES&&playing)try{info=normalizeObserved({waits:p.waits,melds:p.melds,furiten:p.furiten,yakuStatus:p.yakuStatus})}catch{}
  const signature=JSON.stringify(info);
  if(strip.dataset.signature===signature)return info.melds.length;
  strip.dataset.signature=signature;strip.replaceChildren();
  function line(label,cls){
    const row=document.createElement("div");row.className="observed-line "+cls;
    const name=document.createElement("span");name.textContent=label;name.className="observed-label";row.append(name);strip.append(row);return row;
  }
  if(info.waits.length){
    const row=line(info.furiten==="yes"?"フリテン":info.yakuStatus==="no"?"役なし":"待ち","wait-line"+(info.furiten==="yes"?" furiten":"")+(info.yakuStatus==="no"?" no-yaku":""));
    const tiles=document.createElement("span");tiles.className="observed-tiles wait-tiles";
    for(const id of info.waits)tiles.append(createTile(id,44));
    row.append(tiles);
  }
  if(info.melds.length){
    const row=line("副露","meld-line"),pack=document.createElement("span");pack.className="meld-pack";
    const layouts=info.melds.map(layoutMeld);
    const units=layouts.flat().reduce((sum,t)=>sum+(t.called?1.333:1),0);
    pack.style.setProperty("--meld-units",String(units));
    pack.style.setProperty("--meld-spaces",String(Math.max(0,layouts.flat().length-info.melds.length)+4*(info.melds.length-1))+"px");
    info.melds.forEach((g,i)=>{
      const tiles=document.createElement("span");tiles.className="observed-meld";tiles.title=(MELD_LABELS[g.type]||g.type)+" "+(SOURCE_NAMES[g.from]||"不明");
      for(const {id,called,concealed} of layouts[i]){
        const wrap=document.createElement("span");wrap.className="meld-tile"+(called?" called":"")+(concealed?" concealed":"");
        const img=createTile(id,26);
        if(called){img.title=img.alt+"（"+SOURCE_NAMES[g.from]+"から）";img.alt=img.title;}
        if(concealed)wrap.title="暗槓 "+img.alt;wrap.append(img);tiles.append(wrap);
      }
      pack.append(tiles);
    });
    row.append(pack);
  }
  strip.hidden=!strip.childElementCount;return info.melds.length;
}

// ====================
// 選手カード更新
// ====================

function renderPlayers(
  data,
  sameMatch,
  showFinal = false,
  instant = false
) {

  const finished =
    data?.status === "finished";

  const results = new Map(

    Object.values(data?.results || {})
      .filter(result => result?.id != null)
      .map(result => [
        String(result.id),
        result
      ])

  );

  cards.forEach((card, i) => {

    const p = data?.players?.[i] || {};
    card.dataset.playerId=String(p.id??"");

    const playing =
      !!data &&
      data.status !== "finished";

    const riichi =
      playing && p.riichi === true;

    const wasRiichi =
      card.classList.contains("riichi");
    const wasOpen=card.classList.contains("open");
    const oldMelds=Number(card.dataset.melds||0),oldKinds=card.dataset.meldKinds||"";
    renderObserved(card,p,playing);const melds=playing?Object.values(p.melds||{}).length:0;card.dataset.melds=String(melds);const kinds=Object.values(p.melds||{}).filter(g=>g.type!=="ankan").map(g=>g.type).join(",");card.dataset.meldKinds=kinds;
    const open=playing&&p.open===true;
    card.classList.toggle("open",open);
    if(!sameMatch||!open){card.classList.remove("open-enter");if(!sameMatch)clearDeclaration(card);}
    if(sameMatch&&open&&(!wasOpen||kinds.split(",").filter(Boolean).length>oldKinds.split(",").filter(Boolean).length||kinds!==oldKinds&&kinds.includes("kakan"))){showDeclaration(card,"open");card.classList.remove("open-enter");void card.offsetWidth;card.classList.add("open-enter");}

    const dealer =
      playing && p.seat === "東";

    teamStyle(card, p.teamColor, p.teamLogo);

    card.classList.toggle(
      "dealer",
      dealer
    );

    card.classList.toggle(
      "riichi",
      riichi
    );

    if (!riichi || !sameMatch) {

      card.classList.remove(
        "riichi-enter"
      );

    }

    if (
      sameMatch &&
      riichi &&
      !wasRiichi
    ) {

      card.classList.add(
        "riichi-enter"
      );
      showDeclaration(card,"riichi");

    }

    card.querySelector(".seat").textContent =
      p.seat || WINDS[i];

    card.querySelector(".player-name").textContent =
      p.name || `選手${i + 1}`;

    card.querySelector(".team-name").textContent =
      p.teamName || p.teamId || " ";

    const score =
      card.querySelector(".player-score");

    const result =
      showFinal && finished
        ? results.get(String(p.id))
        : null;

    renderScore(
      score,
      p,
      result,
      data?.matchId||"",instant
    );

    card.querySelector(".dealer-flag").hidden =
      !dealer;

    card.querySelector(".riichi-flag").hidden =
      !riichi;

    card.querySelector(".open-flag").hidden =
      !(playing && p.open === true);

  });
  const board=$("players");
  board.classList.toggle("has-observed",cards.some(c=>!c.querySelector(".tile-strip").hidden));
  board.classList.toggle("has-waits",cards.some(c=>c.querySelector(".tile-strip").querySelector(".wait-line")));
  board.classList.toggle("has-melds",cards.some(c=>c.querySelector(".tile-strip").querySelector(".meld-line")));

}

// ====================
// 和了情報の表示
// ====================

function renderWin(hand, data) {

  const r = hand.result;
  const p = r.points || {};

  const winner =
    hand.players?.[r.winner] || {};

  const liveWinner =
    Object.values(data.players || {}).find(
      x => x.id === winner.id
    )
    || data.players?.[r.winner]
    || {};

  teamStyle(
    $("winner-card"),
    liveWinner.teamColor,liveWinner.teamLogo
  );

  $("win-team").textContent =
    liveWinner.teamName ||
    winner.teamId ||
    "";

  $("win-name").textContent =
    winner.name ||
    liveWinner.name ||
    "選手";

  renderObsRound($("win-round"),formatObsRound(hand.round || ""));

  // 本場・供託を除いた和了点

  const ron = r.method === "ron";

  const base = ron

    ? p.ron

    : p.each != null

      ? p.each * 3

      : p.parent + p.child * 2;

  $("win-points").textContent =
    fmt(base) + "点";

  const loser =
    hand.players?.[r.loser];

  $("win-payment").textContent = ron

    ? "ロン" +
      (loser?.name
        ? " ／ 放銃：" + loser.name
        : "")

    : "ツモ　" +
      (p.each != null

        ? fmt(p.each) + "オール"

        : fmt(p.child) +
          " / " +
          fmt(p.parent));

  $("win-total").textContent =
    "本場・供託込み：" +
    fmt(p.total) +
    "点";

  // 翻・符・満貫以上の表示

  $("win-value").textContent =
    r.yakuman > 0

      ? (
          r.yakuman === 1
            ? "役満"
            : r.yakuman + "倍役満"
        )

      : [
          r.limit,
          r.han != null
            ? r.han + "翻"
            : "",
          r.fu
            ? r.fu + "符"
            : ""
        ]
        .filter(Boolean)
        .join("　");

  // 和了役を共通ルールで並び替え

  const names = getDisplayYakuNames(r);

  const yaku = $("win-yaku");

  yaku.replaceChildren();

  yaku.classList.toggle(
    "many",
    names.length > 10
  );
  yaku.classList.toggle("dense",names.length>18);

  names.forEach(name => {

    const tag =
      document.createElement("span");

    tag.className = "yaku-tag";
    tag.textContent = name;

    yaku.append(tag);

  });
  if(yaku.children.length&&yaku.clientHeight){
    const tags=[...yaku.children];
    for(let f=parseFloat(getComputedStyle(tags[0]).fontSize);yaku.scrollHeight>yaku.clientHeight+1&&f>12;){
      f-=2;for(const tag of tags)tag.style.fontSize=f+"px";
    }
  }

}

// ====================
// トランジション
// ====================

function switchView(
  next,
  prepare,
  force = false
) {

  if (

    !force &&
    next === "score" &&
    target === "score"

  ) return;

  target = next;
  $("score-view").classList.remove("instant-out");$("win-view").classList.remove("instant-out");

  clearTimeout(swapTimer);
  clearTimeout(returnTimer);

  // フェードアウト

  $("score-view").classList.remove(
    "active"
  );

  $("win-view").classList.remove(
    "active"
  );

  // フェードイン

  swapTimer = setTimeout(() => {

    if (prepare) prepare();

    $(next + "-view").classList.add(
      "active"
    );
    if(next==="score")flushScores();

    if (next === "win") {

      returnTimer = setTimeout(

        () => switchView("score"),

        SHOW_MS

      );

    }

  }, FADE_MS);

}

// ====================
// 接続状態
// ====================

function updateStatus() {

  const message =
    errorMessage ||
    (

      online === false

        ? "再接続中..."

        : !currentData

          ? "データ待機中..."

          : ""

    );

  $("status").textContent = message;

  $("status").hidden = !message;

}

// ====================
// Firebaseからのデータ受信
// ====================

// Both sources use the same server-clock timeline. Normal score updates
// (riichi/corrections) retain the existing shorter score-count animation.
const showConditions=createConditionsPanel($("players"),()=>cards.map(card=>({card,id:card.dataset.playerId})));
const teamConditions=new URLSearchParams(location.search).get("teamConditions")==="1";
let conditionsKey=null,conditionsBaseline=null,conditionsData=null,conditionsCalc=null;
function renderConditions(data){
 if(!data||data.status!=="playing"||Number(data.kyoku)!==7){conditionsKey=null;conditionsData=null;conditionsCalc=null;showConditions(null);return;}
 const key=JSON.stringify([data.matchId,data.startedAt,data.kyoku,data.honba]);conditionsData=data;
 function calc(){
  const d=conditionsData;if(!d)return;
  const players=Object.values(d.players||{}),sig=JSON.stringify([key,players.map(p=>[p.id,p.name,p.seat,p.score]),d.kyotaku,conditionsBaseline]);
  if(conditionsCalc?.sig!==sig)conditionsCalc={sig,rows:allLastConditions({players,honba:d.honba,kyotaku:d.kyotaku,teamTotals:conditionsBaseline})};
  showConditions(key,conditionsCalc.rows,teamConditions);
 }
 if(conditionsKey!==key){conditionsKey=key;conditionsBaseline=null;conditionsCalc=null;
  if(teamConditions)readConditionBaseline(data,REHEARSAL).then(v=>{if(conditionsKey===key&&conditionsData){conditionsBaseline=v;calc();}});
 }
 calc();
}
let presentationFrame=0,resetAfterCancel=false;
function clearPresentation(){
 if(presentationFrame)clearTimeout(presentationFrame);
 presentationFrame=0;
 for(const card of cards){clearDeclaration(card);card.classList.remove("hand-transfer","transfer-gain","transfer-loss","dealer-enter");card.querySelector(".score-delta").hidden=true;}
}
function showViewNow(next){
 clearTimeout(swapTimer);clearTimeout(returnTimer);target=next;
 for(const name of ["score","win"]){const view=$(name+"-view");view.classList.toggle("instant-out",name!==next);view.classList.toggle("active",name===next);}
}
function presentationStart(event,data){
 renderConditions(null);
 clearPresentation();showViewNow("score");
 const source=Object.values(data.players||{});
 const frozen={...data,status:"playing",players:Object.values(event.hand.players||{}).map(p=>({
   ...source.find(x=>String(x.id)===String(p.id)),...p,waits:[],melds:[],open:false,riichi:false
 }))};
 renderPlayers(frozen,false,false,true);
 const byId=new Map(event.rows.map(r=>[r.id,r]));
 let phase="",lastPaint=-Infinity;
 const rows=cards.map((card,i)=>({card,score:card.querySelector(".player-score"),badge:card.querySelector(".score-delta"),row:byId.get(String(frozen.players[i].id))}));
 for(const item of rows)item.card.classList.add("hand-transfer");
 function paint(timestamp){
   const frame=handFrame(event,now());
   if(frame.done){presentationFrame=0;return;}
   if(frame.yaku){
     if(phase!=="yaku"){phase="yaku";renderWin(event.hand,data);showViewNow("win");}
     presentationFrame=0;return;
   }
   const next=frame.losses?"losses":frame.gains?"gains":"wait";
   if(phase!==next){
     phase=next;
     for(const {card,badge,row} of rows){
       const show=(row.delta>0&&frame.gains)||(row.delta<0&&frame.losses)||(event.kind==="draw"&&row.delta===0&&frame.gains);
       badge.hidden=!show;
       if(show){
         const label=event.kind==="draw"?(row.delta>0?"受取":row.delta<0?"支払い":"流局"):(row.delta>0?"和了":"支払い");
         badge.className="score-delta "+(row.delta<0?"loss":row.delta===0?"neutral":"gain");
         badge.textContent=label+"  "+(row.delta>0?"+":"")+fmt(row.delta);
         card.classList.toggle("transfer-gain",row.delta>0);
         card.classList.toggle("transfer-loss",row.delta<0);
       }
     }
   }
   if(timestamp-lastPaint>=25||frame.progress===1){
     lastPaint=timestamp;
     for(const {score,row} of rows){
       const value=frame.progress===1?row.to:Math.round(row.from+row.delta*(reduced?(frame.progress>0?1:0):frame.progress));
       const st=scoreStates.get(score);
       if(st&&st.shown!==value){st.shown=value;renderScoreValue(score,{score:value},null);}
     }
   }
   if(frame.progress===1&&event.kind==="draw"){presentationFrame=0;return;}
   const boundaries=[HAND_TIMING.gains,HAND_TIMING.losses,HAND_TIMING.count,HAND_TIMING.countEnd,HAND_TIMING.yaku];
   const nextBoundary=boundaries.find(t=>t>frame.ms);
   const delay=frame.ms>=HAND_TIMING.count&&frame.ms<HAND_TIMING.countEnd?Math.min(SCORE_STEP_MS,HAND_TIMING.countEnd-frame.ms):Math.max(1,(nextBoundary??frame.ms+1000)-frame.ms);
   presentationFrame=setTimeout(()=>paint(performance.now()),Math.max(1,delay));
 }
 paint(performance.now());
}
function presentationFinish(data,event){
 clearPresentation();showViewNow("score");
 // New round/seat and the final placement are revealed only at this point.
 renderPlayers(data,true,false,true);
 if(dealerChanged(event.hand,data)){
   const dealer=cards.find(c=>c.classList.contains("dealer"));
   if(dealer){void dealer.offsetWidth;dealer.classList.add("dealer-enter");}
 }
 renderConditions(data);
 resetAfterCancel=false;
}
const gate=createHandGate({now,onStart:presentationStart,onFinish:presentationFinish,
 onCancel:()=>{clearPresentation();resetAfterCancel=true;},
 onIdle:(data,{same,newHand,rewound})=>{
   if(!same||newHand||rewound||resetAfterCancel){
     clearPresentation();showViewNow("score");renderPlayers(data,false,false,true);
   }else renderPlayers(data,same);
   renderConditions(data);
   resetAfterCancel=false;
 }});
function receive(data){
 if(data?.status==="finished")finishedData=data;else if(data?.matchId)finishedData=null;
 currentData=data||finishedData;errorMessage="";gate.receive(currentData);updateStatus();
}

// ====================
// 初期化
// ====================

renderPlayers(null, false);

subscribeConnection(value => {

  online = value;

  updateStatus();

});

subscribeLive(

  table,

  receive,

  error => {

    errorMessage =
      "取得エラー：" +
      error.message;

    updateStatus();

  }

);

if(REHEARSAL){markRehearsal({badge:false});document.getElementById("rehearsal-tag").hidden=false;}

watchObsCue({target:"bottom",table,context:()=>{
 if(!currentData||!online)return null;
 const parts=/^S(\d+)-(REGULAR|SEMIFINAL|FINAL)-\d+$/.exec(currentData.matchId||"");
 const season=Number(currentData.season||parts?.[1]),stage=currentData.stage||parts?.[2]?.toLowerCase();
 return {season,stage,matchId:currentData.matchId};
},onCue:command=>{
 const data=currentData;if(!data||gate.isActive())return;
 if(command.action==="score"){switchView("score",()=>renderPlayers(currentData,false),true);return;}
 const hand=data.lastHand;if(hand?.result?.type!=="win")return;
 switchView("win",()=>{if(currentData?.matchId===data.matchId){renderWin(hand,data);renderPlayers(currentData,false);}},true);
},onError:e=>console.warn("OBS cue:",e.message)});



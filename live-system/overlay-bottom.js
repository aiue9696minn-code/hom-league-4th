import {watchObsCue} from "./obs-cue-sync.js?v=1";
import {formatObsRound,renderObsRound} from "./obs-round-format.js?v=2";
import {createTile} from "./mahjong-tiles.js";
import {normalizeObserved} from "./observed-tiles.js?v=1";
// HOM.LEAGUE
// OBS Bottom Engine v1.1

import {
  subscribeLive,
  subscribeConnection
} from "./firebase-sync.js?v=14";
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
const SHOW_TILES=new URLSearchParams(location.search).get("tiles")!=="0";
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;

let initialized = false;
let previousMatch = "";
let previousHand = "";
let previousNumber = 0;
let previousFinished = false;

let target = "score";
let swapTimer, returnTimer;

let online = null;
let currentData = null;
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
    e => {if(e.animationName==="flag-enter")card.classList.remove("riichi-enter","open-enter")}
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

    score.textContent = fmt(player.score);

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
function stopCount(st){if(st.frame)cancelAnimationFrame(st.frame);st.frame=0;st.running=false;clearTimeout(st.hideTimer);}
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
    if(now-last>=30||p===1){last=now;st.shown=Math.round(start+diff*(1-Math.pow(1-p,3)));renderScoreValue(score,{score:st.shown},null);}
    if(p<1){st.frame=requestAnimationFrame(tick);return;}
    st.frame=0;st.running=false;st.shown=goal;renderScoreValue(score,{score:goal},st.result);
    st.renderedFinal=!!st.result;st.finalSignature=JSON.stringify(st.result);
    st.hideTimer=setTimeout(()=>{delta.hidden=true},850);
  }
  st.frame=requestAnimationFrame(tick);
}
function renderScore(score,player,result,matchId){
  const id=String(matchId)+"|"+String(player.id??"");
  const value=player.score==null?null:Number(player.score);
  let st=scoreStates.get(score);
  if(!st||st.id!==id){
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
  let info={waits:[],melds:[]};if(SHOW_TILES&&playing)try{info=normalizeObserved({waits:p.waits,melds:p.melds})}catch{}
  const signature=JSON.stringify(info);
  if(strip.dataset.signature===signature)return info.melds.length;
  strip.dataset.signature=signature;strip.replaceChildren();
  for(const [label,groups] of [["待ち",info.waits.length?[{tiles:info.waits}]:[]],["副露",info.melds]]){
    if(!groups.length)continue;
    const row=document.createElement("div");row.className="observed-line";
    const name=document.createElement("span");name.textContent=label;name.className="observed-label";row.append(name);
    for(const g of groups){const tiles=document.createElement("span");tiles.className="observed-tiles";for(const id of g.tiles)tiles.append(createTile(id,26));row.append(tiles)}
    strip.append(row);
  }
  strip.hidden=!strip.childElementCount;return info.melds.length;
}

// ====================
// 選手カード更新
// ====================

function renderPlayers(
  data,
  sameMatch,
  showFinal = true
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

    const playing =
      !!data &&
      data.status !== "finished";

    const riichi =
      playing && p.riichi === true;

    const wasRiichi =
      card.classList.contains("riichi");
    const wasOpen=card.classList.contains("open");
    const oldMelds=Number(card.dataset.melds||0);
    renderObserved(card,p,playing);const melds=playing?Object.values(p.melds||{}).length:0;card.dataset.melds=String(melds);
    const open=playing&&p.open===true;
    card.classList.toggle("open",open);
    if(!sameMatch||!open)card.classList.remove("open-enter");
    if(sameMatch&&open&&(!wasOpen||melds>oldMelds)){card.classList.remove("open-enter");void card.offsetWidth;card.classList.add("open-enter");}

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
      data?.matchId||""
    );

    card.querySelector(".dealer-flag").hidden =
      !dealer;

    card.querySelector(".riichi-flag").hidden =
      !riichi;

    card.querySelector(".open-flag").hidden =
      !(playing && p.open === true);

  });
  $("players").classList.toggle("has-observed",cards.some(c=>!c.querySelector(".tile-strip").hidden));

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

  names.forEach(name => {

    const tag =
      document.createElement("span");

    tag.className = "yaku-tag";
    tag.textContent = name;

    yaku.append(tag);

  });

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

function receive(data) {

  currentData = data;
  errorMessage = "";

  const match =
    String(data?.matchId || "");

  const hand = data?.lastHand;

  const number =
    Number(hand?.handNumber || 0);

  const key = hand?.result

    ? JSON.stringify([
        number,
        hand.recordedAt,
        hand.result
      ])

    : "";

  const sameMatch =
    initialized &&
    !!data &&
    match === previousMatch;

  const finished =
    data?.status === "finished";

  const newFinal =
    sameMatch &&
    finished &&
    !previousFinished;

  const newWin =
    sameMatch &&
    key !== previousHand &&
    number >= previousNumber &&
    hand?.result?.type === "win";

  if (newFinal && newWin) {

    // 最終局の和了を先に表示し、次の素点表示で加算する。
    switchView("win", () => {

      renderWin(hand, data);

      // 和了表示中に最終成績を準備

      renderPlayers(
        currentData,
        false
      );

    });
    renderPlayers(data,sameMatch,false);

  } else if (newFinal) {

    // 流局で終局した場合など

    switchView(

      "score",

      () => renderPlayers(
        currentData,
        false
      ),

      true

    );

  } else {
    if(newWin)switchView("win",()=>renderWin(hand,data));
    renderPlayers(data,sameMatch);
    if(!sameMatch||(!newWin&&key!==previousHand))switchView("score");
  }

  previousMatch = match;
  previousHand = key;
  previousNumber = number;
  previousFinished = finished;

  initialized = true;

  updateStatus();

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
 const data=currentData;if(!data)return;
 if(command.action==="score"){switchView("score",()=>renderPlayers(currentData,false),true);return;}
 const hand=data.lastHand;if(hand?.result?.type!=="win")return;
 switchView("win",()=>{if(currentData?.matchId===data.matchId){renderWin(hand,data);renderPlayers(currentData,false);}},true);
},onError:e=>console.warn("OBS cue:",e.message)});

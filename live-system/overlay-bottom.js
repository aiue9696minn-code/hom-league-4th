// HOM.LEAGUE 4th Season
// OBS Bottom Engine v1.0

import {
  subscribeLive,
  subscribeConnection
} from "./firebase-sync.js";

const $ = id => document.getElementById(id);

const table =
  new URLSearchParams(location.search)
    .get("table") === "B" ? "B" : "A";

const WINDS = ["東", "南", "西", "北"];

// 和了表示の時間
const SHOW_MS = 7000;

// トランジションの時間
const FADE_MS = 300;

let initialized = false;
let previousMatch = "";
let previousHand = "";
let previousNumber = 0;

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

function teamStyle(node, value) {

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

  node.style.setProperty("--team-color", color);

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
  `;

  card.addEventListener(
    "animationend",
    () => card.classList.remove("riichi-enter")
  );

  $("players").append(card);

  return card;
});

// ====================
// 通常時の点数表示
// ====================

function renderPlayers(data, sameMatch) {

  cards.forEach((card, i) => {

    const p = data?.players?.[i] || {};

    const playing =
      !!data && data.status !== "finished";

    const riichi =
      playing && p.riichi === true;

    const wasRiichi =
      card.classList.contains("riichi");

    const dealer =
      playing && p.seat === "東";

    teamStyle(card, p.teamColor);

    card.classList.toggle("dealer", dealer);
    card.classList.toggle("riichi", riichi);

    if (!riichi || !sameMatch) {
      card.classList.remove("riichi-enter");
    }

    if (sameMatch && riichi && !wasRiichi) {
      card.classList.add("riichi-enter");
    }

    card.querySelector(".seat").textContent =
      p.seat || WINDS[i];

    card.querySelector(".player-name").textContent =
      p.name || `選手${i + 1}`;

    card.querySelector(".team-name").textContent =
      p.teamName || p.teamId || " ";

    const score =
      card.querySelector(".player-score");

    score.textContent = fmt(p.score);

    score.classList.toggle(
      "negative",
      Number(p.score) < 0
    );

    card.querySelector(".dealer-flag").hidden =
      !dealer;

    card.querySelector(".riichi-flag").hidden =
      !riichi;

    card.querySelector(".open-flag").hidden =
      !(playing && p.open === true);
  });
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
    liveWinner.teamColor
  );

  $("win-team").textContent =
    liveWinner.teamName || winner.teamId || "";

  $("win-name").textContent =
    winner.name || liveWinner.name || "選手";

  $("win-round").textContent =
    hand.round || "";

  // 本場・供託を除いた基本の和了点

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

        : fmt(p.child) + " / " + fmt(p.parent));

  $("win-total").textContent =
    "本場・供託込み：" + fmt(p.total) + "点";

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
          r.han != null ? r.han + "翻" : "",
          r.fu ? r.fu + "符" : ""
        ]
        .filter(Boolean)
        .join("　");

  // 手役・ドラ

  const names =
    Object.values(r.yaku || {})
      .map(y => y?.name)
      .filter(Boolean);

  if (r.dora > 0) {
    names.push("ドラ" + r.dora);
  }

  if (r.aka > 0) {
    names.push("赤ドラ" + r.aka);
  }

  if (r.ura > 0) {
    names.push("裏ドラ" + r.ura);
  }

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

function switchView(next, prepare) {

  if (
    next === "score" &&
    target === "score"
  ) return;

  target = next;

  clearTimeout(swapTimer);
  clearTimeout(returnTimer);

  // 現在の画面をフェードアウト

  $("score-view").classList.remove("active");
  $("win-view").classList.remove("active");

  // フェードアウト後に表示を切り替える

  swapTimer = setTimeout(() => {

    if (prepare) prepare();

    $(next + "-view").classList.add("active");

    // 和了表示から通常表示へ戻る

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

  renderPlayers(data, sameMatch);

  if (!sameMatch) {

    switchView("score");

  } else if (key !== previousHand) {

    if (
      number >= previousNumber &&
      hand?.result?.type === "win"
    ) {

      switchView(
        "win",
        () => renderWin(hand, data)
      );

    } else {

      switchView("score");

    }
  }

  previousMatch = match;
  previousHand = key;
  previousNumber = number;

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
      "取得エラー：" + error.message;

    updateStatus();

  }

);

import {formatObsRound,renderObsRound} from "./obs-round-format.js?v=2";
import {createTile} from "./mahjong-tiles.js?v=147";
import {matchCardPosition} from "./match-card-format.js?v=3";
import {REHEARSAL,statsPath,activePath,archivePath,livePath,markRehearsal} from "./data-scope.js?v=1";
import {
  getDisplayYakuNames
} from "./yaku-display.js?v=2";
// HOM.LEAGUE 4th Season
// Live Display Engine v1.3

import {
  subscribeLive,
  subscribeConnection
} from "./firebase-sync.js?v=6";

const $ = id => document.getElementById(id);

const WINDS = ["東", "南", "西", "北"];

const params = new URLSearchParams(
  location.search
);

const table =
  params.get("table") === "B" ? "B" : "A";

let connected = false;
let received = false;
let currentData = null;
let connectionError = "";

// ====================
// 共通処理
// ====================

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  if (text !== undefined) {
    if(document.body.classList.contains("overlay")&&className==="hand-round")renderObsRound(node,formatObsRound(text));else node.textContent = text;
  }

  return node;
}

function setText(id, text) {
  const node = $(id);

  if (node) {
    if(document.body.classList.contains("overlay")&&["round","honba"].includes(id))renderObsRound(node,text);else node.textContent = text;
  }
}

function setHidden(id, hidden) {
  const node = $(id);

  if (node) {
    node.hidden = hidden;
  }
}

function formatScore(value) {
  const number = Number(value);

  return Number.isFinite(number)
    ? number.toLocaleString("ja-JP")
    : "―";
}

function signed(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "―";
  }

  return (number > 0 ? "+" : "") +
    formatScore(number);
}

function formatLeaguePoint(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "―";
  }

  return (number > 0 ? "+" : "") +
    number.toFixed(1);
}

// ====================
// チームカラー取得
// ====================

function resolveTeamColor(color) {
  if (
    typeof color === "string" &&
    /^#[0-9A-Fa-f]{6}$/.test(color)
  ) {
    return color;
  }

  return "#354761";
}

// ====================
// 文字色の自動判定
// ====================

function getTeamTextColor(color) {
  const hex = resolveTeamColor(color);

  const rgb = [1, 3, 5].map(index =>
    parseInt(
      hex.slice(index, index + 2),
      16
    ) / 255
  );

  const linear = rgb.map(value =>
    value <= 0.04045

      ? value / 12.92

      : Math.pow(
          (value + 0.055) / 1.055,
          2.4
        )
  );

  const luminance =
    linear[0] * 0.2126 +
    linear[1] * 0.7152 +
    linear[2] * 0.0722;

  return luminance > 0.179
    ? "#000000"
    : "#FFFFFF";
}

// ====================
// グラデーション方向の判定
// ====================

function getTeamShade(textColor) {

  // 黒文字の場合は背景を明るくする
  // 白文字の場合は背景を暗くする

  return textColor === "#000000"
    ? "#FFFFFF"
    : "#000000";
}

// ====================
// 選手情報取得
// ====================

function getPlayers(data) {
  return WINDS.map((wind, i) => {
    const player = data?.players?.[i];

    return {
      id: player?.id || "",

      name:
        player?.name || `選手${i + 1}`,

      teamId:
        player?.teamId || "",

      teamName:
        player?.teamName || "",

      teamColor:
        resolveTeamColor(
          player?.teamColor
        ),

      teamLogo:
        player?.teamLogo || "",

      seat:
        player?.seat || wind,

      score:
        player?.score ?? 25000,

      riichi:
        player?.riichi === true,

      open:
        player?.open === true
    };
  });
}

// ====================
// 接続状態
// ====================

function renderConnection() {
  const node = $("status");

  if (!node) return;

  node.classList.remove(
    "connected",
    "disconnected",
    "waiting",
    "finished"
  );

  if (connectionError) {
    node.textContent =
      "取得エラー：" + connectionError;

    node.classList.add("disconnected");

    return;
  }

  if (!connected) {
    node.textContent = "再接続待機中";

    node.classList.add("disconnected");

    return;
  }

  if (!received || !currentData) {
    node.textContent = "データ待機中";

    node.classList.add("waiting");

    return;
  }

  if (currentData.status === "finished") {
    node.textContent = "試合終了";

    node.classList.add("finished");

    return;
  }

  node.textContent = "LIVE";

  node.classList.add("connected");
}

// ====================
// 試合情報
// ====================

function renderMatchInfo(data) {
  setText("table-name", `${table}卓`);
  const season=document.querySelector(".overlay .season-label");
  const matchParts=/^S(\d+)-(REGULAR|SEMIFINAL|FINAL)-(\d+)$/.exec(data?.matchId||"");
  const n=Number(data?.season||matchParts?.[1]||params.get("season"));
  if(season)season.textContent=REHEARSAL?"REHEARSAL":Number.isInteger(n)&&n>0?`${n}${n%100>=11&&n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th")} Season`:"HOM.LEAGUE";

  setText(
    "match-id",
    document.body.classList.contains("overlay")&&matchParts?(()=>{const pos=matchCardPosition({season:Number(matchParts[1]),stage:matchParts[2].toLowerCase(),matchNumber:Number(matchParts[3])});return `${pos.sectionLabel} ${pos.gameLabel}`;})():data?.matchId || "―"
  );

  setText(
    "round",
    document.body.classList.contains("overlay") ? formatObsRound(data?.round || "試合開始前") : data?.round || "試合開始前"
  );

  setText(
    "honba",
    document.body.classList.contains("overlay") ? formatObsRound(`${data?.honba ?? 0}本場`) : `${data?.honba ?? 0}本場`
  );

  setText(
    "kyotaku",
    `供託 ${document.body.classList.contains("overlay")&&data?.status==="playing"?Math.max(0,(data.kyotaku??0)-Object.values(data.players||{}).filter(p=>p?.riichi===true).length):data?.kyotaku??0}本`
  );

  const updatedAt =
    Number(data?.updatedAt);

  setText(
    "updated-at",

    Number.isFinite(updatedAt) &&
    updatedAt > 0

      ? new Date(updatedAt)
          .toLocaleTimeString("ja-JP")

      : "―"
  );
}

// ====================
// 選手表示
// ====================

function renderPlayers(data) {
  const container = $("players");

  if (!container) return;

  // 更新前の立直状態を取得

  const previousRiichi = new Map(
    Array.from(
      container.querySelectorAll(".player-card")
    ).map(card => [
      card.dataset.playerId ||
        `index-${card.dataset.playerIndex}`,

      card.classList.contains("riichi")
    ])
  );

  const matchId =
    String(data?.matchId || "");

  const sameMatch =
    matchId !== "" &&
    container.dataset.matchId === matchId;

  container.dataset.matchId = matchId;

  container.replaceChildren();

  if(!data && document.body.classList.contains("overlay")){container.append(element("p","empty-message","対局開始をお待ちください"));return;}
  const players = getPlayers(data);

  const playing =
    !!data &&
    data.status !== "finished";

  players.forEach((player, i) => {
    const dealer =
      playing && player.seat === "東";

    const card = element(
      "div",
      "player-card player-row"
    );

    card.dataset.playerIndex =
      String(i);

    card.dataset.playerId =
      player.id;

    card.dataset.teamId =
      player.teamId;

    // ====================
    // チームカラー
    // ====================

    const textColor =
      getTeamTextColor(
        player.teamColor
      );

    const shade =
      getTeamShade(textColor);

    card.style.setProperty(
      "--team-color",
      player.teamColor
    );

    card.style.setProperty(
      "--team-text-color",
      textColor
    );

    card.style.setProperty(
      "--team-shade",
      shade
    );

    // ====================
    // 親・立直・副露
    // ====================

    card.classList.toggle(
      "dealer",
      dealer
    );

    card.classList.toggle(
      "riichi",
      playing && player.riichi
    );

    card.classList.toggle(
      "open",
      playing && player.open
    );

    // ====================
    // 立直スライド判定
    // ====================

    const playerKey =
      player.id || `index-${i}`;

    const newlyRiichi =
      sameMatch &&
      playing &&
      player.riichi &&
      previousRiichi.get(playerKey) === false;

    card.classList.toggle(
      "riichi-enter",
      newlyRiichi
    );

    // ====================
    // 自風
    // ====================

    const seat = element(
      "span",
      "seat player-seat",
      player.seat
    );

    // ====================
    // 選手情報
    // ====================

    const info = element(
      "div",
      "player-info"
    );

    const name = element(
      "div",
      "player-name",
      player.name
    );

    info.appendChild(name);

    const teamLabel =
      player.teamName ||
      player.teamId;

    if (teamLabel) {
      const team = element(
        "div",
        "player-team",
        teamLabel
      );

      info.appendChild(team);
    }

    // ====================
    // 持ち点
    // ====================

    const score = element(
      "span",
      "score player-score",
      formatScore(player.score)
    );

    score.classList.toggle(
      "negative",
      Number(player.score) < 0
    );

    // ====================
    // 状態表示
    // ====================

    const states = element(
      "div",
      "player-states"
    );

    if (dealer) {
      states.appendChild(
        element(
          "span",
          "state-badge dealer-badge",
          "親"
        )
      );
    }

    if (playing && player.riichi) {
      states.appendChild(
        element(
          "span",
          "state-badge riichi-badge",
          "立直"
        )
      );
    }

    if (playing && player.open) {
      states.appendChild(
        element(
          "span",
          "state-badge open-badge",
          "副露"
        )
      );
    }

    info.appendChild(states);

    if(document.body.classList.contains("overlay")){
      if(player.teamLogo){try{const u=new URL(player.teamLogo,location.href);if(["https:","http:"].includes(u.protocol)){const img=element("img","score-brand");img.alt="";img.src=u.href;img.onerror=()=>img.remove();card.append(img);}}catch{}}
      const block=element("div","score-block");block.append(score);
      if(!playing){const result=Object.values(data?.results||{}).find(r=>r.id===player.id);if(result){const finish=element("div","score-finish"),rank=element("span","rank"+(result.rank===1?" first":""),result.rank+"位"),pt=element("span",result.leaguePoint<0?"negative":"positive",formatLeaguePoint(result.leaguePoint)+" pt");finish.append(rank,pt);block.append(finish);}}
      card.append(seat,info,block);
    }else card.append(seat,info,score);

    container.appendChild(card);
  });
}

// ====================
// 和了役の取得
// ====================

function getYakuNames(result) {
  return getDisplayYakuNames(result);
}

function getHandValue(result) {
  if (result.yakuman > 0) {
    return result.yakuman === 1
      ? "役満"
      : `${result.yakuman}倍役満`;
  }

  return [
    `${result.han ?? 0}翻`,

    result.fu
      ? `${result.fu}符`
      : "",

    result.limit || ""

  ].filter(Boolean).join(" ");
}

// ====================
// 点数移動
// ====================

function renderChanges(container, hand) {
  const result = hand.result;

  const changes = element(
    "div",
    "score-changes"
  );

  WINDS.forEach((wind, i) => {
    const player =
      hand.players?.[i];

    const value =
      Number(result.changes?.[i] ?? 0);

    const row = element(
      "div",
      "score-change-row"
    );

    const name = element(
      "span",
      "change-name",
      player?.name || `選手${i + 1}`
    );

    const point = element(
      "span",
      "change-point",
      signed(value)
    );

    point.classList.toggle(
      "positive",
      value > 0
    );

    point.classList.toggle(
      "negative",
      value < 0
    );

    row.append(name, point);

    changes.appendChild(row);
  });

  container.appendChild(changes);
}

// ====================
// 和了結果
// ====================

function renderWin(container, hand) {
  const result = hand.result;

  const winner =
    hand.players?.[result.winner];

  const loser =
    hand.players?.[result.loser];

  const method =
    result.method === "ron"
      ? "ロン"
      : "ツモ";

  container.appendChild(
    element(
      "div",
      "hand-winner",
      `${winner?.name || "選手"} ${method}`
    )
  );

  if (result.method === "ron") {
    container.appendChild(
      element(
        "div",
        "hand-loser",
        `放銃：${loser?.name || "選手"}`
      )
    );
  }

  const yakuContainer = element(
    "div",
    "hand-yaku"
  );

  getYakuNames(result).forEach(name => {
    yakuContainer.appendChild(
      element(
        "span",
        "yaku-tag",
        name
      )
    );
  });

  container.appendChild(
    yakuContainer
  );

  container.appendChild(
    element(
      "div",
      "hand-value",
      getHandValue(result)
    )
  );

  const points =
    result.points || {};

  let payment = "";

  if (result.method === "ron") {
    payment =
      `${formatScore(points.ron)}点`;

  } else if (points.each != null) {
    payment =
      `${formatScore(points.each)}点オール`;

  } else {
    payment =
      `${formatScore(points.child)} / ` +
      `${formatScore(points.parent)}点`;
  }

  container.appendChild(
    element(
      "div",
      "hand-payment",
      payment
    )
  );

  container.appendChild(
    element(
      "div",
      "hand-total",
      `総受取 ${formatScore(points.total)}点`
    )
  );

  if (result.yakuman > 0) {
    container.classList.add(
      "yakuman-result"
    );
  }
}

// ====================
// 流局結果
// ====================

function renderDraw(container, hand) {
  const result = hand.result;

  container.appendChild(
    element(
      "div",
      "draw-title",
      "流局"
    )
  );

  const tenpai = element(
    "div",
    "draw-tenpai"
  );

  WINDS.forEach((wind, i) => {
    const player =
      hand.players?.[i];

    const isTenpai =
      result.tenpai?.[i] === true;

    const row = element(
      "div",
      "tenpai-row"
    );

    row.classList.toggle(
      "tenpai",
      isTenpai
    );

    row.appendChild(
      element(
        "span",
        "tenpai-name",
        player?.name || `選手${i + 1}`
      )
    );

    row.appendChild(
      element(
        "span",
        "tenpai-status",
        isTenpai
          ? "聴牌"
          : "ノーテン"
      )
    );

    tenpai.appendChild(row);
  });

  container.appendChild(tenpai);

  const dealerTenpai =
    result.tenpai?.[hand.dealer] === true;

  container.appendChild(
    element(
      "div",
      "draw-description",

      dealerTenpai
        ? "親聴牌・連荘"
        : "親ノーテン・次局へ"
    )
  );
}

// ====================
// 直近の対局結果
// ====================

function renderLastHand(data) {
  const container = $("last-hand");

  if (!container) return;

  container.replaceChildren();

  const hand = data?.lastHand;

  if (!hand?.result) {
    container.appendChild(
      element(
        "div",
        "empty-message",
        "まだ対局結果がありません"
      )
    );

    return;
  }

  const resultBox = element(
    "div",
    "hand-result"
  );

  resultBox.appendChild(
    element(
      "div",
      "hand-round",
      hand.round || "―"
    )
  );

  if (hand.result.type === "win") {
    renderWin(resultBox, hand);

  } else if (
    hand.result.type === "draw"
  ) {
    renderDraw(resultBox, hand);
  }

  renderChanges(
    resultBox,
    hand
  );

  container.appendChild(resultBox);
}

// ====================
// 最終結果
// ====================

function renderFinalResults(data) {
  const container = $("final-results");

  const finished =
    data?.status === "finished";

  setHidden(
    "final-panel",
    !finished
  );

  if (!container) return;

  container.replaceChildren();

  if (!finished) return;

  const results = Object.values(
    data.results || {}
  );

  results.sort((a,b)=>a.rank-b.rank||b.score-a.score).forEach(result => {
    const row = element(
      "div",
      "final-row"
    );

    const player=getPlayers(data).find(p=>p.id===result.id);
    row.style.setProperty("--team-color",player?.teamColor||"#354761");
    row.classList.toggle("first",result.rank===1);
    const rank = element(
      "span",
      "final-rank",
      `${result.rank}着`
    );

    const info = element(
      "div",
      "final-player"
    );

    info.appendChild(
      element(
        "div",
        "final-name",
        result.name
      )
    );

    info.appendChild(
      element(
        "div",
        "final-score",
        `${formatScore(result.score)}点`
      )
    );

    const point = element(
      "span",
      "final-point",
      formatLeaguePoint(
        result.leaguePoint
      ) + " pt"
    );

    point.classList.toggle(
      "positive",
      result.leaguePoint > 0
    );

    point.classList.toggle(
      "negative",
      result.leaguePoint < 0
    );

    row.append(
      rank,
      info,
      point
    );

    container.appendChild(row);
  });
}

// ====================
// 画面全体の更新
// ====================

function render(data) {
  renderMatchInfo(data);

  renderPlayers(data);
  const tiles=$("dora-tiles");
  if(tiles){tiles.replaceChildren();for(const id of Object.values(data?.doraIndicators||{})){try{tiles.append(createTile(id,60))}catch{}}if(!tiles.children.length)tiles.append(element("span","empty-message",data?"未設定":"対局開始前"));}
  renderLastHand(data);

  renderFinalResults(data);

  document.body.classList.toggle(
    "match-finished",
    data?.status === "finished"
  );

  renderConnection();
}

// ====================
// Firebase接続
// ====================

function initDisplay() {

  // 共通チームカラーCSS

  const style =
    document.createElement("link");

  style.rel = "stylesheet";

  style.href = new URL(
    "./team-color.css",
    import.meta.url
  ).href;

  document.head.appendChild(style);

  document.body.dataset.table = table;

  setText(
    "table-name",
    `${table}卓`
  );

  render(null);

  subscribeConnection(value => {
    connected = value;

    renderConnection();
  });

  subscribeLive(
    table,

    data => {
      currentData = data;

      received = true;

      connectionError = "";

      render(data);
    },

    error => {
      connectionError =
        error.message;

      renderConnection();
    }
  );
}

// ====================
// 初期化
// ====================

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initDisplay,
    { once: true }
  );

} else {
  initDisplay();
}

markRehearsal({badge:false});
if(REHEARSAL){const b=document.createElement("div");b.textContent="REHEARSAL / 模擬対局";b.style.cssText="position:fixed;top:4px;right:8px;z-index:9999;background:#ffd16a;color:#172035;padding:4px 10px;border-radius:4px;font:bold 14px sans-serif;pointer-events:none";document.body.append(b);}

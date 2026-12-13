// HOM.LEAGUE 4th Season
// Control Panel v1.0

import { auth } from "./firebase-config.js";

import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  WINDS,
  createMatch,
  getRoundName,
  getDealer,
  checkTotalScore,
  toggleRiichi,
  toggleOpen,
  undo
} from "./match-engine.js";

const $ = id => document.getElementById(id);

let currentTable = "A";

const matches = {
  A: null,
  B: null
};

function status(message, type = "") {
  $("status").textContent = message;
  $("status").className = type;
}

function getMatch() {
  return matches[currentTable];
}

function formatScore(score) {
  return score.toLocaleString("ja-JP");
}

// ログイン
$("login-btn").onclick = async () => {
  $("login-btn").disabled = true;

  try {
    await signInWithEmailAndPassword(
      auth,
      $("email").value.trim(),
      $("password").value
    );

    $("password").value = "";
    status("ログイン成功", "success");

  } catch (error) {
    status(error.message, "error");
  } finally {
    $("login-btn").disabled = false;
  }
};

// ログアウト
$("logout-btn").onclick = async () => {
  await signOut(auth);
};

onAuthStateChanged(auth, user => {
  $("login-panel").hidden = !!user;
  $("control-panel").hidden = !user;

  if (user) {
    render();
  }
});

// 卓切り替え
function switchTable(table) {
  currentTable = table;

  $("table-a").classList.toggle(
    "active", table === "A"
  );

  $("table-b").classList.toggle(
    "active", table === "B"
  );

  render();
}

$("table-a").onclick = () => switchTable("A");
$("table-b").onclick = () => switchTable("B");

// 選手設定欄
function createSetupFields() {
  $("setup-players").replaceChildren();

  WINDS.forEach((wind, i) => {
    const card = document.createElement("div");
    card.className = "setup-player";

    card.innerHTML = `
      <h3>${wind}家</h3>

      <label>選手名</label>
      <input id="setup-name-${i}" type="text">

      <label>選手ID</label>
      <input id="setup-id-${i}" type="text">

      <label>チームID</label>
      <input id="setup-team-${i}" type="text">
    `;

    $("setup-players").appendChild(card);
  });
}

// 試合開始
$("start-btn").onclick = () => {
  try {
    const matchId = $("match-id").value.trim();

    if (!matchId) {
      throw new Error("試合IDを入力してください");
    }

    const players = WINDS.map((wind, i) => ({
      name: $(`setup-name-${i}`).value.trim(),
      id: $(`setup-id-${i}`).value.trim(),
      teamId: $(`setup-team-${i}`).value.trim()
    }));

    if (players.some(p => !p.name || !p.id)) {
      throw new Error(
        "全選手の名前とIDを入力してください"
      );
    }

    if (new Set(players.map(p => p.id)).size !== 4) {
      throw new Error("選手IDが重複しています");
    }

    const match = createMatch(players);

    match.matchId = matchId;
    match.table = currentTable;

    matches[currentTable] = match;

    render();

    status(
      `${currentTable}卓の試合を開始しました`,
      "success"
    );

  } catch (error) {
    status(error.message, "error");
  }
};

// 選手カードの表示
function renderPlayers(match) {
  $("player-cards").replaceChildren();

  match.players.forEach((player, i) => {
    const card = document.createElement("div");

    card.className = "player-card";

    card.classList.toggle(
      "dealer", i === getDealer(match)
    );

    card.classList.toggle(
      "riichi", player.riichi
    );

    card.innerHTML = `
      <div class="player-header">
        <div class="player-seat"></div>

        <div>
          <div class="player-name"></div>
          <div class="player-team"></div>
        </div>
      </div>

      <div class="player-score"></div>

      <div class="player-actions">
        <button class="riichi-btn">立直</button>
        <button class="open-btn">副露</button>
      </div>
    `;

    card.querySelector(".player-seat")
      .textContent = player.seat;

    card.querySelector(".player-name")
      .textContent = player.name;

    card.querySelector(".player-team")
      .textContent = player.teamId;

    const score = card.querySelector(".player-score");

    score.textContent = formatScore(player.score);

    score.classList.toggle(
      "negative", player.score < 0
    );

    const riichiBtn =
      card.querySelector(".riichi-btn");

    const openBtn =
      card.querySelector(".open-btn");

    riichiBtn.classList.toggle(
      "active", player.riichi
    );

    openBtn.classList.toggle(
      "active", player.open
    );

    riichiBtn.disabled =
      player.open || match.status !== "playing";

    openBtn.disabled =
      player.riichi || match.status !== "playing";

    riichiBtn.onclick = () => {
      execute(() => toggleRiichi(getMatch(), i));
    };

    openBtn.onclick = () => {
      execute(() => toggleOpen(getMatch(), i));
    };

    $("player-cards").appendChild(card);
  });
}

// 操作の実行
function execute(operation) {
  try {
    matches[currentTable] = operation();

    render();

    status("操作を反映しました", "success");

  } catch (error) {
    status(error.message, "error");
  }
}

// 操作取り消し
$("undo-btn").onclick = () => {
  execute(() => undo(getMatch()));
};

// 画面更新
function render() {
  const match = getMatch();

  $("setup-panel").hidden = !!match;
  $("match-panel").hidden = !match;

  $("finish-panel").hidden =
    !match || match.status !== "finished";

  if (!match) return;

  $("round-name").textContent =
    getRoundName(match);

  $("kyotaku-display").textContent =
    `供託：${match.kyotaku}本`;

  renderPlayers(match);

  const total = checkTotalScore(match);

  $("total-score").textContent =
    `持ち点＋供託：${formatScore(total.total)}点`;

  $("total-score").classList.toggle(
    "error", !total.valid
  );

  $("undo-btn").disabled =
    !match.undoHistory.length;
}

// 未実装ボタン
[
  "ron-btn",
  "tsumo-btn",
  "draw-btn",
  "correct-btn",
  "new-match-btn"
].forEach(id => {
  $(id).disabled = true;
});

// 初期化
createSetupFields();
render();

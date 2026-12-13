// HOM.LEAGUE 4th Season
// Control Panel v2.0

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
  getRoundWind,
  getDealer,
  checkTotalScore,
  toggleRiichi,
  toggleOpen,
  applyWin,
  applyDraw,
  correctMatch,
  undo
} from "./match-engine.js";

import {
  calculateWin,
  calculateDraw
} from "./mahjong-engine.js";

import {
  calculateYaku,
  getYakuButtons,
  getYakumanButtons,
  toggleYaku,
  normalizeYaku
} from "./yaku-engine.js";

const $ = id => document.getElementById(id);

let currentTable = "A";

const matches = {
  A: null,
  B: null
};

let winMethod = "ron";
let selectedYaku = [];
let selectedYakuman = [];
let tenpai = [false, false, false, false];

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

function signed(value) {
  return (value > 0 ? "+" : "") +
    formatScore(value);
}

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) node.className = className;

  if (text !== undefined) {
    node.textContent = text;
  }

  return node;
}

// ====================
// ログイン
// ====================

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

$("logout-btn").onclick = async () => {
  try {
    await signOut(auth);
    status("ログアウトしました");
  } catch (error) {
    status(error.message, "error");
  }
};

onAuthStateChanged(auth, user => {
  $("login-panel").hidden = !!user;
  $("control-panel").hidden = !user;

  if (!user) {
    document.querySelectorAll("dialog[open]")
      .forEach(dialog => dialog.close());
  }

  if (user) render();
});

// ====================
// 卓切り替え
// ====================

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

// ====================
// 試合設定
// ====================

function createSetupFields() {
  $("setup-players").replaceChildren();

  WINDS.forEach((wind, i) => {
    const card = element("div", "setup-player");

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

$("start-btn").onclick = () => {
  try {
    if (!auth.currentUser) {
      throw new Error("ログインしてください");
    }

    if (getMatch()) {
      throw new Error("試合が設定済みです");
    }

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

// ====================
// 操作実行
// ====================

function execute(operation) {
  try {
    if (!auth.currentUser) {
      throw new Error("ログインしてください");
    }

    if (!getMatch()) {
      throw new Error("試合がありません");
    }

    const draft = JSON.parse(
      JSON.stringify(getMatch())
    );

    const next = operation(draft);

    if (!checkTotalScore(next).valid) {
      throw new Error("合計点数が一致しません");
    }

    matches[currentTable] = next;

    render();

    status("操作を反映しました", "success");

    return true;

  } catch (error) {
    status(error.message, "error");
    return false;
  }
}

// ====================
// 選手カード
// ====================

function renderPlayers(match) {
  $("player-cards").replaceChildren();

  match.players.forEach((player, i) => {
    const card = element("div", "player-card");

    card.classList.toggle(
      "dealer",
      match.status === "playing" &&
      i === getDealer(match)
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
      execute(match => toggleRiichi(match, i));
    };

    openBtn.onclick = () => {
      execute(match => toggleOpen(match, i));
    };

    $("player-cards").appendChild(card);
  });
}

// ====================
// 和了入力
// ====================

function fillPlayerSelect(id) {
  const select = $(id);

  select.replaceChildren();

  getMatch().players.forEach((player, i) => {
    const option = element(
      "option",
      "",
      `${player.seat}家 ${player.name}`
    );

    option.value = i;

    select.appendChild(option);
  });
}

function getWinContext() {
  const match = getMatch();

  const winner = Number($("winner").value);

  const player = match.players[winner];

  return {
    open: player.open,
    riichi: player.riichi,
    method: winMethod,
    roundWind: getRoundWind(match),
    seatWind: player.seat
  };
}

function updateLoserOptions() {
  const winner = Number($("winner").value);

  Array.from($("loser").options).forEach(option => {
    option.disabled =
      Number(option.value) === winner;
  });

  if (Number($("loser").value) === winner) {
    $("loser").value = winner === 0 ? "1" : "0";
  }
}

function openWinDialog(method) {
  winMethod = method;

  selectedYaku = [];
  selectedYakuman = [];

  $("win-title").textContent =
    method === "ron" ? "ロン入力" : "ツモ入力";

  $("loser-field").hidden = method !== "ron";

  fillPlayerSelect("winner");
  fillPlayerSelect("loser");

  $("winner").value = "0";
  $("loser").value = "1";

  $("dora").value = "0";
  $("aka").value = "0";
  $("ura").value = "0";
  $("fu").value = "30";

  renderYakuButtons();

  $("win-dialog").showModal();
}

$("ron-btn").onclick = () => openWinDialog("ron");

$("tsumo-btn").onclick = () => openWinDialog("tsumo");

// ====================
// 手役ボタン
// ====================

function renderYakuButtons() {
  const context = getWinContext();

  selectedYaku = normalizeYaku(
    selectedYaku,
    context
  );

  const yakumanButtons = getYakumanButtons(context);

  selectedYakuman = selectedYakuman.filter(id =>
    yakumanButtons.some(
      y => y.id === id && y.available
    )
  );

  $("win-context").textContent = [
    `${context.roundWind}場`,
    `${context.seatWind}家`,
    context.open ? "副露あり" : "門前",
    context.riichi ? "立直中" : "立直なし"
  ].join(" / ");

  $("yaku-buttons").replaceChildren();

  getYakuButtons(context).forEach(yaku => {
    const button = element(
      "button",
      "",
      `${yaku.name} ${yaku.han || "―"}翻`
    );

    const automatic =
      yaku.id === "tsumo" ||
      yaku.id === "riichi";

    button.disabled =
      !yaku.available ||
      selectedYakuman.length > 0 ||
      automatic;

    button.classList.toggle(
      "active",
      selectedYaku.includes(yaku.id) &&
      selectedYakuman.length === 0
    );

    button.onclick = () => {
      try {
        selectedYaku = toggleYaku(
          selectedYaku,
          yaku.id,
          context
        );

        renderYakuButtons();

      } catch (error) {
        $("point-preview").textContent =
          error.message;
      }
    };

    $("yaku-buttons").appendChild(button);
  });

  $("yakuman-buttons").replaceChildren();

  yakumanButtons.forEach(yaku => {
    const button = element(
      "button",
      "",
      yaku.name
    );

    button.disabled = !yaku.available;

    button.classList.toggle(
      "active",
      selectedYakuman.includes(yaku.id)
    );

    button.onclick = () => {
      if (selectedYakuman.includes(yaku.id)) {
        selectedYakuman = selectedYakuman.filter(
          id => id !== yaku.id
        );
      } else {
        selectedYakuman.push(yaku.id);
      }

      renderYakuButtons();
    };

    $("yakuman-buttons").appendChild(button);
  });

  const hasYakuman = selectedYakuman.length > 0;

  $("dora").disabled = hasYakuman;
  $("aka").disabled = hasYakuman;

  $("ura").disabled =
    hasYakuman || !context.riichi;

  if (!context.riichi) {
    $("ura").value = "0";
  }

  updateLoserOptions();
  updateWinPreview();
}

// ====================
// 和了計算
// ====================

function readNumber(id) {
  if ($(id).value.trim() === "") {
    throw new Error("数値を入力してください");
  }

  const value = Number($(id).value);

  if (!Number.isInteger(value)) {
    throw new Error("整数を入力してください");
  }

  return value;
}

function getWinInput() {
  const context = getWinContext();

  const calculation = calculateYaku({
    selected: selectedYaku,
    yakuman: selectedYakuman,
    dora: readNumber("dora"),
    aka: readNumber("aka"),
    ura: readNumber("ura"),
    fu: Number($("fu").value)
  }, context);

  return {
    ...calculation,
    method: winMethod,
    winner: Number($("winner").value),
    loser: Number($("loser").value)
  };
}

function updateWinPreview() {
  const match = getMatch();
  const context = getWinContext();

  $("win-confirm").disabled = true;

  $("fu").disabled = false;

  if (selectedYaku.includes("chiitoitsu")) {
    $("fu").value = "25";
    $("fu").disabled = true;

  } else if (selectedYaku.includes("pinfu")) {
    $("fu").value =
      winMethod === "tsumo" ? "20" : "30";

    $("fu").disabled = true;
  }

  if (
    !selectedYaku.includes("chiitoitsu") &&
    !selectedYaku.includes("pinfu") &&
    ["20", "25"].includes($("fu").value)
  ) {
    $("fu").value = "30";
  }

  try {
    const input = getWinInput();

    const points = calculateWin({
      ...input,
      dealer: input.winner === getDealer(match),
      honba: match.honba,
      kyotaku: match.kyotaku
    });

    if (input.yakuman > 0) {
      $("han-preview").textContent =
        `${input.yakuman}倍役満`;

      $("fu").disabled = true;

    } else {
      $("han-preview").textContent =
        `${input.han}翻` +
        (input.fu ? ` ${input.fu}符` : "");

      if (input.han >= 5) {
        $("fu").disabled = true;
      }
    }

    let description;

    if (winMethod === "ron") {
      description = `${formatScore(points.ron)}点`;

    } else if (input.winner === getDealer(match)) {
      description =
        `${formatScore(points.each)}点オール`;

    } else {
      description =
        `${formatScore(points.child)} / ` +
        `${formatScore(points.parent)}点`;
    }

    $("point-preview").textContent =
      `${points.limit || ""} ${description}` +
      ` ／ 総受取 ${formatScore(points.total)}点`;

    $("win-confirm").disabled = false;

  } catch (error) {
    $("han-preview").textContent = "―";

    $("point-preview").textContent =
      error.message;
  }
}

$("winner").onchange = () => {
  selectedYaku = [];
  selectedYakuman = [];

  renderYakuButtons();
};

$("loser").onchange = updateWinPreview;

["dora", "aka", "ura", "fu"].forEach(id => {
  $(id).oninput = updateWinPreview;
});

$("win-confirm").onclick = () => {
  try {
    const input = getWinInput();

    if (execute(match => applyWin(match, input))) {
      $("win-dialog").close();
    } else {
      $("point-preview").textContent =
        $("status").textContent;
    }

  } catch (error) {
    $("point-preview").textContent =
      error.message;
  }
};

$("win-cancel").onclick = () => {
  $("win-dialog").close();
};

// ====================
// 流局入力
// ====================

function renderTenpaiButtons() {
  const match = getMatch();

  $("tenpai-buttons").replaceChildren();

  match.players.forEach((player, i) => {
    const button = element(
      "button",
      "",
      `${player.seat}家 ${player.name}：` +
      (tenpai[i] ? "聴牌" : "ノーテン")
    );

    button.classList.toggle(
      "active", tenpai[i]
    );

    button.disabled = player.riichi;

    button.onclick = () => {
      tenpai[i] = !tenpai[i];

      renderTenpaiButtons();
    };

    $("tenpai-buttons").appendChild(button);
  });

  const changes = calculateDraw(tenpai);

  $("draw-preview").replaceChildren();

  match.players.forEach((player, i) => {
    $("draw-preview").appendChild(
      element(
        "div",
        "",
        `${player.name}：${signed(changes[i])}点`
      )
    );
  });

  $("draw-preview").appendChild(
    element(
      "div",
      "",
      tenpai[getDealer(match)]
        ? "親聴牌：連荘"
        : "親ノーテン：次局へ"
    )
  );
}

$("draw-btn").onclick = () => {
  tenpai = getMatch().players.map(
    player => player.riichi
  );

  renderTenpaiButtons();

  $("draw-dialog").showModal();
};

$("draw-confirm").onclick = () => {
  if (execute(match => applyDraw(match, tenpai))) {
    $("draw-dialog").close();
  } else {
    $("draw-preview").textContent =
      $("status").textContent;
  }
};

$("draw-cancel").onclick = () => {
  $("draw-dialog").close();
};

// ====================
// 操作取り消し
// ====================

$("undo-btn").onclick = () => {
  execute(match => undo(match));
};

// ====================
// 手動訂正
// ====================

$("correct-btn").onclick = () => {
  const match = getMatch();

  $("correct-kyoku").value = match.kyoku;
  $("correct-honba").value = match.honba;
  $("correct-kyotaku").value = match.kyotaku;

  $("correct-scores").replaceChildren();

  match.players.forEach((player, i) => {
    const label = element(
      "label",
      "",
      `${player.name}の持ち点`
    );

    const input = element("input");

    input.id = `correct-score-${i}`;
    input.type = "number";
    input.step = "100";
    input.value = player.score;

    label.htmlFor = input.id;

    input.oninput = updateCorrectTotal;

    $("correct-scores").append(label, input);
  });

  updateCorrectTotal();

  $("correct-dialog").showModal();
};

function readCorrection() {
  return {
    kyoku: readNumber("correct-kyoku"),
    honba: readNumber("correct-honba"),
    kyotaku: readNumber("correct-kyotaku"),

    scores: WINDS.map((wind, i) =>
      readNumber(`correct-score-${i}`)
    )
  };
}

function updateCorrectTotal() {
  try {
    const correction = readCorrection();

    const total = correction.scores.reduce(
      (sum, score) => sum + score,
      0
    ) + correction.kyotaku * 1000;

    const valid =
      total === 100000 &&
      correction.honba >= 0 &&
      correction.kyotaku >= 0 &&
      correction.kyotaku >= getMatch().players
        .filter(p => p.riichi).length &&
      correction.scores.every(s => s % 100 === 0);

    $("correct-total").textContent =
      `合計：${formatScore(total)}点`;

    $("correct-total").classList.toggle(
      "error", !valid
    );

    $("correct-confirm").disabled = !valid;

  } catch (error) {
    $("correct-total").textContent =
      error.message;

    $("correct-total").classList.add("error");

    $("correct-confirm").disabled = true;
  }
}

["correct-kyoku", "correct-honba", "correct-kyotaku"]
  .forEach(id => {
    $(id).oninput = updateCorrectTotal;
  });

$("correct-confirm").onclick = () => {
  try {
    const correction = readCorrection();

    if (
      execute(match =>
        correctMatch(match, correction)
      )
    ) {
      $("correct-dialog").close();
    } else {
      $("correct-total").textContent =
        $("status").textContent;
    }

  } catch (error) {
    $("correct-total").textContent =
      error.message;
  }
};

$("correct-cancel").onclick = () => {
  $("correct-dialog").close();
};

// ====================
// 対局履歴
// ====================

function createHistoryRow(hand) {
  const row = element("div", "hand-record");

  row.appendChild(
    element("div", "hand-round", hand.round)
  );

  const result = hand.result;

  if (result.type === "win") {
    const winner =
      hand.players[result.winner].name;

    const method =
      result.method === "ron" ? "ロン" : "ツモ";

    row.appendChild(
      element(
        "div",
        "",
        `${winner} ${method} ` +
        `${formatScore(result.points.total)}点`
      )
    );

    if (result.method === "ron") {
      row.appendChild(
        element(
          "div",
          "",
          `放銃：${hand.players[result.loser].name}`
        )
      );
    }

    const yakuNames = result.yaku.map(
      yaku => yaku.name
    );

    if (result.dora) {
      yakuNames.push(`ドラ${result.dora}`);
    }

    if (result.aka) {
      yakuNames.push(`赤ドラ${result.aka}`);
    }

    if (result.ura) {
      yakuNames.push(`裏ドラ${result.ura}`);
    }

    row.appendChild(
      element("div", "", yakuNames.join("・"))
    );

    row.appendChild(
      element(
        "div",
        "",
        result.yakuman
          ? `${result.yakuman}倍役満`
          : `${result.han}翻` +
            (result.fu ? ` ${result.fu}符` : "") +
            ` ${result.limit || ""}`
      )
    );

  } else {
    const names = hand.players
      .filter((p, i) => result.tenpai[i])
      .map(p => p.name);

    row.appendChild(
      element(
        "div",
        "",
        `流局 ／ 聴牌：${names.join("・") || "なし"}`
      )
    );
  }

  hand.players.forEach((player, i) => {
    row.appendChild(
      element(
        "div",
        "",
        `${player.name}：${signed(result.changes[i])}点`
      )
    );
  });

  return row;
}

function renderHistory(match) {
  $("hand-history").replaceChildren();
  $("last-hand").replaceChildren();

  if (!match.hands.length) {
    $("last-hand").textContent =
      "まだ記録がありません";

    return;
  }

  const last = match.hands[match.hands.length - 1];

  $("last-hand").appendChild(
    createHistoryRow(last)
  );

  [...match.hands].reverse().forEach(hand => {
    $("hand-history").appendChild(
      createHistoryRow(hand)
    );
  });
}

// ====================
// 終局結果
// ====================

function renderFinalResults(match) {
  $("final-results").replaceChildren();

  if (match.status !== "finished") return;

  match.results.forEach(result => {
    const row = element("div", "final-row");

    const rank = element(
      "div",
      "final-rank",
      `${result.rank}着`
    );

    const nameBox = element("div");

    nameBox.appendChild(
      element("strong", "", result.name)
    );

    nameBox.appendChild(
      element(
        "div",
        "",
        `${formatScore(result.score)}点`
      )
    );

    const point = element(
      "div",
      "final-point",
      (result.leaguePoint > 0 ? "+" : "") +
      result.leaguePoint.toFixed(1)
    );

    point.classList.toggle(
      "positive", result.leaguePoint > 0
    );

    point.classList.toggle(
      "negative", result.leaguePoint < 0
    );

    row.append(rank, nameBox, point);

    $("final-results").appendChild(row);
  });
}

$("new-match-btn").onclick = () => {
  if (getMatch()?.status !== "finished") return;

  const confirmed = window.confirm(
    "現在の試合記録はまだ永続保存されていません。" +
    "記録を消して次の試合を設定しますか？"
  );

  if (!confirmed) return;

  matches[currentTable] = null;

  $("match-id").value = "";

  createSetupFields();

  render();

  status("次の試合を設定してください");
};

// ====================
// 画面更新
// ====================

function render() {
  const match = getMatch();

  $("setup-panel").hidden = !!match;
  $("match-panel").hidden = !match;

  $("finish-panel").hidden =
    !match || match.status !== "finished";

  if (!match) return;

  const playing = match.status === "playing";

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

  ["ron-btn", "tsumo-btn", "draw-btn", "correct-btn"]
    .forEach(id => {
      $(id).disabled = !playing;
    });

  renderHistory(match);
  renderFinalResults(match);
}

// 初期化

createSetupFields();
render();

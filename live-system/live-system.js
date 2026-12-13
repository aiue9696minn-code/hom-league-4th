import { db, auth } from "./firebase-config.js";

import {
  ref,
  onValue,
  set
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const $ = id => document.getElementById(id);

const seats = ["東", "南", "西", "北"];

const defaultPlayers = seats.map((seat, i) => ({
  seat,
  name: `選手${i + 1}`,
  score: 25000
}));

let unsubscribe = null;

function status(message) {
  if ($("status")) {
    $("status").textContent = message;
  }
}

// 運営操作画面
function initControl() {

  const container = $("player-inputs");

  seats.forEach((seat, i) => {
    const row = document.createElement("div");

    row.className = "player-row";

    row.innerHTML = `
      <span class="seat">${seat}</span>
      <input id="name-${i}"
             placeholder="選手名"
             value="選手${i + 1}">
      <input id="score-${i}"
             type="number"
             step="100"
             value="25000">
    `;

    container.appendChild(row);
  });

  // ログイン
  $("login-btn").onclick = async () => {
    try {
      await signInWithEmailAndPassword(
        auth,
        $("email").value.trim(),
        $("password").value
      );

      $("password").value = "";
      status("ログイン成功");

    } catch (error) {
      status("ログイン失敗：" + error.message);
    }
  };

  // ログアウト
  $("logout-btn").onclick = async () => {
    await signOut(auth);
  };

  // ログイン状態の確認
  onAuthStateChanged(auth, user => {

    $("login-panel").hidden = !!user;
    $("control-panel").hidden = !user;

    if (user) {
      subscribeControl();
    } else {
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
      $("save-btn").disabled = true;
      status("未ログイン");
    }
  });

  // A卓・B卓の切り替え
  $("table").onchange = subscribeControl;

  // データの保存
  $("save-btn").onclick = async () => {

    if (!auth.currentUser) return;

    const table = $("table").value;

    const players = seats.map((seat, i) => ({
      seat,
      name: $("name-" + i).value.trim(),
      score: Number($("score-" + i).value)
    }));

    const invalid = players.some((p, i) =>
      !p.name ||
      $("score-" + i).value === "" ||
      !Number.isInteger(p.score)
    );

    if (invalid) {
      status("選手名と点数を確認してください");
      return;
    }

    $("save-btn").disabled = true;

    try {
      await set(ref(db, "live/" + table), {
        round: $("round-input").value,
        players,
        updatedAt: Date.now()
      });

      status(table + "卓の更新完了");

    } catch (error) {
      status("更新失敗：" + error.message);
    } finally {
      $("save-btn").disabled = !auth.currentUser;
    }
  };
}

// 運営画面のデータ受信
function subscribeControl() {

  if (!auth.currentUser) return;

  if (unsubscribe) unsubscribe();

  $("save-btn").disabled = true;

  const table = $("table").value;

  unsubscribe = onValue(
    ref(db, "live/" + table),
    snapshot => {

      const data = snapshot.val() || {};

      $("round-input").value =
        data.round || "東1局 0本場";

      seats.forEach((seat, i) => {

        const player =
          data.players?.[i] || defaultPlayers[i];

        $("name-" + i).value = player.name;
        $("score-" + i).value = player.score;
      });

      $("save-btn").disabled = false;
      status(table + "卓のデータを取得しました");

    },
    error => {
      status("取得失敗：" + error.message);
    }
  );
}

// 公式サイト・OBS共通表示
function initDisplay() {

  const params = new URLSearchParams(
    location.search
  );

  const table =
    params.get("table") === "B" ? "B" : "A";

  $("table-name").textContent = table + "卓";

  onValue(
    ref(db, "live/" + table),
    snapshot => {

      const data = snapshot.val();

      $("round").textContent =
        data?.round || "試合開始前";

      const container = $("players");

      container.replaceChildren();

      seats.forEach((seat, i) => {

        const player =
          data?.players?.[i] || defaultPlayers[i];

        const row = document.createElement("div");
        row.className = "player-row";

        const seatText = document.createElement("span");
        seatText.className = "seat";
        seatText.textContent = seat;

        const name = document.createElement("span");
        name.textContent = player.name;

        const score = document.createElement("span");
        score.className = "score";
        score.textContent =
          Number(player.score).toLocaleString("ja-JP");

        row.append(seatText, name, score);
        container.appendChild(row);
      });

      status(data ? "LIVE" : "データ待機中");

    },
    error => {
      status("接続エラー：" + error.message);
    }
  );
}

// ページの種類を判定
if (document.body.dataset.page === "control") {
  initControl();
} else {
  initDisplay();
}

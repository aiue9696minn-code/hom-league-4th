import {withOperationLock,recoverOperationLock} from "./operation-lock.js?v=1";
import {uploadPortrait} from "./portrait-upload.js?v=1";
// HOM.LEAGUE 4th Season
// Master Control v1.2

import { auth } from "./firebase-config.js";
import {SEASON3_TEAMS} from "./standings-engine.js?v=2";

import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  subscribeConnection
} from "./firebase-sync.js";

import {
  initializeMasterData,
  loadMasterData,
  loadTeam,loadPlayer,
  saveTeam,
  savePlayer,
  generateTeamId,
  generatePlayerId,
  setTeamActive,
  setPlayerActive,
  subscribeTeams,
  subscribePlayers
} from "./master-sync.js?v=3";

import {
  isDeletedPlayer,
  deletePlayer,
  restorePlayer,
  isDeletedTeam,
  deleteTeam,
  restoreTeam
} from "./master-delete.js";

// ========================================
// 基本設定
// ========================================

const $ = id => document.getElementById(id);

let teams = [];
let players = [];

let connected = false;
let busy = false;
let ready = false;
let teamEditBaseline=null,playerEditBaseline=null,portraitPreviewUrl=null;
function sameMaster(a,b){const stable=v=>v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;return JSON.stringify(stable(a??null))===JSON.stringify(stable(b??null))}

let authGeneration = 0;

let unsubscribeTeams = null;
let unsubscribePlayers = null;

// ========================================
// 共通処理
// ========================================

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  node.textContent = text;

  return node;
}

function setMessage(id, text = "", type = "") {
  const node = $(id);

  node.textContent = text;
  node.classList.remove("success", "error");

  if (type) {
    node.classList.add(type);
  }
}

function errorMessage(error) {
  const messages = {
    "auth/invalid-credential":
      "メールアドレスまたはパスワードが違います",
    "auth/wrong-password":
      "パスワードが違います",
    "auth/user-not-found":
      "アカウントが見つかりません",
    "auth/too-many-requests":
      "時間をおいて再試行してください",
    "auth/network-request-failed":
      "通信環境を確認してください",
    "PERMISSION_DENIED":
      "Firebaseのアクセス権限がありません"
  };

  return messages[error.code] ||
    error.message ||
    "処理に失敗しました";
}

function getTeam(teamId) {
  return teams.find(
    team => team.id === teamId
  );
}

function isTeamActive(team) {
  return Boolean(
    team &&
    !isDeletedTeam(team) &&
    team.active !== false
  );
}

function isPlayerActive(player) {
  return !isDeletedPlayer(player) &&
    player.active !== false &&
    isTeamActive(getTeam(player.teamId));
}

function getRegisteredTeams() {
  return teams.filter(
    team => !isDeletedTeam(team)
  );
}

function getRegisteredPlayers() {
  return players.filter(
    player => !isDeletedPlayer(player)
  );
}

function requireReady() {
  if (!auth.currentUser) {
    throw new Error(
      "ログインが必要です"
    );
  }

  if (!connected) {
    throw new Error(
      "Firebaseに接続されていません"
    );
  }

  if (!ready) {
    throw new Error(
      "データ取得が完了していません"
    );
  }
}

// ========================================
// 操作状態
// ========================================

function updateControls() {
  const disabled =
    busy ||
    !connected ||
    !ready ||
    !auth.currentUser;

  [
    "initialize-btn",
    "add-team-btn",
    "add-player-btn",
    "team-save-btn",
    "player-save-btn"
  ].forEach(id => {
    $(id).disabled = disabled;
  });

  $("refresh-btn").disabled =
    busy || !connected || !auth.currentUser;

  $("logout-btn").disabled = busy;

  $("team-cancel-btn").disabled = busy;
  $("player-cancel-btn").disabled = busy;

  document.querySelectorAll(
    ".team-actions button, .player-actions button"
  ).forEach(button => {
    button.disabled = disabled;
  });
}

function setBusy(value) {
  busy = value;
  updateControls();
}

async function execute(
  operation,
  messageId = "master-message",
  requireData = true
) {
  if (busy) return;

  try {
    if (requireData) {
      requireReady();

    } else if (!auth.currentUser || !connected) {
      throw new Error(
        "ログイン・接続状態を確認してください"
      );
    }

    setBusy(true);
    setMessage(messageId);

    await withOperationLock(operation,"master");

  } catch (error) {
    setMessage(
      messageId,
      errorMessage(error),
      "error"
    );

  } finally {
    setBusy(false);
  }
}

// ========================================
// Firebase接続状態
// ========================================

function renderConnection() {
  const status = $("connection-status");

  status.classList.remove(
    "connected",
    "disconnected",
    "waiting"
  );

  if (connected) {
    status.textContent = "接続済み";
    status.classList.add("connected");

  } else {
    status.textContent = "再接続待機中";
    status.classList.add("disconnected");
  }

  updateControls();
}

// ========================================
// 登録状況
// ========================================

function renderSummary() {
  $("team-count").textContent =
    getRegisteredTeams().length;

  $("active-team-count").textContent =
    teams.filter(isTeamActive).length;

  $("player-count").textContent =
    getRegisteredPlayers().length;

  $("active-player-count").textContent =
    players.filter(isPlayerActive).length;
}

function createStatusBadge(active) {
  return element(
    "span",
    `status-badge ${active ? "active" : "inactive"}`,
    active ? "有効" : "無効"
  );
}

function createDeletedBadge() {
  return element(
    "span",
    "status-badge inactive",
    "削除済み"
  );
}

// ========================================
// チーム・選手削除フィルター
// ========================================

function setupDeletedFilters() {
  const playerFilter =
    $("active-filter");

  const exists = Array.from(
    playerFilter.options
  ).some(
    option => option.value === "deleted"
  );

  if (!exists) {
    playerFilter.add(
      new Option(
        "削除済み",
        "deleted"
      )
    );
  }

  // チーム一覧用フィルターを追加

  if (!$("team-status-filter")) {
    const wrapper = element("div");

    wrapper.style.marginBottom = "16px";

    const label = element(
      "label",
      "",
      "チーム登録状態"
    );

    label.htmlFor =
      "team-status-filter";

    const select = element("select");

    select.id = "team-status-filter";

    select.add(
      new Option("すべて", "all")
    );

    select.add(
      new Option("有効のみ", "active")
    );

    select.add(
      new Option("無効のみ", "inactive")
    );

    select.add(
      new Option("削除済み", "deleted")
    );

    select.onchange = () => {
      renderTeams();
      updateControls();
    };

    wrapper.append(
      label,
      select
    );

    const list = $("team-list");

    list.parentNode.insertBefore(
      wrapper,
      list
    );
  }
}

// ========================================
// チーム一覧
// ========================================

function renderTeams() {
  const container = $("team-list");

  const filter =
    $("team-status-filter")?.value || "all";

  const filtered = teams.filter(team => {
    const deleted = isDeletedTeam(team);
    const active = isTeamActive(team);

    if (filter === "deleted") {
      return deleted;
    }

    if (deleted) return false;

    if (filter === "active") {
      return active;
    }

    if (filter === "inactive") {
      return !active;
    }

    return true;
  });

  container.replaceChildren();

  if (!filtered.length) {
    container.appendChild(
      element(
        "p",
        "empty-message",
        "該当するチームがありません"
      )
    );

    return;
  }

  filtered.forEach(team => {
    const active = isTeamActive(team);

    const deleted = isDeletedTeam(team);

    const card = element(
      "div",
      `team-card${active ? "" : " inactive"}`
    );

    card.style.setProperty(
      "--team-color",
      team.color || "#354761"
    );

    const color = element("div","team-color");
    const fallback=SEASON3_TEAMS[team.name]?.logo;
    const logo=team.logo||(fallback?"https://homleague-3rd-season.kind-rook-9169.chatgpt.site/team-logos/"+fallback+".webp":"");
    if(logo){try{const u=new URL(logo,location.href);if(u.protocol==="https:"){const img=element("img","master-team-logo");img.alt="";img.src=u.href;img.onerror=()=>img.remove();color.append(img)}}catch{}}

    const info = element(
      "div",
      "team-info"
    );

    const name = element(
      "div",
      "team-name",
      team.name
    );

    const members =
      getRegisteredPlayers().filter(
        player => player.teamId === team.id
      );

    const activeMembers =
      members.filter(isPlayerActive).length;

    const meta = element(
      "div",
      "team-meta",
      `${team.id} / ${activeMembers}人有効 / 全${members.length}人 / ${team.color}`
    );

    info.append(name, meta);

    const actions = element(
      "div",
      "team-actions"
    );

    // 削除済みチーム

    if (deleted) {
      const restoreButton = element(
        "button",
        "small-button",
        "復元"
      );

      restoreButton.type = "button";

      restoreButton.onclick = () => {
        changeTeamDeleted(
          team,
          false
        );
      };

      actions.appendChild(
        restoreButton
      );

    } else {

      // チーム編集

      const editButton = element(
        "button",
        "small-button",
        "編集"
      );

      editButton.type = "button";

      editButton.onclick = () => {
        openTeamDialog(team);
      };

      // 有効・無効切り替え

      const activeButton = element(
        "button",
        `small-button${active ? " danger-button" : ""}`,
        active ? "無効化" : "有効化"
      );

      activeButton.type = "button";

      activeButton.onclick = () => {
        changeTeamActive(team);
      };

      // チーム削除ボタン

      const deleteButton = element(
        "button",
        "small-button danger-button",
        "削除"
      );

      deleteButton.type = "button";

      deleteButton.onclick = () => {
        changeTeamDeleted(
          team,
          true
        );
      };

      actions.append(
        editButton,
        activeButton,
        deleteButton
      );
    }

    card.append(
      color,
      info,

      deleted
        ? createDeletedBadge()
        : createStatusBadge(active),

      actions
    );

    container.appendChild(card);
  });
}

// ========================================
// 選手の所属チーム絞り込み
// ========================================

function renderTeamFilter() {
  const select = $("team-filter");

  const previous = select.value;

  select.replaceChildren();

  select.appendChild(
    new Option("全チーム", "all")
  );

  teams.forEach(team => {
    const label = isDeletedTeam(team)
      ? `${team.name}（削除済み）`
      : team.name;

    select.appendChild(
      new Option(
        label,
        team.id
      )
    );
  });

  select.value = teams.some(
    team => team.id === previous
  ) ? previous : "all";
}

// ========================================
// 選手一覧
// ========================================

function renderPlayers() {
  const container = $("player-list");

  const teamFilter =
    $("team-filter").value;

  const activeFilter =
    $("active-filter").value;

  const search = $("player-search")
    .value.trim().toLowerCase();

  const filtered = players.filter(player => {
    const team = getTeam(player.teamId);

    const active =
      isPlayerActive(player);

    const deleted =
      isDeletedPlayer(player);

    if (activeFilter === "deleted") {
      if (!deleted) return false;

    } else {
      if (deleted) return false;
    }

    if (
      teamFilter !== "all" &&
      player.teamId !== teamFilter
    ) {
      return false;
    }

    if (
      activeFilter === "active" &&
      !active
    ) {
      return false;
    }

    if (
      activeFilter === "inactive" &&
      active
    ) {
      return false;
    }

    const searchText = [
      player.id,
      player.name,
      team?.name || ""
    ].join(" ").toLowerCase();

    return !search ||
      searchText.includes(search);
  });

  container.replaceChildren();

  if (!filtered.length) {
    const row = element("tr");

    const cell = element(
      "td",
      "empty-message",
      "該当する選手がいません"
    );

    cell.colSpan = 5;

    row.appendChild(cell);

    container.appendChild(row);

    return;
  }

  filtered.forEach(player => {
    const team = getTeam(player.teamId);

    const active =
      isPlayerActive(player);

    const deleted =
      isDeletedPlayer(player);

    const row = element(
      "tr",
      active ? "" : "inactive"
    );

    const idCell = element(
      "td",
      "",
      player.id
    );

    const nameCell = element(
      "td",
      "",
      player.name
    );

    const teamCell = element("td");

    const teamLabel = element(
      "span",
      "player-team-label",
      team?.name || player.teamId
    );

    teamLabel.style.setProperty(
      "--team-color",
      team?.color || "#354761"
    );

    teamCell.appendChild(teamLabel);

    const statusCell = element("td");

    statusCell.appendChild(
      deleted
        ? createDeletedBadge()
        : createStatusBadge(active)
    );

    if (
      !deleted &&
      isDeletedTeam(team)
    ) {
      statusCell.appendChild(
        element(
          "div",
          "team-meta",
          "所属チーム削除済み"
        )
      );

    } else if (
      !deleted &&
      player.active !== false &&
      !isTeamActive(team)
    ) {
      statusCell.appendChild(
        element(
          "div",
          "team-meta",
          "所属チーム無効"
        )
      );
    }

    const actionCell = element("td");

    const actions = element(
      "div",
      "player-actions"
    );

    // 削除済み選手の復元

    if (deleted) {
      const restoreButton = element(
        "button",
        "small-button",
        "復元"
      );

      restoreButton.type = "button";

      restoreButton.onclick = () => {
        changePlayerDeleted(
          player,
          false
        );
      };

      actions.appendChild(
        restoreButton
      );

    } else {

      const editButton = element(
        "button",
        "small-button",
        "編集"
      );

      editButton.type = "button";

      editButton.onclick = () => {
        openPlayerDialog(player);
      };

      const playerEnabled =
        player.active !== false;

      const activeButton = element(
        "button",
        `small-button${playerEnabled ? " danger-button" : ""}`,
        playerEnabled
          ? "無効化"
          : "有効化"
      );

      activeButton.type = "button";

      activeButton.onclick = () => {
        changePlayerActive(player);
      };

      const deleteButton = element(
        "button",
        "small-button danger-button",
        "削除"
      );

      deleteButton.type = "button";

      deleteButton.onclick = () => {
        changePlayerDeleted(
          player,
          true
        );
      };

      actions.append(
        editButton,
        activeButton,
        deleteButton
      );
    }

    actionCell.appendChild(actions);

    row.append(
      idCell,
      nameCell,
      teamCell,
      statusCell,
      actionCell
    );

    container.appendChild(row);
  });
}

// ========================================
// 全体描画
// ========================================

function render() {
  renderSummary();
  renderTeams();
  renderTeamFilter();
  renderPlayers();
  updateControls();
}

async function refreshMaster() {
  const generation = authGeneration;

  const data = await loadMasterData();

  if (generation !== authGeneration) {
    return;
  }

  teams = data.teams;
  players = data.players;

  ready = true;

  render();
}

// ========================================
// 初期登録
// ========================================

async function initialize() {
  if (!window.confirm(
    "3rd Seasonを基にした初期データを登録しますか？\n登録済みの情報は上書きされません。"
  )) {
    return;
  }

  await execute(async () => {
    const result =
      await initializeMasterData();

    await refreshMaster();

    if (
      !result.teamsCreated &&
      !result.playersCreated
    ) {
      setMessage(
        "master-message",
        "初期データは登録済みです。上書きは行いませんでした。",
        "success"
      );

      return;
    }

    setMessage(
      "master-message",
      `初期登録完了：${getRegisteredTeams().length}チーム・${getRegisteredPlayers().length}選手`,
      "success"
    );
  });
}

// ========================================
// チーム編集
// ========================================

async function openTeamDialog(team = null) {
  if (busy) return;

  await execute(async () => {
    if (isDeletedTeam(team)) {
      throw new Error(
        "削除済みのチームは先に復元してください"
      );
    }

    const isNew = !team;

    const id = isNew
      ? await generateTeamId()
      : team.id;

    const nextOrder =
      Math.max(
        0,
        ...teams.map(
          t => Number(t.order) || 0
        )
      ) + 1;

    $("team-dialog-title").textContent =
      isNew
        ? "チーム追加"
        : "チーム編集";

    teamEditBaseline=team?JSON.parse(JSON.stringify(team)):null;
    $("team-id").value = id;

    $("team-name").value =
      team?.name || "";
    $("team-reading").value = team?.reading || "";

    $("team-color").value =
      team?.color || "#FFC519";

    $("team-color-code").value =
      team?.color || "#FFC519";

    $("team-logo").value =
      team?.logo || "";

    $("team-order").value =
      team?.order || nextOrder;

    $("team-active").checked =
      team?.active !== false;

    setMessage("team-dialog-message");

    $("team-dialog").showModal();

    $("team-name").focus();
  });
}

async function submitTeam(event) {
  event.preventDefault();

  await execute(async () => {
    const id = $("team-id").value;

    if (isDeletedTeam(getTeam(id))) {
      throw new Error(
        "削除済みのチームは先に復元してください"
      );
    }

    const logo =
      $("team-logo").value.trim();

    if (logo) {
      const url = new URL(logo);

      if (url.protocol !== "https:") {
        throw new Error(
          "ロゴURLはHTTPSで指定してください"
        );
      }
    }

    const team = {
      id,
      name: $("team-name").value,
      reading: $("team-reading").value.trim(),
      color: $("team-color-code").value.trim(),
      logo,
      order: Number($("team-order").value),
      active: $("team-active").checked
    };

    if(!sameMaster(await loadTeam(id),teamEditBaseline))throw Error("別の運営画面でチーム情報が変わりました。編集画面を開き直してください");
    await saveTeam(team);

    await refreshMaster();

    $("team-dialog").close();

    setMessage(
      "master-message",
      `${team.name} の情報を保存しました`,
      "success"
    );

  }, "team-dialog-message");
}

// ========================================
// 選手編集
// ========================================

function renderPlayerTeamOptions(
  selected = ""
) {
  const select = $("player-team");

  select.replaceChildren();

  select.appendChild(
    new Option(
      "所属チームを選択",
      ""
    )
  );

  // 削除済みチームは新規所属先から除外

  getRegisteredTeams().forEach(team => {
    const active =
      isTeamActive(team);

    const option = new Option(
      active
        ? team.name
        : `${team.name}（無効）`,
      team.id
    );

    select.appendChild(option);
  });

  // 現在の所属が削除済みなら表示だけ残す

  const currentTeam = getTeam(selected);

  if (isDeletedTeam(currentTeam)) {
    const option = new Option(
      `${currentTeam.name}（削除済み・移籍先を選択してください）`,
      currentTeam.id
    );

    option.disabled = true;

    select.appendChild(option);
  }

  select.value = selected;
}

async function openPlayerDialog(
  player = null
) {
  if (busy) return;

  await execute(async () => {
    if (!getRegisteredTeams().length) {
      throw new Error(
        "先にチームを登録・復元してください"
      );
    }

    if (isDeletedPlayer(player)) {
      throw new Error(
        "削除済みの選手は先に復元してください"
      );
    }

    const isNew = !player;

    const id = isNew
      ? await generatePlayerId()
      : player.id;

    $("player-dialog-title").textContent =
      isNew
        ? "選手追加"
        : "選手編集";

    playerEditBaseline=player?JSON.parse(JSON.stringify(player)):null;
    $("player-image-file").value="";
    $("player-id").value = id;

    $("player-name").value =
      player?.name || "";
    $("player-portrait").value = player?.portraitUrl || "";
    previewPortrait();

    renderPlayerTeamOptions(
      player?.teamId || ""
    );

    $("player-active").checked =
      player?.active !== false;

    setMessage("player-dialog-message");

    $("player-dialog").showModal();

    $("player-name").focus();
  });
}

function previewPortrait(){
  const img=$("player-portrait-preview");
  img.hidden=true;img.removeAttribute("src");
  if(portraitPreviewUrl){URL.revokeObjectURL(portraitPreviewUrl);portraitPreviewUrl=null;}
  const file=$("player-image-file").files[0];if(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)return;portraitPreviewUrl=URL.createObjectURL(file);img.onload=()=>img.hidden=false;img.onerror=()=>img.hidden=true;img.src=portraitPreviewUrl;return;}
  try{
    const u=new URL($("player-portrait").value.trim());
    if(u.protocol!=="https:"||u.username||u.password)return;
    img.onload=()=>img.hidden=false;img.onerror=()=>img.hidden=true;
    img.src=u.href;
  }catch{}
}

async function submitPlayer(event) {
  event.preventDefault();

  await execute(async () => {
    const player = {
      id: $("player-id").value,
      name: $("player-name").value,
      teamId: $("player-team").value,
      portraitUrl: $("player-portrait").value.trim(),
      active: $("player-active").checked
    };

    const current = players.find(
      p => p.id === player.id
    );

    if (isDeletedPlayer(current)) {
      throw new Error(
        "削除済みの選手は先に復元してください"
      );
    }

    const team = getTeam(player.teamId);

    if (!team || isDeletedTeam(team)) {
      throw new Error(
        "所属チームを選択してください。削除済みチームには登録できません"
      );
    }

    if(!sameMaster(await loadPlayer(player.id),playerEditBaseline))throw Error("別の運営画面で選手情報が変わりました。編集画面を開き直してください");
    const file=$("player-image-file").files[0];
    if((file||(player.portraitUrl&&player.portraitUrl!==playerEditBaseline?.portraitUrl))&&!confirm("選手本人（必要に応じて保護者）の公開許可を得た画像ですか？ 公式サイト・OBSで一般公開されます。"))return;
    if(file){
      setMessage("player-dialog-message","画像を圧縮・アップロード中…");
      player.portraitUrl=await uploadPortrait(file,player.id);
    }
    await savePlayer(player);

    await refreshMaster();

    $("player-dialog").close();

    setMessage(
      "master-message",
      `${player.name} の情報を保存しました`,
      "success"
    );

  }, "player-dialog-message");
}

// ========================================
// 有効・無効切り替え
// ========================================

async function changeTeamActive(team) {
  if (busy) return;

  const current = getTeam(team.id);

  if (!current || isDeletedTeam(current)) {
    setMessage(
      "master-message",
      "削除済みのチームは先に復元してください",
      "error"
    );

    return;
  }

  const next =
    !isTeamActive(current);

  const label =
    next ? "有効化" : "無効化";

  const message = next
    ? `${team.name} を有効化しますか？`
    : `${team.name} を無効化しますか？\n所属選手も対局時の選択候補から外れます。`;

  if (!window.confirm(message)) return;

  await execute(async () => {
    await setTeamActive(
      team.id,
      next
    );

    await refreshMaster();

    setMessage(
      "master-message",
      `${team.name} を${label}しました`,
      "success"
    );
  });
}

async function changePlayerActive(player) {
  if (busy) return;

  const current = players.find(
    p => p.id === player.id
  );

  if (!current || isDeletedPlayer(current)) {
    setMessage(
      "master-message",
      "削除済みの選手は先に復元してください",
      "error"
    );

    return;
  }

  const next =
    current.active === false;

  if (
    next &&
    !isTeamActive(getTeam(current.teamId))
  ) {
    setMessage(
      "master-message",
      "所属チームが無効または削除済みです",
      "error"
    );

    return;
  }

  const label =
    next ? "有効化" : "無効化";

  if (!window.confirm(
    `${player.name} を${label}しますか？`
  )) {
    return;
  }

  await execute(async () => {
    await setPlayerActive(
      player.id,
      next
    );

    await refreshMaster();

    setMessage(
      "master-message",
      `${player.name} を${label}しました`,
      "success"
    );
  });
}

// ========================================
// チーム削除・復元
// ========================================

async function changeTeamDeleted(
  team,
  deleted
) {
  if (busy) return;

  const members =
    getRegisteredPlayers().filter(
      player => player.teamId === team.id
    );

  const message = deleted

    ? `${team.name}（${team.id}）を削除しますか？\n所属選手${members.length}人は削除されませんが、対局の選択候補から外れます。\n過去の試合記録は保持されます。`

    : `${team.name}（${team.id}）を復元しますか？\n復元直後は無効状態になります。`;

  if (!window.confirm(message)) {
    return;
  }

  await execute(async () => {
    if (deleted) {
      await deleteTeam(team.id);

    } else {
      await restoreTeam(team.id);
    }

    await refreshMaster();

    setMessage(
      "master-message",

      deleted
        ? `${team.name} を削除しました`
        : `${team.name} を復元しました`,

      "success"
    );
  });
}

// ========================================
// 選手削除・復元
// ========================================

async function changePlayerDeleted(
  player,
  deleted
) {
  if (busy) return;

  const message = deleted

    ? `${player.name}（${player.id}）を削除しますか？\n過去の試合記録は保持されます。`

    : `${player.name}（${player.id}）を復元しますか？\n復元直後は無効状態になります。`;

  if (!window.confirm(message)) {
    return;
  }

  await execute(async () => {
    if (deleted) {
      await deletePlayer(player.id);

    } else {
      await restorePlayer(player.id);
    }

    await refreshMaster();

    setMessage(
      "master-message",

      deleted
        ? `${player.name} を削除しました`
        : `${player.name} を復元しました`,

      "success"
    );
  });
}

// ========================================
// リアルタイム監視
// ========================================

function stopSubscriptions() {
  if (unsubscribeTeams) {
    unsubscribeTeams();
    unsubscribeTeams = null;
  }

  if (unsubscribePlayers) {
    unsubscribePlayers();
    unsubscribePlayers = null;
  }
}

function startSubscriptions() {
  stopSubscriptions();

  const generation = authGeneration;

  const onError = error => {
    if (generation !== authGeneration) {
      return;
    }

    ready = false;

    setMessage(
      "master-message",
      errorMessage(error),
      "error"
    );

    updateControls();
  };

  unsubscribeTeams = subscribeTeams(
    data => {
      if (generation !== authGeneration) {
        return;
      }

      teams = data;

      render();
    },

    onError
  );

  unsubscribePlayers = subscribePlayers(
    data => {
      if (generation !== authGeneration) {
        return;
      }

      players = data;

      render();
    },

    onError
  );
}

// ========================================
// ログイン
// ========================================

async function login(event) {
  event.preventDefault();

  const button = $("login-btn");

  button.disabled = true;

  setMessage("login-message");

  try {
    await signInWithEmailAndPassword(
      auth,
      $("email").value.trim(),
      $("password").value
    );

    $("password").value = "";

  } catch (error) {
    setMessage(
      "login-message",
      errorMessage(error),
      "error"
    );

  } finally {
    button.disabled = false;
  }
}

async function logout() {
  if (busy) return;

  try {
    await signOut(auth);

  } catch (error) {
    setMessage(
      "master-message",
      errorMessage(error),
      "error"
    );
  }
}

// ========================================
// 認証状態
// ========================================

async function handleAuth(user) {
  const generation = ++authGeneration;

  stopSubscriptions();

  ready = false;

  teams = [];
  players = [];

  ["team-dialog", "player-dialog"]
    .forEach(id => {
      if ($(id).open) {
        $(id).close();
      }
    });

  $("login-panel").hidden =
    Boolean(user);

  $("master-panel").hidden =
    !user;

  $("logout-btn").hidden =
    !user;

  setMessage("master-message");

  render();

  if (!user) {
    $("password").value = "";

    return;
  }

  try {
    await refreshMaster();

    if (generation !== authGeneration) {
      return;
    }

    startSubscriptions();

    setMessage(
      "master-message",
      "マスターデータを取得しました",
      "success"
    );

  } catch (error) {
    if (generation !== authGeneration) {
      return;
    }

    ready = false;

    setMessage(
      "master-message",
      errorMessage(error),
      "error"
    );

    updateControls();
  }
}

// ========================================
// イベント登録
// ========================================

function bindEvents() {
  $("login-form").addEventListener(
    "submit",
    login
  );

  $("logout-btn").onclick = logout;

  $("initialize-btn").onclick =
    initialize;

  $("refresh-btn").onclick = () => {
    execute(async () => {
      await refreshMaster();

      startSubscriptions();

      setMessage(
        "master-message",
        "データを再取得しました",
        "success"
      );

    }, "master-message", false);
  };

  $("add-team-btn").onclick = () => {
    openTeamDialog();
  };

  $("add-player-btn").onclick = () => {
    openPlayerDialog();
  };

  $("team-form").addEventListener(
    "submit",
    submitTeam
  );

  $("player-form").addEventListener(
    "submit",
    submitPlayer
  );
  $("player-portrait").addEventListener("input",()=>{$("player-image-file").value="";previewPortrait()});
   $("player-image-file").addEventListener("change",previewPortrait);
   $("player-dialog").addEventListener("close",()=>{if(portraitPreviewUrl){URL.revokeObjectURL(portraitPreviewUrl);portraitPreviewUrl=null;}});
   $("master-recover-lock").onclick=async()=>{if(busy)return;try{requireReady();setBusy(true);const ok=await recoverOperationLock("master");setMessage("master-message",ok?"操作ロックを解除しました":"操作ロックは変更されていません");await refreshMaster();}catch(e){setMessage("master-message",e.message,"error")}finally{setBusy(false)}};

  $("team-cancel-btn").onclick = () => {
    if (!busy) {
      $("team-dialog").close();
    }
  };

  $("player-cancel-btn").onclick = () => {
    if (!busy) {
      $("player-dialog").close();
    }
  };

  ["team-dialog", "player-dialog"]
    .forEach(id => {
      $(id).addEventListener(
        "cancel",

        event => {
          if (busy) {
            event.preventDefault();
          }
        }
      );
    });

  $("team-color").addEventListener(
    "input",

    () => {
      $("team-color-code").value =
        $("team-color").value.toUpperCase();
    }
  );

  $("team-color-code").addEventListener(
    "input",

    () => {
      const color =
        $("team-color-code").value.trim();

      if (/^#[0-9a-fA-F]{6}$/.test(color)) {
        $("team-color").value = color;
      }
    }
  );

  $("team-filter").addEventListener(
    "change",
    renderPlayers
  );

  $("active-filter").addEventListener(
    "change",
    renderPlayers
  );

  $("player-search").addEventListener(
    "input",
    renderPlayers
  );
}

// ========================================
// 初期化
// ========================================

function init() {
  setupDeletedFilters();

  bindEvents();

  updateControls();

  subscribeConnection(value => {
    connected = value;

    renderConnection();
  });

  onAuthStateChanged(
    auth,
    handleAuth
  );
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    init
  );

} else {
  init();
}

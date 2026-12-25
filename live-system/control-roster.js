// HOM.LEAGUE 4th Season
// Control Roster v1.0

import { auth } from "./firebase-config.js";
import { loadMasterData } from "./master-sync.js";

function getActiveRoster(data) {
  const teams = data.teams.filter(
    team => team.active !== false
  );

  const teamIds = new Set(
    teams.map(team => team.id)
  );

  const players = data.players.filter(
    player =>
      player.active !== false &&
      teamIds.has(player.teamId)
  );

  return { teams, players };
}

// ====================
// 選手設定画面
// ====================

export function createRosterFields(container, winds) {
  container.replaceChildren();

  let teams = [];
  let players = [];

  const fields = [];

  const toolbar = document.createElement("div");
  toolbar.style.gridColumn = "1 / -1";

  const refreshButton = document.createElement("button");
  refreshButton.type = "button";
  refreshButton.textContent = "選手マスターを更新";

  const message = document.createElement("p");
  message.setAttribute("role", "status");

  toolbar.append(refreshButton, message);
  container.appendChild(toolbar);

  winds.forEach((wind, i) => {
    const card = document.createElement("div");

    card.className = "setup-player";

    card.innerHTML = `
      <h3>${wind}家</h3>

      <label for="setup-team-${i}">チーム</label>
      <select id="setup-team-${i}"></select>

      <label for="setup-id-${i}">選手</label>
      <select id="setup-id-${i}"></select>
    `;

    container.appendChild(card);

    const team = card.querySelector(
      `#setup-team-${i}`
    );

    const player = card.querySelector(
      `#setup-id-${i}`
    );

    fields.push({ team, player });

    team.onchange = () => {
      player.value = "";
      render();
    };

    player.onchange = render;
  });

  function render() {
    const selectedIds = fields.map(
      field => field.player.value
    );

    fields.forEach((field, index) => {
      const teamId = field.team.value;
      const playerId = field.player.value;

      field.team.replaceChildren(
        new Option("チームを選択", "")
      );

      teams.forEach(team => {
        field.team.add(
          new Option(team.name, team.id)
        );
      });

      field.team.value = teams.some(
        team => team.id === teamId
      ) ? teamId : "";

      field.player.replaceChildren(
        new Option("選手を選択", "")
      );

      players
        .filter(
          player =>
            player.teamId === field.team.value
        )
        .forEach(player => {
          const option = new Option(
            player.name,
            player.id
          );

          option.disabled = selectedIds.some(
            (id, i) =>
              i !== index && id === player.id
          );

          field.player.add(option);
        });

      field.player.value = Array.from(
        field.player.options
      ).some(
        option =>
          option.value === playerId &&
          !option.disabled
      ) ? playerId : "";

      field.team.disabled = teams.length === 0;
      field.player.disabled = !field.team.value;
    });
  }

  // Firebaseからマスターを取得

  async function refresh() {
    const uid = auth.currentUser?.uid;

    if (!uid) {
      message.textContent =
        "ログインしてください";
      return false;
    }

    refreshButton.disabled = true;

    message.textContent =
      "マスターを取得中...";

    try {
      const data = await loadMasterData();

      if (
        auth.currentUser?.uid !== uid ||
        !container.contains(toolbar)
      ) {
        return false;
      }

      const roster = getActiveRoster(data);

      teams = roster.teams;
      players = roster.players;

      render();

      message.textContent =
        `${teams.length}チーム・${players.length}選手`;

      return true;

    } catch (error) {
      message.textContent =
        "取得失敗：" + error.message;

      return false;

    } finally {
      refreshButton.disabled = false;
    }
  }

  refreshButton.onclick = refresh;

  render();

  if (auth.currentUser) {
    refresh();
  } else {
    message.textContent = "ログイン待機中";
  }

  // 登録済みカードから、選手マスターを使って選択欄を復元する。
  async function applySelections(selections) {
    if (!Array.isArray(selections) || selections.length !== 4 ||
        new Set(selections.map(p => p?.id)).size !== 4) {
      throw new Error("登録済みカードの選手情報が不正です");
    }

    if (!await refresh()) {
      throw new Error("選手マスターを取得できませんでした");
    }

    const valid = selections.every(p =>
      teams.some(t => t.id === p.teamId) &&
      players.some(x => x.id === p.id && x.teamId === p.teamId)
    );
    if (!valid) {
      throw new Error("登録済みカードの選手が現在のマスターと一致しません");
    }

    fields.forEach((field, i) => {
      field.team.value = selections[i].teamId;
      field.player.value = "";
    });

    render();

    fields.forEach((field, i) => {
      field.player.value = selections[i].id;
    });

    render();
  }

  return { applySelections };
}

// ====================
// 試合開始時の選手情報取得
// ====================

export async function readRosterPlayers(winds) {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("ログインしてください");
  }

  const selections = winds.map((wind, i) => ({
    teamId: document.getElementById(
      `setup-team-${i}`
    ).value,

    playerId: document.getElementById(
      `setup-id-${i}`
    ).value
  }));

  if (
    selections.some(
      item => !item.teamId || !item.playerId
    )
  ) {
    throw new Error(
      "4人全員のチームと選手を設定してください"
    );
  }

  if (
    new Set(
      selections.map(item => item.playerId)
    ).size !== 4
  ) {
    throw new Error("選手が重複しています");
  }

  // 試合開始直前に最新情報を再取得

  const data = await loadMasterData();

  if (auth.currentUser?.uid !== uid) {
    throw new Error("ログイン状態が変更されました");
  }

  const { teams, players } = getActiveRoster(data);

  return selections.map((selection, i) => {
    const team = teams.find(
      item => item.id === selection.teamId
    );

    const player = players.find(
      item =>
        item.id === selection.playerId &&
        item.teamId === selection.teamId
    );

    if (!team || !player) {
      throw new Error(
        `${winds[i]}家の選手情報が変更されています。マスターを更新してください`
      );
    }

    return {
      id: player.id,
      name: player.name,
      teamId: team.id,
      teamName: team.name,
      teamColor: team.color || "#808080",
      teamLogo: team.logo || "",
      teamReading: team.reading || "",
      teamOrder: Number.isInteger(team.order)?team.order:9999
    };
  });
}

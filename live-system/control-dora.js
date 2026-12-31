// HOM.LEAGUE 4th Season
// Dora Control v1.0

import {
  TILES,
  createTile,
  indicatorToDora
} from "./mahjong-tiles.js?v=147";

import {
  setDoraIndicators
} from "./match-engine.js?v=4";

// ====================
// 共通処理
// ====================

function element(tag, className, text) {

  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  if (text != null) {
    node.textContent = text;
  }

  return node;
}

function indicatorsOf(match) {
  return Object.values(
    match?.doraIndicators || {}
  );
}

// ====================
// ドラ設定パネル作成
// ====================

function ensurePanel() {

  let panel =
    document.getElementById("dora-control-panel");

  if (panel) return panel;

  panel = element("section", "panel");

  panel.id = "dora-control-panel";

  document.querySelector(
    "#match-panel > .round-panel"
  ).after(panel);

  const style = document.createElement("style");

  style.textContent = `

    #dora-control-panel .dora-pairs,
    #dora-control-panel .dora-palette {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    #dora-control-panel .dora-pair {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 7px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
    }

    #dora-control-panel .dora-pair button {
      padding: 4px 9px;
    }

    #dora-control-panel details {
      margin-top: 12px;
    }

    #dora-control-panel summary {
      cursor: pointer;
      color: var(--gold);
      font-weight: 700;
    }

    #dora-control-panel .dora-tile-button {
      display: inline-flex;
      padding: 4px;
      align-items: center;
      justify-content: center;
    }

    #dora-control-panel h3 {
      margin: 10px 0 6px;
      color: var(--muted);
    }

  `;

  document.head.append(style);

  return panel;
}

// ====================
// ドラ設定画面の表示
// ====================

export function renderDoraPanel(match, execute) {

  const panel = ensurePanel();

  panel.hidden =
    !match || match.status !== "playing";

  if (panel.hidden) return;

  const ids = indicatorsOf(match);

  const oldOpen =
    panel.querySelector("details")?.open || false;

  panel.replaceChildren();

  panel.append(
    element("h2", "", "ドラ設定")
  );

  const label = element(
    "p",
    "",
    "ドラ表示牌 → ドラ（" + ids.length + "/5枚）"
  );

  panel.append(label);

  const pairs = element("div", "dora-pairs");

  if (!ids.length) {
    pairs.append(
      element("span", "", "未設定")
    );
  }

  // 登録済みドラの表示

  ids.forEach((id, index) => {

    const pair = element("div", "dora-pair");

    const remove = element("button", "", "×");

    remove.type = "button";

    remove.title = "このドラ表示牌を削除";

    remove.setAttribute(
      "aria-label",
      (index + 1) + "枚目を削除"
    );

    remove.onclick = () => execute(draft =>

      setDoraIndicators(
        draft,

        indicatorsOf(draft).filter(
          (_, i) => i !== index
        )
      ),{kind:"dora"}

    );

    pair.append(

      createTile(id, 34),

      element("span", "", "→"),

      createTile(
        indicatorToDora(id),
        42
      ),

      remove

    );

    pairs.append(pair);

  });

  panel.append(pairs);

  // 牌選択ボタン

  const picker = element("details");

  picker.open =
    oldOpen || ids.length === 0;

  picker.append(
    element(
      "summary",
      "",
      "ドラ表示牌を追加"
    )
  );

  [
    ["m", "萬子"],
    ["p", "筒子"],
    ["s", "索子"],
    ["z", "字牌"]

  ].forEach(([suit, name]) => {

    picker.append(
      element("h3", "", name)
    );

    const row = element(
      "div",
      "dora-palette"
    );

    TILES.filter(
      tile => tile.suit === suit

    ).forEach(tile => {

      const btn = element(
        "button",
        "dora-tile-button"
      );

      btn.type = "button";
      btn.title = tile.name;

      btn.setAttribute(
        "aria-label",
        tile.name + "を追加"
      );

      btn.disabled =
        ids.length >= 5 ||

        ids.filter(
          id => id === tile.id
        ).length >= 4;

      btn.append(
        createTile(tile.id, 42)
      );

      btn.onclick = () => execute(draft =>

        setDoraIndicators(
          draft,

          [
            ...indicatorsOf(draft),
            tile.id
          ]
        ),{kind:"dora"}

      );

      row.append(btn);

    });

    picker.append(row);

  });

  panel.append(picker);

}


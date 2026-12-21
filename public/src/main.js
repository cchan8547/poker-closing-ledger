const STORAGE_KEY = "poker-ledger-calculator-v1";

const elements = {
  playerList: document.querySelector("#player-list"),
  addPlayer: document.querySelector("#add-player-button"),
  newGame: document.querySelector("#new-game-button"),
  newGameDialog: document.querySelector("#new-game-dialog"),
  confirmNewGame: document.querySelector("#confirm-new-game"),
  gameDate: document.querySelector("#game-date"),
  baseChips: document.querySelector("#base-chips"),
  cashPerBuyin: document.querySelector("#cash-per-buyin"),
  saveStatus: document.querySelector("#save-status"),
  playerCount: document.querySelector("#player-count"),
  rateNote: document.querySelector("#rate-note"),
  footerRate: document.querySelector("#footer-rate"),
  balanceLabel: document.querySelector("#balance-label"),
  balanceValue: document.querySelector("#balance-value"),
  totalBuyins: document.querySelector("#total-buyins"),
  totalInvested: document.querySelector("#total-invested"),
  totalFinal: document.querySelector("#total-final"),
  totalInitial: document.querySelector("#total-initial"),
  totalDifference: document.querySelector("#total-difference"),
  differenceNote: document.querySelector("#difference-note"),
  settlement: document.querySelector("#settlement-panel"),
  copy: document.querySelector("#copy-button"),
  toast: document.querySelector("#toast"),
};

function localDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function defaultState() {
  const players = [
    ["Herman", 2, 5750],
    ["Wai", 0, 2380],
    ["Benson", 4, 4600],
    ["康", 3, 2500],
    ["Ivan", 6, 0],
    ["Kelvin", 0, 1100],
    ["Wado", 2, 12000],
    ["Hei", 4, 640],
  ];
  return {
    date: localDate(),
    baseChips: 1000,
    cashPerBuyin: 100,
    players: players.map(([name, addons, finalChips]) => ({ id: createId(), name, addons, finalChips })),
  };
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.players)) return defaultState();
    return {
      date: typeof saved.date === "string" ? saved.date : localDate(),
      baseChips: Math.max(0, finiteNumber(saved.baseChips, 1000)),
      cashPerBuyin: Math.max(0, finiteNumber(saved.cashPerBuyin, 100)),
      players: saved.players.map((player, index) => ({
        id: typeof player.id === "string" ? player.id : createId(),
        name: typeof player.name === "string" ? player.name : `Player ${index + 1}`,
        addons: Math.max(0, Math.floor(finiteNumber(player.addons))),
        finalChips: Math.max(0, finiteNumber(player.finalChips)),
      })),
    };
  } catch {
    return defaultState();
  }
}

let state = loadState();
let toastTimer;
let lastCalculations = [];

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const moneyNumber = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatNumber(value) {
  return wholeNumber.format(value);
}

function centsFromMoney(value) {
  return Math.round(finiteNumber(value) * 100);
}

function formatMoney(cents, withSign = false) {
  const rounded = Math.round(cents);
  const absolute = Math.abs(rounded);
  const dollars = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  const amount = remainder
    ? `${wholeNumber.format(dollars)}.${String(remainder).padStart(2, "0")}`
    : wholeNumber.format(dollars);
  if (rounded > 0 && withSign) return `+HK$${amount}`;
  if (rounded < 0) return `−HK$${amount}`;
  return `HK$${amount}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[character]);
}

function playerName(player, index) {
  return player.name.trim() || `Player ${index + 1}`;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    elements.saveStatus.textContent = "已自動儲存";
  } catch {
    elements.saveStatus.textContent = "未能儲存";
  }
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 2400);
}

function playerRow(player, index) {
  const row = document.createElement("li");
  row.className = "player-row";
  row.dataset.id = player.id;
  row.innerHTML = `
    <div class="player-identity">
      <span class="player-index">${String(index + 1).padStart(2, "0")}</span>
      <input class="name-input" type="text" maxlength="40" aria-label="玩家 ${index + 1} 名稱" placeholder="玩家名稱">
    </div>
    <div class="player-field player-addons">
      <label>Add-on 次數</label>
      <div class="stepper">
        <button type="button" data-action="decrease" aria-label="減少玩家 ${index + 1} Add-on">−</button>
        <input class="addon-input" type="number" min="0" step="1" inputmode="numeric" aria-label="玩家 ${index + 1} Add-on 次數">
        <button type="button" data-action="increase" aria-label="增加玩家 ${index + 1} Add-on">+</button>
      </div>
    </div>
    <div class="player-field player-final">
      <label>最終籌碼</label>
      <input class="final-input" type="number" min="0" step="10" inputmode="decimal" aria-label="玩家 ${index + 1} 最終籌碼">
    </div>
    <div class="player-meta">
      <span><strong class="meta-buyins"></strong> 次買入</span>
      <span>初始 <strong class="meta-initial"></strong></span>
      <span>投入 <strong class="meta-invested"></strong></span>
      <span>籌碼 <strong class="meta-chip-pnl"></strong></span>
    </div>
    <div class="player-pnl"><span class="pnl-value"></span><small class="pnl-label"></small></div>
    <button class="remove-player" type="button" data-action="remove" aria-label="刪除玩家 ${index + 1}">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
    </button>`;
  row.querySelector(".name-input").value = player.name;
  row.querySelector(".addon-input").value = player.addons;
  row.querySelector(".final-input").value = player.finalChips;
  return row;
}

function renderPlayers(focusNewest = false) {
  elements.playerList.replaceChildren();
  if (!state.players.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "未有任何玩家。撳上面「加玩家」開始。";
    elements.playerList.append(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  state.players.forEach((player, index) => fragment.append(playerRow(player, index)));
  elements.playerList.append(fragment);
  if (focusNewest) {
    requestAnimationFrame(() => {
      const input = elements.playerList.lastElementChild?.querySelector(".name-input");
      input?.focus();
      input?.select();
    });
  }
}

function calculatePlayer(player, index) {
  const buyins = player.addons + 1;
  const initialChips = buyins * state.baseChips;
  const chipPnl = player.finalChips - initialChips;
  const investedCents = buyins * centsFromMoney(state.cashPerBuyin);
  const cashCents = state.baseChips > 0
    ? Math.round(chipPnl * centsFromMoney(state.cashPerBuyin) / state.baseChips)
    : 0;
  return {
    id: player.id,
    name: playerName(player, index),
    buyins,
    initialChips,
    finalChips: player.finalChips,
    investedCents,
    chipPnl,
    cashCents,
  };
}

function setTone(element, value, warningForAnyDifference = false) {
  element.classList.remove("positive", "negative", "neutral");
  if (warningForAnyDifference && value !== 0) element.classList.add("negative");
  else element.classList.add(value > 0 ? "positive" : value < 0 ? "negative" : "neutral");
}

function signedNumber(value) {
  if (value > 0) return `+${formatNumber(value)}`;
  if (value < 0) return `−${formatNumber(Math.abs(value))}`;
  return "0";
}

function balanceCheckHtml(totals) {
  return `
    <div class="balance-check">
      <span>總初始 <strong>${formatNumber(totals.initialChips)}</strong></span>
      <span>總最終 <strong>${formatNumber(totals.finalChips)}</strong></span>
      <span>總投入 <strong>${formatMoney(totals.investedCents)}</strong></span>
    </div>`;
}

function buildTransfers(calculations) {
  const debtors = calculations
    .filter((player) => player.cashCents < 0)
    .map((player) => ({ name: player.name, amount: -player.cashCents }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = calculations
    .filter((player) => player.cashCents > 0)
    .map((player) => ({ name: player.name, amount: player.cashCents }))
    .sort((a, b) => b.amount - a.amount);
  const transfers = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > 0) transfers.push({ from: debtor.name, to: creditor.name, cents: amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount === 0) debtorIndex += 1;
    if (creditor.amount === 0) creditorIndex += 1;
  }
  return transfers;
}

function renderSettlement(calculations, totals) {
  if (!state.players.length) {
    elements.settlement.innerHTML = `
      <div class="settlement-overview">
        <div class="settlement-status"><div><h3>未有任何玩家</h3><p>加返玩家，再輸入 Add-on 同最終籌碼。</p></div></div>
      </div>`;
    return;
  }
  if (state.baseChips <= 0) {
    elements.settlement.innerHTML = `
      <div class="settlement-overview">
        <div class="settlement-status"><div><h3>先完成每局設定</h3><p>每次買入籌碼需要大過 0，先可以計算現金盈虧。</p></div></div>
      </div>`;
    return;
  }

  const balanced = totals.chipDifference === 0 && totals.cashCents === 0;
  if (!balanced) {
    const direction = totals.chipDifference > 0 ? "多咗" : "少咗";
    const chipText = totals.chipDifference === 0
      ? "籌碼已經相同，但現金有四捨五入差額。"
      : `最終籌碼比初始籌碼${direction} ${formatNumber(Math.abs(totals.chipDifference))}。`;
    const statusAmount = totals.chipDifference !== 0
      ? `${signedNumber(totals.chipDifference)} 籌碼`
      : formatMoney(totals.cashCents, true);
    elements.settlement.innerHTML = `
      <div class="settlement-overview">
        <div class="settlement-status">
          <div>
            <h3>全枱仲未平數</h3>
            <p>${chipText} 請檢查 Add-on 次數同最終籌碼；平數後會自動列出邊個畀邊個。</p>
          </div>
          <strong class="status-number negative">${statusAmount}</strong>
        </div>
        ${balanceCheckHtml(totals)}
      </div>`;
    return;
  }

  const transfers = buildTransfers(calculations);
  const transferHtml = transfers.length
    ? `<div class="transfers"><h3>建議找數</h3>${transfers.map((transfer) => `
        <div class="transfer-row">
          <span>${escapeHtml(transfer.from)}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-5-5 5 5-5 5"/></svg>
          <span class="to">${escapeHtml(transfer.to)}</span>
          <strong class="amount">${formatMoney(transfer.cents)}</strong>
        </div>`).join("")}</div>
       <p class="settlement-footnote">按每位玩家嘅淨現金盈虧自動配對；實際支付前請全枱確認。</p>`
    : `<div class="transfers"><h3>全部打和，唔使找數。</h3></div>`;

  elements.settlement.innerHTML = `
    <div class="settlement-overview">
      <div class="settlement-status">
        <div><h3>已平數，可以找數</h3><p>總最終籌碼同總初始籌碼一致，以下係按現時輸入計出嘅現金結算。</p></div>
        <strong class="status-number positive">HK$0</strong>
      </div>
      ${balanceCheckHtml(totals)}
    </div>
    ${transferHtml}`;
}

function updateAll() {
  const calculations = state.players.map(calculatePlayer);
  const totals = calculations.reduce((sum, player) => ({
    buyins: sum.buyins + player.buyins,
    initialChips: sum.initialChips + player.initialChips,
    finalChips: sum.finalChips + player.finalChips,
    investedCents: sum.investedCents + player.investedCents,
    chipDifference: sum.chipDifference + player.chipPnl,
    cashCents: sum.cashCents + player.cashCents,
  }), { buyins: 0, initialChips: 0, finalChips: 0, investedCents: 0, chipDifference: 0, cashCents: 0 });

  const validSetup = state.baseChips > 0 && state.players.length > 0;
  const balanced = validSetup && totals.chipDifference === 0 && totals.cashCents === 0;
  elements.playerCount.textContent = `${state.players.length} 位玩家`;
  elements.rateNote.textContent = state.baseChips > 0
    ? `${formatNumber(state.baseChips)} 籌碼＝${formatMoney(centsFromMoney(state.cashPerBuyin))}；Add-on 按同樣籌碼及金額計算。`
    : "每次買入籌碼需要大過 0。";
  elements.footerRate.textContent = `${formatNumber(state.baseChips)} chips = ${formatMoney(centsFromMoney(state.cashPerBuyin))}`;
  elements.baseChips.setAttribute("aria-invalid", String(state.baseChips <= 0));

  const rows = new Map([...elements.playerList.querySelectorAll(".player-row")].map((row) => [row.dataset.id, row]));
  calculations.forEach((player) => {
    const row = rows.get(player.id);
    if (!row) return;
    row.querySelector(".meta-buyins").textContent = formatNumber(player.buyins);
    row.querySelector(".meta-initial").textContent = formatNumber(player.initialChips);
    row.querySelector(".meta-invested").textContent = formatMoney(player.investedCents);
    const chipPnl = row.querySelector(".meta-chip-pnl");
    chipPnl.textContent = signedNumber(player.chipPnl);
    setTone(chipPnl, player.chipPnl);
    const pnl = row.querySelector(".player-pnl");
    setTone(pnl, player.cashCents);
    row.querySelector(".pnl-value").textContent = formatMoney(player.cashCents, true);
    row.querySelector(".pnl-label").textContent = player.cashCents > 0 ? "應收" : player.cashCents < 0 ? "應畀" : "打和";
  });

  elements.totalBuyins.textContent = formatNumber(totals.buyins);
  elements.totalInvested.textContent = formatMoney(totals.investedCents);
  elements.totalFinal.textContent = formatNumber(totals.finalChips);
  elements.totalInitial.textContent = `初始 ${formatNumber(totals.initialChips)}`;
  elements.totalDifference.textContent = signedNumber(totals.chipDifference);
  elements.differenceNote.textContent = balanced ? "已平數" : "需要核對";
  setTone(elements.totalDifference, totals.chipDifference, true);

  if (balanced) {
    elements.balanceLabel.textContent = "全枱已平數";
    elements.balanceValue.textContent = "HK$0";
    setTone(elements.balanceValue, 1);
  } else if (validSetup) {
    elements.balanceLabel.textContent = "賬面差額";
    elements.balanceValue.textContent = state.cashPerBuyin > 0
      ? formatMoney(totals.cashCents, true)
      : `${signedNumber(totals.chipDifference)} 籌碼`;
    setTone(elements.balanceValue, totals.cashCents, true);
  } else {
    elements.balanceLabel.textContent = "等待輸入";
    elements.balanceValue.textContent = "—";
    setTone(elements.balanceValue, 0);
  }

  elements.copy.disabled = !validSetup;
  lastCalculations = calculations;
  renderSettlement(calculations, totals);
}

function copyText() {
  const calculations = lastCalculations;
  const totals = calculations.reduce((sum, player) => ({
    buyins: sum.buyins + player.buyins,
    initialChips: sum.initialChips + player.initialChips,
    finalChips: sum.finalChips + player.finalChips,
    chipDifference: sum.chipDifference + player.chipPnl,
    cashCents: sum.cashCents + player.cashCents,
  }), { buyins: 0, initialChips: 0, finalChips: 0, chipDifference: 0, cashCents: 0 });
  const balanced = totals.chipDifference === 0 && totals.cashCents === 0;
  const lines = [
    `Poker 結算${state.date ? ` · ${state.date}` : ""}`,
    `每次買入：${formatNumber(state.baseChips)} 籌碼 / ${formatMoney(centsFromMoney(state.cashPerBuyin))}`,
    "",
    ...calculations.map((player) => {
      const result = player.cashCents > 0
        ? `應收 ${formatMoney(player.cashCents)}`
        : player.cashCents < 0 ? `應畀 ${formatMoney(-player.cashCents)}` : "打和";
      return `${player.name}｜買入 ${player.buyins} 次｜初始 ${formatNumber(player.initialChips)}｜最終 ${formatNumber(player.finalChips)}｜${result}`;
    }),
    "",
    `總買入：${totals.buyins} 次｜總初始：${formatNumber(totals.initialChips)}｜總最終：${formatNumber(totals.finalChips)}`,
  ];
  if (balanced) {
    lines.push("狀態：已平數");
    const transfers = buildTransfers(calculations);
    if (transfers.length) {
      lines.push("", "建議找數：");
      transfers.forEach((transfer) => lines.push(`${transfer.from} → ${transfer.to}：${formatMoney(transfer.cents)}`));
    } else {
      lines.push("全部打和，唔使找數。");
    }
  } else {
    lines.push(`狀態：未平數｜籌碼差 ${signedNumber(totals.chipDifference)}｜現金差 ${formatMoney(totals.cashCents, true)}`);
  }
  return lines.join("\n");
}

async function copySettlement() {
  const text = copyText();
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) throw new Error("Copy command failed");
    }
    showToast("已複製完整結算");
  } catch {
    showToast("複製失敗，請再試一次");
  }
}

function findPlayer(target) {
  const row = target.closest(".player-row");
  if (!row) return {};
  const index = state.players.findIndex((player) => player.id === row.dataset.id);
  return { row, index, player: state.players[index] };
}

elements.playerList.addEventListener("input", (event) => {
  const input = event.target;
  const { index, player } = findPlayer(input);
  if (!player) return;
  if (input.classList.contains("name-input")) player.name = input.value;
  if (input.classList.contains("addon-input")) player.addons = Math.max(0, Math.floor(finiteNumber(input.value)));
  if (input.classList.contains("final-input")) player.finalChips = Math.max(0, finiteNumber(input.value));
  state.players[index] = player;
  updateAll();
  saveState();
});

elements.playerList.addEventListener("focusout", (event) => {
  const input = event.target;
  const { player } = findPlayer(input);
  if (!player) return;
  if (input.classList.contains("addon-input")) input.value = player.addons;
  if (input.classList.contains("final-input")) input.value = player.finalChips;
});

elements.playerList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { index, row, player } = findPlayer(button);
  if (!player) return;
  const action = button.dataset.action;
  if (action === "increase" || action === "decrease") {
    const change = action === "increase" ? 1 : -1;
    player.addons = Math.max(0, player.addons + change);
    row.querySelector(".addon-input").value = player.addons;
    updateAll();
    saveState();
  }
  if (action === "remove") {
    const name = playerName(player, index);
    if (!window.confirm(`刪除 ${name}？`)) return;
    state.players.splice(index, 1);
    renderPlayers();
    updateAll();
    saveState();
    showToast(`已刪除 ${name}`);
  }
});

elements.addPlayer.addEventListener("click", () => {
  state.players.push({ id: createId(), name: `Player ${state.players.length + 1}`, addons: 0, finalChips: 0 });
  renderPlayers(true);
  updateAll();
  saveState();
});

elements.gameDate.addEventListener("input", () => {
  state.date = elements.gameDate.value;
  saveState();
});

elements.baseChips.addEventListener("input", () => {
  state.baseChips = Math.max(0, finiteNumber(elements.baseChips.value));
  updateAll();
  saveState();
});

elements.cashPerBuyin.addEventListener("input", () => {
  state.cashPerBuyin = Math.max(0, finiteNumber(elements.cashPerBuyin.value));
  updateAll();
  saveState();
});

elements.baseChips.addEventListener("focusout", () => { elements.baseChips.value = state.baseChips; });
elements.cashPerBuyin.addEventListener("focusout", () => { elements.cashPerBuyin.value = state.cashPerBuyin; });

elements.newGame.addEventListener("click", () => elements.newGameDialog.showModal());
elements.confirmNewGame.addEventListener("click", () => {
  state.date = localDate();
  state.players.forEach((player) => {
    player.addons = 0;
    player.finalChips = 0;
  });
  elements.gameDate.value = state.date;
  renderPlayers();
  updateAll();
  saveState();
  showToast("新一局已開始，玩家同買入設定已保留");
});

elements.newGameDialog.addEventListener("click", (event) => {
  if (event.target !== elements.newGameDialog) return;
  const rect = elements.newGameDialog.getBoundingClientRect();
  const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  if (outside) elements.newGameDialog.close("cancel");
});

elements.copy.addEventListener("click", copySettlement);

elements.gameDate.value = state.date;
elements.baseChips.value = state.baseChips;
elements.cashPerBuyin.value = state.cashPerBuyin;
renderPlayers();
updateAll();

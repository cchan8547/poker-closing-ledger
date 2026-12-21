import { calculateSettlement, uniqueDisplayNames } from "./core.mjs";

const STORAGE_KEY = "poker-ledger-calculator-v3";
const $ = (selector) => document.querySelector(selector);
const elements = {
  playerList: $("#player-list"), addPlayer: $("#add-player-button"), quickNames: $("#quick-names"),
  newGame: $("#new-game-button"), newGameDialog: $("#new-game-dialog"),
  history: $("#history-button"), historyDialog: $("#history-dialog"), historyContent: $("#history-content"),
  gameDate: $("#game-date"), baseChips: $("#base-chips"), cashPerBuyin: $("#cash-per-buyin"),
  roundingUnit: $("#rounding-unit"), currency: $("#currency"), currencyPrefix: $("#currency-prefix"),
  saveStatus: $("#save-status"), playerCount: $("#player-count"), rateNote: $("#rate-note"), footerRate: $("#footer-rate"),
  balanceLabel: $("#balance-label"), balanceValue: $("#balance-value"), totalPot: $("#total-pot"),
  totalFinal: $("#total-final"), totalInitial: $("#total-initial"), totalDifference: $("#total-difference"),
  differenceNote: $("#difference-note"), fillProgress: $("#fill-progress"), tableRemaining: $("#table-remaining"),
  settlement: $("#settlement-panel"), copy: $("#copy-button"), share: $("#share-button"), saveHistory: $("#save-history-button"),
  stickyPot: $("#sticky-pot"), stickyProgress: $("#sticky-progress"), toast: $("#toast"),
  expenseForm: $("#expense-form"), expensePayer: $("#expense-payer"), expenseSplit: $("#expense-split"),
  expenseParticipants: $("#expense-participants"), participantOptions: $("#participant-options"),
  expenseList: $("#expense-list"), expenseTotal: $("#expense-total"),
  settingsDialog: $("#settings-dialog"), customDialog: $("#custom-buyin-dialog"),
  customChips: $("#custom-chips"), customCash: $("#custom-cash"),
  chipDialog: $("#chip-dialog"), chipCounts: $("#chip-counts"), chipDenoms: $("#chip-denoms"), chipTotal: $("#chip-total"),
};

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function createId() {
  return globalThis.crypto?.randomUUID ? crypto.randomUUID() : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function defaultState() {
  return {
    date: localDate(), baseChips: 1000, baseCashCents: 10000, roundingUnit: 100, currency: "HK$",
    players: [], nextPlayerNumber: 1, discrepancy: { mode: "none", playerId: null }, expenses: [],
    paidTransfers: {}, quickNames: [], history: [], chipDenoms: [1, 5, 10, 25, 100, 500, 1000], currentHistoryId: null,
  };
}
function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function loadState() {
  const fallback = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.players)) return fallback;
    return {
      ...fallback, ...saved,
      baseChips: Math.max(0, number(saved.baseChips, 1000)),
      baseCashCents: Math.max(0, number(saved.baseCashCents, 10000)),
      roundingUnit: [1, 100, 500, 1000].includes(saved.roundingUnit) ? saved.roundingUnit : 100,
      players: saved.players.map((player, index) => ({
        id: typeof player.id === "string" ? player.id : createId(),
        name: typeof player.name === "string" ? player.name : `玩家 ${index + 1}`,
        buyins: Array.isArray(player.buyins) ? player.buyins.map((buyin) => ({
          id: typeof buyin.id === "string" ? buyin.id : createId(), hands: Math.max(0, number(buyin.hands)),
          chips: Math.max(0, number(buyin.chips)), cashCents: Math.max(0, number(buyin.cashCents)),
        })) : [],
        finalChips: player.finalChips === null || player.finalChips === "" ? null : Math.max(0, number(player.finalChips)),
        locked: Boolean(player.locked), chipCounts: player.chipCounts && typeof player.chipCounts === "object" ? player.chipCounts : {},
      })),
      nextPlayerNumber: Math.max(1, Math.floor(number(saved.nextPlayerNumber, saved.players.length + 1))),
      discrepancy: saved.discrepancy || { mode: "none", playerId: null },
      expenses: Array.isArray(saved.expenses) ? saved.expenses : [],
      paidTransfers: saved.paidTransfers && typeof saved.paidTransfers === "object" ? saved.paidTransfers : {},
      quickNames: Array.isArray(saved.quickNames) ? [...new Set(saved.quickNames.filter((name) => typeof name === "string" && name.trim()))] : [],
      history: Array.isArray(saved.history) ? saved.history : [],
      chipDenoms: Array.isArray(saved.chipDenoms) && saved.chipDenoms.length ? saved.chipDenoms : fallback.chipDenoms,
    };
  } catch { return fallback; }
}

let state = loadState();
let calculation = calculateSettlement(state);
let pendingSettings = null;
let activeCustomPlayerId = null;
let activeChipPlayerId = null;
let activeChipCounts = {};
let toastTimer;
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const handFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function formatNumber(value) { return numberFormat.format(number(value)); }
function formatHands(value) { return handFormat.format(number(value)); }
function formatMoney(cents, withSign = false, currency = state.currency) {
  const rounded = Math.round(number(cents));
  const absolute = Math.abs(rounded);
  const amount = `${Math.floor(absolute / 100) ? numberFormat.format(Math.floor(absolute / 100)) : "0"}${absolute % 100 ? `.${String(absolute % 100).padStart(2, "0")}` : ""}`;
  const result = `${currency}${amount}`;
  return rounded > 0 && withSign ? `+${result}` : rounded < 0 ? `−${result}` : result;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); elements.saveStatus.textContent = "已自動儲存"; }
  catch { elements.saveStatus.textContent = "未能儲存"; }
}
function showToast(message) {
  clearTimeout(toastTimer); elements.toast.textContent = message; elements.toast.classList.add("visible");
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 2400);
}
function setTone(element, value, warning = false) {
  element.classList.remove("positive", "negative", "neutral");
  element.classList.add(warning && value !== 0 ? "negative" : value > 0 ? "positive" : value < 0 ? "negative" : "neutral");
}
function currentBuyin(hands = 1) {
  return { id: createId(), hands, chips: Math.round(state.baseChips * hands), cashCents: Math.round(state.baseCashCents * hands) };
}
function createPlayer(name) {
  const number = state.nextPlayerNumber++;
  return { id: createId(), name: name || `玩家 ${number}`, buyins: [currentBuyin(1)], finalChips: null, locked: false, chipCounts: {} };
}
function commit({ financial = true, structure = false } = {}) {
  if (financial) state.paidTransfers = {};
  saveState();
  if (structure) {
    renderPlayers(); renderQuickNames(); renderExpenseForm();
  }
  updateAll();
}

function playerRow(player, index) {
  const row = document.createElement("li");
  row.className = "player-row"; row.dataset.id = player.id;
  row.innerHTML = `
    <div class="player-identity">
      <span class="player-index">${String(index + 1).padStart(2, "0")}</span>
      <input class="name-input" type="text" maxlength="40" aria-label="玩家 ${index + 1} 名稱" placeholder="玩家名稱">
      <span class="duplicate-warning" hidden></span>
    </div>
    <div class="player-field player-buyins">
      <label>買入</label>
      <div class="buyin-buttons">
        <button class="buyin-minus" type="button" data-action="buyin-minus" aria-label="刪除最後一手買入">−</button>
        <button type="button" data-action="buyin-one">＋1 手</button>
        <button type="button" data-action="buyin-half">＋0.5 手</button>
        <button type="button" data-action="custom-buyin">自訂</button>
      </div>
      <div class="buyin-summary"></div>
    </div>
    <div class="player-field player-final">
      <label>最終籌碼</label>
      <input class="final-input" type="number" min="0" step="any" inputmode="decimal" placeholder="未輸入" aria-label="玩家 ${index + 1} 最終籌碼">
      <div class="final-actions"><button type="button" data-action="bust">輸光 0 碼</button><button type="button" data-action="chip-count">點碼</button></div>
    </div>
    <div class="player-meta"><span>初始 <strong class="meta-initial"></strong></span><span>投入 <strong class="meta-invested"></strong></span><span>籌碼 <strong class="meta-chip-pnl"></strong></span></div>
    <div class="player-pnl"><span class="pnl-value"></span><small class="pnl-label"></small></div>
    <div class="player-actions"><button class="lock-player" type="button" data-action="lock">鎖定離場</button><button class="remove-player" type="button" data-action="remove">刪除</button></div>`;
  row.querySelector(".name-input").value = player.name;
  const finalInput = row.querySelector(".final-input");
  finalInput.value = player.finalChips === null ? "" : player.finalChips;
  finalInput.readOnly = player.locked;
  return row;
}

function renderPlayers(focusNewest = false) {
  elements.playerList.replaceChildren();
  if (!state.players.length) {
    const empty = document.createElement("li"); empty.className = "empty-state";
    empty.innerHTML = `<strong class="empty-title">未有任何玩家</strong><span class="empty-copy">由第一位玩家開始，再逐一輸入買入同最終籌碼。</span><button class="button button-secondary" type="button" data-action="add-player">加第一位玩家</button>`;
    elements.playerList.append(empty); return;
  }
  const fragment = document.createDocumentFragment();
  state.players.forEach((player, index) => fragment.append(playerRow(player, index)));
  elements.playerList.append(fragment);
  if (focusNewest) requestAnimationFrame(() => {
    const input = elements.playerList.lastElementChild?.querySelector(".name-input"); input?.focus(); input?.select();
  });
}

function renderQuickNames() {
  if (!state.quickNames.length) { elements.quickNames.replaceChildren(); return; }
  elements.quickNames.innerHTML = `<span class="quick-names-label">常用牌友</span>${state.quickNames.map((name) => `
    <span class="quick-name"><button type="button" data-quick-add="${escapeHtml(name)}">${escapeHtml(name)}</button><button class="quick-remove" type="button" data-quick-remove="${escapeHtml(name)}" aria-label="刪除常用牌友 ${escapeHtml(name)}">×</button></span>`).join("")}`;
}

function renderExpenseForm() {
  const previousPayer = elements.expensePayer.value;
  const names = uniqueDisplayNames(state.players);
  elements.expensePayer.innerHTML = names.length
    ? names.map((player) => `<option value="${player.id}">${escapeHtml(player.name)}</option>`).join("")
    : `<option value="">請先加玩家</option>`;
  elements.expensePayer.value = names.some((player) => player.id === previousPayer) ? previousPayer : names[0]?.id || "";
  elements.participantOptions.innerHTML = names.map((player) => `
    <label class="participant-option"><input type="checkbox" value="${player.id}" checked>${escapeHtml(player.name)}</label>`).join("");
  elements.expenseParticipants.hidden = elements.expenseSplit.value === "winners";
}

function renderExpenses() {
  const rows = calculation.rows;
  const total = state.expenses.reduce((sum, expense) => sum + number(expense.amountCents), 0);
  elements.expenseTotal.textContent = total ? `合計 ${formatMoney(total)}` : "未加公數";
  elements.expenseList.innerHTML = state.expenses.map((expense) => {
    const payer = rows.find((row) => row.id === expense.payerId)?.name || "未命名玩家";
    const split = expense.splitMode === "winners" ? "按贏錢比例" : `${expense.participantIds?.length || 0} 人平分`;
    return `<div class="expense-item"><span><strong>${escapeHtml(expense.title)}</strong><small>${escapeHtml(payer)} 墊支 · ${split}</small></span><strong class="numbers">${formatMoney(expense.amountCents)}</strong><button class="remove-expense" type="button" data-remove-expense="${expense.id}" aria-label="刪除 ${escapeHtml(expense.title)}">×</button></div>`;
  }).join("");
}

function syncSettings() {
  elements.gameDate.value = state.date;
  elements.baseChips.value = state.baseChips;
  elements.cashPerBuyin.value = state.baseCashCents / 100;
  elements.roundingUnit.value = state.roundingUnit;
  elements.currency.value = state.currency;
  elements.currencyPrefix.textContent = state.currency;
  document.querySelectorAll(".custom-currency").forEach((node) => { node.textContent = state.currency; });
}

function balanceCheckHtml() {
  return `<div class="balance-check"><span>總初始 <strong>${formatNumber(calculation.totalInitialChips)}</strong></span><span>已點最終 <strong>${formatNumber(calculation.totalFinalChips)}</strong></span><span>總彩池 <strong>${formatMoney(calculation.totalPotCents)}</strong></span></div>`;
}

function discrepancyLabel() {
  if (!calculation.needsDiscrepancy) return "";
  const labels = { equal: "全場平均攤分差額", winners: "按贏家比例攤分差額", player: "指定玩家承擔差額" };
  const mode = state.discrepancy.mode;
  if (mode === "player") {
    const name = calculation.rows.find((row) => row.id === state.discrepancy.playerId)?.name || "未選玩家";
    return `${labels.player}：${name}`;
  }
  return labels[mode] || "尚未處理差額";
}

function transferKey(transfer, index) {
  return `${transfer.fromId}:${transfer.toId}:${transfer.cents}:${index}`;
}

function renderNetList() {
  return `<div class="net-list">${calculation.rows.map((row) => `
    <div class="net-row"><span>${escapeHtml(row.name)}${row.duplicate ? "（同名已編號）" : ""}</span><strong class="numbers ${row.gameCents > 0 ? "positive" : row.gameCents < 0 ? "negative" : ""}">牌局 ${formatMoney(row.gameCents, true)}</strong><span>連公數淨額 <strong class="numbers">${formatMoney(row.netCents, true)}</strong></span></div>`).join("")}</div>`;
}

function renderTransfers() {
  if (!calculation.transfers.length) return `<div class="transfers"><h3>全部打和，唔使找數。</h3></div>`;
  const title = calculation.canSettle ? "最終過數清單" : "臨時過數預覽（未確認差額處理）";
  return `<div class="transfers"><h3>${title}</h3>${calculation.transfers.map((transfer, index) => {
    const key = transferKey(transfer, index);
    const paid = Boolean(state.paidTransfers[key]);
    return `<div class="transfer-row ${paid ? "paid" : ""}">
      <label class="paid-check"><input type="checkbox" data-paid-key="${key}" ${paid ? "checked" : ""} ${calculation.canSettle ? "" : "disabled"}>已找數</label>
      <span class="from">${escapeHtml(transfer.from)}</span><span class="transfer-arrow" aria-hidden="true">→</span><span class="to">${escapeHtml(transfer.to)}</span><strong class="amount">${formatMoney(transfer.cents)}</strong>
    </div>`;
  }).join("")}</div>`;
}

function discrepancyControls() {
  const selected = state.discrepancy.mode;
  const playerOptions = calculation.rows.map((row) => `<option value="${row.id}" ${state.discrepancy.playerId === row.id ? "selected" : ""}>${escapeHtml(row.name)}</option>`).join("");
  return `<div class="discrepancy-controls">
    <button class="button button-quiet ${selected === "equal" ? "active" : ""}" type="button" data-discrepancy="equal">全場平均攤分</button>
    <button class="button button-quiet ${selected === "winners" ? "active" : ""}" type="button" data-discrepancy="winners">按贏家比例攤分</button>
    <div class="player-discrepancy"><select aria-label="指定承擔差額玩家" id="discrepancy-player">${playerOptions}</select><button class="button button-quiet ${selected === "player" ? "active" : ""}" type="button" data-discrepancy="player">指定承擔</button></div>
  </div><p class="discrepancy-note">目前處理方式：${escapeHtml(discrepancyLabel())}。選擇後會即時得出零和轉賬清單。</p>`;
}

function renderSettlement() {
  if (!state.players.length) {
    elements.settlement.innerHTML = `<div class="settlement-overview"><div class="settlement-status"><div><h3>未有任何玩家</h3><p>先加玩家，再記低買入同點最終籌碼。</p></div></div></div>`; return;
  }
  if (state.baseChips <= 0) {
    elements.settlement.innerHTML = `<div class="settlement-overview"><div class="settlement-status"><div><h3>先完成每局設定</h3><p>每手買入籌碼需要大過 0。</p></div></div></div>`; return;
  }
  if (!calculation.allFilled) {
    elements.settlement.innerHTML = `<div class="settlement-overview"><div class="settlement-status"><div><h3>牌局進行中</h3><p>已填 ${calculation.filledCount} / ${state.players.length} 人。未輸入嘅玩家會保持空白，唔會當作 0 或輸光。</p></div><strong class="status-number neutral">${calculation.filledCount} / ${state.players.length}</strong></div>${balanceCheckHtml()}</div>`; return;
  }

  const hasDifference = calculation.chipDifference !== 0;
  const direction = calculation.chipDifference > 0 ? "多咗" : "少咗";
  const differenceCash = Math.round(Math.abs(calculation.chipDifference) * state.baseCashCents / state.baseChips);
  const title = hasDifference ? `全枱${direction} ${formatNumber(Math.abs(calculation.chipDifference))} 籌碼` : "已平數，可以找數";
  const description = hasDifference
    ? `相當於 ${formatMoney(differenceCash)}。你仍可以睇臨時預覽；揀一種差額處理方式後，就會變成最終零和結算。`
    : "總最終籌碼同總初始籌碼一致，以下金額已按你選擇嘅取整方式自動平衡。";
  const status = hasDifference ? `${calculation.chipDifference > 0 ? "+" : "−"}${formatNumber(Math.abs(calculation.chipDifference))} 籌碼` : formatMoney(0);
  elements.settlement.innerHTML = `
    <div class="settlement-overview">
      <div class="settlement-status"><div><h3>${title}</h3><p>${description}</p></div><strong class="status-number ${hasDifference && !calculation.discrepancyResolved ? "negative" : "positive"}">${status}</strong></div>
      ${balanceCheckHtml()}${hasDifference ? discrepancyControls() : ""}${renderNetList()}
    </div>
    ${renderTransfers()}
    <p class="settlement-footnote">${hasDifference ? `差額說明：${escapeHtml(discrepancyLabel())}。` : "現金尾數已用最大餘數法自動分配。"}${state.expenses.length ? " 過數金額已合併公數；實際支付前請全枱確認。" : " 實際支付前請全枱確認。"}</p>`;
}

function updateAll() {
  calculation = calculateSettlement(state);
  const rows = new Map([...elements.playerList.querySelectorAll(".player-row")].map((row) => [row.dataset.id, row]));
  calculation.rows.forEach((player) => {
    const row = rows.get(player.id); if (!row) return;
    row.classList.toggle("locked", player.locked);
    row.querySelector(".buyin-summary").textContent = `${formatHands(player.hands)} 手 · ${formatNumber(player.initialChips)} 籌碼 · ${formatMoney(player.investedCents)}`;
    row.querySelector(".meta-initial").textContent = formatNumber(player.initialChips);
    row.querySelector(".meta-invested").textContent = formatMoney(player.investedCents);
    const chipPnl = row.querySelector(".meta-chip-pnl"); chipPnl.textContent = player.chipPnl === null ? "—" : `${player.chipPnl > 0 ? "+" : player.chipPnl < 0 ? "−" : ""}${formatNumber(Math.abs(player.chipPnl))}`;
    setTone(chipPnl, player.chipPnl === null ? 0 : player.chipPnl);
    const pnl = row.querySelector(".player-pnl");
    row.querySelector(".pnl-value").textContent = player.finalChips === null ? "未點碼" : formatMoney(player.gameCents, true);
    row.querySelector(".pnl-label").textContent = player.finalChips === null ? "等待輸入" : player.locked ? "已離場" : "牌局盈虧";
    setTone(pnl, player.finalChips === null ? 0 : player.gameCents);
    const warning = row.querySelector(".duplicate-warning"); warning.hidden = !player.duplicate; warning.textContent = player.duplicate ? "撞名：轉賬會自動加編號" : "";
    const finalInput = row.querySelector(".final-input");
    finalInput.readOnly = player.locked;
    if (document.activeElement !== finalInput) finalInput.value = player.finalChips === null ? "" : String(player.finalChips);
    row.querySelectorAll("[data-action^='buyin'], [data-action='custom-buyin'], [data-action='bust'], [data-action='chip-count']").forEach((button) => { button.disabled = player.locked; });
    const lock = row.querySelector(".lock-player"); lock.disabled = player.finalChips === null; lock.textContent = player.locked ? "已離場・解鎖" : "鎖定離場"; lock.classList.toggle("locked", player.locked);
  });

  elements.playerCount.textContent = `${state.players.length} 位玩家`;
  elements.rateNote.textContent = `${formatNumber(state.baseChips)} 籌碼＝${formatMoney(state.baseCashCents)}；新增買入會記低當時比例。`;
  elements.footerRate.textContent = `${formatNumber(state.baseChips)} 籌碼＝${formatMoney(state.baseCashCents)}`;
  elements.totalPot.textContent = formatMoney(calculation.totalPotCents);
  elements.totalInitial.textContent = `初始 ${formatNumber(calculation.totalInitialChips)} 籌碼`;
  elements.totalFinal.textContent = formatNumber(calculation.totalFinalChips);
  elements.fillProgress.textContent = `已填 ${calculation.filledCount} / ${state.players.length} 人`;
  elements.totalDifference.textContent = calculation.allFilled ? `${calculation.chipDifference > 0 ? "+" : calculation.chipDifference < 0 ? "−" : ""}${formatNumber(Math.abs(calculation.chipDifference))}` : "—";
  elements.differenceNote.textContent = !state.players.length ? "等待玩家" : !calculation.allFilled ? "牌局進行中" : calculation.chipDifference === 0 ? "已平數" : calculation.discrepancyResolved ? "差額已處理" : "需要處理差額";
  setTone(elements.totalDifference, calculation.allFilled ? calculation.chipDifference : 0, true);

  if (!state.players.length) {
    elements.balanceLabel.textContent = "等待玩家"; elements.balanceValue.textContent = "—"; setTone(elements.balanceValue, 0);
  } else if (!calculation.allFilled) {
    elements.balanceLabel.textContent = "牌局進行中"; elements.balanceValue.textContent = `已填 ${calculation.filledCount} / ${state.players.length} 人`; setTone(elements.balanceValue, 0);
  } else if (calculation.chipDifference === 0) {
    elements.balanceLabel.textContent = "全枱已平數"; elements.balanceValue.textContent = formatMoney(0); setTone(elements.balanceValue, 1);
  } else {
    elements.balanceLabel.textContent = calculation.discrepancyResolved ? "差額已處理" : "籌碼有差額";
    elements.balanceValue.textContent = calculation.discrepancyResolved ? "可以結算" : `${calculation.chipDifference > 0 ? "+" : "−"}${formatNumber(Math.abs(calculation.chipDifference))} 籌碼`;
    setTone(elements.balanceValue, calculation.discrepancyResolved ? 1 : -1);
  }

  const hasLocked = calculation.rows.some((row) => row.locked);
  elements.tableRemaining.hidden = !hasLocked;
  if (hasLocked) elements.tableRemaining.innerHTML = `扣除已鎖定離場玩家後，場上應有 <strong>${formatNumber(calculation.remainingTableChips)} 籌碼</strong>。`;
  elements.stickyPot.textContent = formatMoney(calculation.totalPotCents);
  elements.stickyProgress.textContent = `${calculation.filledCount} / ${state.players.length}${calculation.allFilled && calculation.chipDifference !== 0 ? ` · 差${formatNumber(Math.abs(calculation.chipDifference))}` : ""}`;
  const canReport = calculation.allFilled && state.baseChips > 0;
  elements.copy.disabled = !canReport; elements.share.disabled = !canReport; elements.saveHistory.disabled = !calculation.canSettle;
  renderExpenses(); renderSettlement();
}

function addPlayer(name = "") {
  state.players.push(createPlayer(name)); commit({ structure: true });
  requestAnimationFrame(() => { const input = elements.playerList.lastElementChild?.querySelector(".name-input"); input?.focus(); input?.select(); });
}
elements.addPlayer.addEventListener("click", () => addPlayer());
function rememberName(name) {
  const cleaned = name.trim(); if (!cleaned) return;
  if (!state.quickNames.some((saved) => saved.toLocaleLowerCase() === cleaned.toLocaleLowerCase())) {
    state.quickNames.push(cleaned); saveState(); renderQuickNames();
  }
}
function findPlayer(target) {
  const row = target.closest(".player-row"); if (!row) return {};
  const index = state.players.findIndex((player) => player.id === row.dataset.id);
  return { row, index, player: state.players[index] };
}

elements.playerList.addEventListener("input", (event) => {
  const input = event.target; const { index, player } = findPlayer(input); if (!player) return;
  if (input.classList.contains("name-input")) player.name = input.value;
  if (input.classList.contains("final-input") && !player.locked) {
    player.finalChips = input.value.trim() === "" ? null : Math.max(0, number(input.value));
  }
  state.players[index] = player; commit();
});
elements.playerList.addEventListener("focusout", (event) => {
  const input = event.target; const { player } = findPlayer(input); if (!player) return;
  if (input.classList.contains("final-input")) input.value = player.finalChips === null ? "" : player.finalChips;
  if (input.classList.contains("name-input")) rememberName(player.name);
});
elements.playerList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]"); if (!button) return;
  const action = button.dataset.action;
  if (action === "add-player") { addPlayer(); return; }
  const { index, player } = findPlayer(button); if (!player) return;
  if (action === "buyin-minus" && !player.locked) { player.buyins.pop(); commit(); }
  if (action === "buyin-one" && !player.locked) { player.buyins.push(currentBuyin(1)); commit(); }
  if (action === "buyin-half" && !player.locked) { player.buyins.push(currentBuyin(0.5)); commit(); }
  if (action === "bust" && !player.locked) { player.finalChips = 0; commit(); }
  if (action === "custom-buyin" && !player.locked) openCustomBuyin(player);
  if (action === "chip-count" && !player.locked) openChipCounter(player);
  if (action === "lock") {
    if (player.finalChips === null) { showToast("先輸入最終籌碼先可以鎖定"); return; }
    player.locked = !player.locked; commit({ financial: false });
  }
  if (action === "remove") {
    if (!window.confirm(`刪除 ${player.name.trim() || `玩家 ${index + 1}`}？`)) return;
    state.players.splice(index, 1);
    state.expenses = state.expenses.filter((expense) => {
      if (expense.payerId === player.id) {
        if (!state.players.length) return false;
        expense.payerId = state.players[0].id;
      }
      expense.participantIds = (expense.participantIds || []).filter((id) => id !== player.id);
      return true;
    });
    if (state.discrepancy.playerId === player.id) state.discrepancy = { mode: "none", playerId: null };
    commit({ structure: true });
  }
});
elements.quickNames.addEventListener("click", (event) => {
  const add = event.target.closest("[data-quick-add]"); const remove = event.target.closest("[data-quick-remove]");
  if (add) addPlayer(add.dataset.quickAdd);
  if (remove) { state.quickNames = state.quickNames.filter((name) => name !== remove.dataset.quickRemove); saveState(); renderQuickNames(); }
});

elements.settlement.addEventListener("click", (event) => {
  const button = event.target.closest("[data-discrepancy]"); if (!button) return;
  const mode = button.dataset.discrepancy;
  const playerId = mode === "player" ? ($("#discrepancy-player")?.value || state.players[0]?.id || null) : null;
  state.discrepancy = { mode, playerId }; commit();
});
elements.settlement.addEventListener("change", (event) => {
  const checkbox = event.target.closest("[data-paid-key]"); if (!checkbox) return;
  state.paidTransfers[checkbox.dataset.paidKey] = checkbox.checked;
  checkbox.closest(".transfer-row").classList.toggle("paid", checkbox.checked); saveState();
});

elements.expenseSplit.addEventListener("change", () => { elements.expenseParticipants.hidden = elements.expenseSplit.value === "winners"; });
elements.expenseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!state.players.length) { showToast("請先加玩家"); return; }
  const amount = $("#expense-amount").value;
  const amountCents = Math.round(number(amount) * 100);
  const payerId = elements.expensePayer.value;
  const splitMode = elements.expenseSplit.value;
  const participantIds = splitMode === "winners" ? state.players.map((player) => player.id) : [...elements.participantOptions.querySelectorAll("input:checked")].map((input) => input.value);
  if (amountCents <= 0 || !payerId || !participantIds.length) { showToast("請填金額、墊支人同分攤玩家"); return; }
  state.expenses.push({ id: createId(), title: $("#expense-title").value.trim() || "公數", amountCents, payerId, splitMode, participantIds });
  $("#expense-title").value = ""; $("#expense-amount").value = ""; commit(); renderExpenseForm();
});
elements.expenseList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-expense]"); if (!button) return;
  state.expenses = state.expenses.filter((expense) => expense.id !== button.dataset.removeExpense); commit();
});

function hasBuyins() { return state.players.some((player) => player.buyins.length); }
function requestSettingsChange() {
  const next = { baseChips: number(elements.baseChips.value), baseCashCents: Math.round(number(elements.cashPerBuyin.value) * 100) };
  if (next.baseChips <= 0 || next.baseCashCents < 0) { showToast("請輸入有效買入設定"); syncSettings(); return; }
  if (next.baseChips === state.baseChips && next.baseCashCents === state.baseCashCents) return;
  pendingSettings = next;
  if (hasBuyins()) elements.settingsDialog.showModal(); else applySettings("future");
}
function applySettings(mode) {
  if (!pendingSettings) return;
  if (mode === "recalculate") {
    state.players.forEach((player) => player.buyins.forEach((buyin) => {
      buyin.chips = Math.round(buyin.hands * pendingSettings.baseChips);
      buyin.cashCents = Math.round(buyin.hands * pendingSettings.baseCashCents);
    }));
  }
  state.baseChips = pendingSettings.baseChips; state.baseCashCents = pendingSettings.baseCashCents;
  pendingSettings = null; syncSettings(); commit();
}
elements.baseChips.addEventListener("change", requestSettingsChange);
elements.cashPerBuyin.addEventListener("change", requestSettingsChange);
document.querySelectorAll("[data-base-chips]").forEach((button) => button.addEventListener("click", () => {
  elements.baseChips.value = button.dataset.baseChips; requestSettingsChange();
}));
$("#settings-future").addEventListener("click", () => applySettings("future"));
$("#settings-recalculate").addEventListener("click", () => applySettings("recalculate"));
elements.settingsDialog.addEventListener("close", () => { pendingSettings = null; syncSettings(); });
elements.gameDate.addEventListener("input", () => { state.date = elements.gameDate.value; saveState(); });
elements.roundingUnit.addEventListener("change", () => { state.roundingUnit = number(elements.roundingUnit.value, 100); commit(); });
elements.currency.addEventListener("change", () => { state.currency = elements.currency.value; syncSettings(); commit({ financial: false }); });

function openCustomBuyin(player) {
  activeCustomPlayerId = player.id;
  $("#custom-buyin-player").textContent = `${player.name || "玩家"}：輸入實際籌碼或金額，兩個數值會分開記錄。`;
  elements.customChips.value = ""; elements.customCash.value = ""; elements.customDialog.showModal();
  requestAnimationFrame(() => elements.customChips.focus());
}
elements.customChips.addEventListener("input", () => {
  if (elements.customCash.value === "" && state.baseChips > 0 && elements.customChips.value !== "") {
    elements.customCash.value = (number(elements.customChips.value) * state.baseCashCents / state.baseChips / 100).toFixed(2);
  }
});
elements.customCash.addEventListener("input", () => {
  if (elements.customChips.value === "" && state.baseCashCents > 0 && elements.customCash.value !== "") {
    elements.customChips.value = String(Math.round(number(elements.customCash.value) * 100 * state.baseChips / state.baseCashCents));
  }
});
$("#confirm-custom-buyin").addEventListener("click", (event) => {
  const player = state.players.find((item) => item.id === activeCustomPlayerId && !item.locked);
  const chips = number(elements.customChips.value); const cashCents = Math.round(number(elements.customCash.value) * 100);
  if (!player || (chips <= 0 && cashCents <= 0) || chips < 0 || cashCents < 0) { event.preventDefault(); showToast("請輸入有效買入籌碼或金額"); return; }
  player.buyins.push({ id: createId(), hands: state.baseChips > 0 ? chips / state.baseChips : 0, chips, cashCents });
  activeCustomPlayerId = null; commit();
});

function openChipCounter(player) {
  activeChipPlayerId = player.id; activeChipCounts = { ...(player.chipCounts || {}) };
  $("#chip-dialog-player").textContent = `${player.name || "玩家"}：輸入每款面額有幾多粒。`;
  elements.chipDenoms.value = state.chipDenoms.join(", "); renderChipCounts(); elements.chipDialog.showModal();
}
function chipGrandTotal() {
  return state.chipDenoms.reduce((total, denom) => total + denom * number(activeChipCounts[denom]), 0);
}
function renderChipCounts() {
  elements.chipCounts.innerHTML = state.chipDenoms.map((denom) => `
    <div class="chip-row"><label for="chip-${denom}">${formatNumber(denom)} 面額</label><input class="numbers" id="chip-${denom}" data-chip-denom="${denom}" type="number" min="0" step="1" inputmode="numeric" placeholder="0" value="${number(activeChipCounts[denom]) || ""}"><span class="chip-subtotal" data-chip-subtotal="${denom}">${formatNumber(denom * number(activeChipCounts[denom]))}</span></div>`).join("");
  elements.chipTotal.textContent = formatNumber(chipGrandTotal());
}
elements.chipCounts.addEventListener("input", (event) => {
  const input = event.target.closest("[data-chip-denom]"); if (!input) return;
  const denom = input.dataset.chipDenom; activeChipCounts[denom] = Math.max(0, Math.floor(number(input.value)));
  const subtotal = elements.chipCounts.querySelector(`[data-chip-subtotal="${denom}"]`);
  if (subtotal) subtotal.textContent = formatNumber(number(denom) * activeChipCounts[denom]);
  elements.chipTotal.textContent = formatNumber(chipGrandTotal());
});
$("#update-denoms").addEventListener("click", () => {
  const denoms = [...new Set(elements.chipDenoms.value.split(/[,，\s]+/).map((value) => Math.round(number(value))).filter((value) => value > 0))].sort((a, b) => a - b);
  if (!denoms.length) { showToast("請輸入至少一個有效面額"); return; }
  state.chipDenoms = denoms; saveState(); renderChipCounts(); showToast("面額已保存");
});
$("#confirm-chips").addEventListener("click", () => {
  const player = state.players.find((item) => item.id === activeChipPlayerId && !item.locked); if (!player) return;
  player.finalChips = chipGrandTotal(); player.chipCounts = { ...activeChipCounts }; activeChipPlayerId = null; commit();
});
elements.chipDialog.addEventListener("close", () => { activeChipPlayerId = null; });

elements.newGame.addEventListener("click", () => elements.newGameDialog.showModal());
$("#new-game-keep").addEventListener("click", () => {
  state.date = localDate(); state.players.forEach((player) => {
    player.buyins = []; player.finalChips = null; player.locked = false; player.chipCounts = {};
  });
  state.expenses = []; state.discrepancy = { mode: "none", playerId: null }; state.paidTransfers = {}; state.currentHistoryId = null;
  commit({ financial: false, structure: true }); showToast("已保留玩家開新局");
});
$("#new-game-clear").addEventListener("click", () => {
  const { quickNames, history, chipDenoms } = state;
  state = { ...defaultState(), quickNames, history, chipDenoms };
  syncSettings(); commit({ financial: false, structure: true }); showToast("已完全清空，歷史同常用牌友仍保留");
});

function saveCurrentHistory() {
  if (!calculation.canSettle) return;
  const id = state.currentHistoryId || createId();
  const record = {
    id, date: state.date, savedAt: new Date().toISOString(), totalPotCents: calculation.totalPotCents,
    baseChips: state.baseChips, baseCashCents: state.baseCashCents, roundingUnit: state.roundingUnit,
    totalInitialChips: calculation.totalInitialChips, totalFinalChips: calculation.totalFinalChips,
    chipDifference: calculation.chipDifference, discrepancy: discrepancyLabel(), currency: state.currency,
    players: calculation.rows.map((row) => ({ id: row.id, name: row.name, hands: row.hands, investedCents: row.investedCents, finalChips: row.finalChips, gameCents: row.gameCents, netCents: row.netCents })),
    transfers: calculation.transfers.map((transfer, index) => ({ ...transfer, paid: Boolean(state.paidTransfers[transferKey(transfer, index)]) })),
    expenses: JSON.parse(JSON.stringify(state.expenses)),
  };
  const index = state.history.findIndex((item) => item.id === id);
  if (index >= 0) state.history[index] = record; else state.history.unshift(record);
  state.currentHistoryId = id; saveState(); showToast("已儲存此局紀錄");
}
function renderHistory() {
  if (!state.history.length) { elements.historyContent.innerHTML = `<p class="history-empty">暫時未有歷史紀錄。</p>`; return; }
  const totals = new Map();
  state.history.forEach((record) => {
    const currency = record.currency || state.currency;
    (record.players || []).forEach((player) => {
      const key = `${player.name}\n${currency}`;
      const total = totals.get(key) || { name: player.name, currency, cents: 0 };
      total.cents += number(player.netCents); totals.set(key, total);
    });
  });
  const leaderboard = [...totals.values()].sort((a, b) => b.cents - a.cents);
  elements.historyContent.innerHTML = `
    <div class="leaderboard"><h3>累計戰績</h3>${leaderboard.map(({ name, cents, currency }) => `<div class="leaderboard-row"><span>${escapeHtml(name)}</span><strong class="numbers ${cents > 0 ? "positive" : cents < 0 ? "negative" : ""}">${formatMoney(cents, true, currency)}</strong></div>`).join("")}</div>
    ${state.history.map((record) => `<details class="history-card"><summary><div class="history-summary"><span><strong>${escapeHtml(record.date || "未填日期")}</strong><small>總彩池 ${formatMoney(record.totalPotCents, false, record.currency || state.currency)} · ${record.players?.length || 0} 位玩家</small></span><span>睇明細</span></div></summary><div class="history-details">
      ${(record.players || []).map((player) => `<div class="history-player"><span>${escapeHtml(player.name)}｜${formatHands(player.hands)} 手｜最終 ${formatNumber(player.finalChips)}</span><strong class="numbers">${formatMoney(player.netCents, true, record.currency || state.currency)}</strong></div>`).join("")}
      ${record.discrepancy ? `<p class="discrepancy-note">差額：${escapeHtml(record.discrepancy)}</p>` : ""}
      <button class="button button-quiet history-delete" type="button" data-history-delete="${record.id}">刪除此紀錄</button>
    </div></details>`).join("")}`;
}
elements.saveHistory.addEventListener("click", saveCurrentHistory);
elements.history.addEventListener("click", () => { renderHistory(); elements.historyDialog.showModal(); });
elements.historyContent.addEventListener("click", (event) => {
  const button = event.target.closest("[data-history-delete]"); if (!button) return;
  if (!window.confirm("刪除呢筆歷史紀錄？")) return;
  const id = button.dataset.historyDelete; state.history = state.history.filter((record) => record.id !== id);
  if (state.currentHistoryId === id) state.currentHistoryId = null; saveState(); renderHistory();
});

function buildReport() {
  const lines = [
    `【撲克結算】${state.date || "未填日期"}`,
    `買入比例：${formatNumber(state.baseChips)} 籌碼＝${formatMoney(state.baseCashCents)}`,
    `總彩池：${formatMoney(calculation.totalPotCents)}`,
    `取整方式：${elements.roundingUnit.options[elements.roundingUnit.selectedIndex].text}`,
    "", "【玩家明細】",
  ];
  calculation.rows.forEach((row) => lines.push(`${row.name}｜買入 ${formatHands(row.hands)} 手／${formatMoney(row.investedCents)}｜最終 ${formatNumber(row.finalChips)} 籌碼｜牌局 ${formatMoney(row.gameCents, true)}｜連公數 ${formatMoney(row.netCents, true)}`));
  if (calculation.needsDiscrepancy) lines.push("", `【差額調整】${discrepancyLabel()}`);
  if (calculation.expenseBreakdown.length) {
    lines.push("", "【公數明細】");
    calculation.expenseBreakdown.forEach((expense) => {
      const payer = calculation.rows.find((row) => row.id === expense.payerId)?.name || "未命名玩家";
      lines.push(`${expense.title}｜${formatMoney(expense.amountCents)}｜${payer} 墊支｜${expense.splitMode === "winners" ? "按贏錢比例分攤" : `${expense.participantIds.length} 人平分`}`);
    });
  }
  lines.push("", calculation.canSettle ? "【最終過數清單】" : "【臨時過數預覽・差額未處理】");
  if (!calculation.transfers.length) lines.push("全部打和，唔使找數。");
  calculation.transfers.forEach((transfer, index) => {
    const paid = state.paidTransfers[transferKey(transfer, index)] ? " ✅ 已找數" : "";
    lines.push(`${transfer.from} → ${transfer.to}：${formatMoney(transfer.cents)}${paid}`);
  });
  lines.push("", `核對：全場淨額合計 ${formatMoney(calculation.netSum)}`);
  return lines.join("\n");
}
async function writeClipboard() {
  const text = buildReport();
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const textarea = document.createElement("textarea"); textarea.value = text; textarea.style.position = "fixed"; textarea.style.opacity = "0";
  document.body.append(textarea); textarea.select(); const copied = document.execCommand("copy"); textarea.remove();
  if (!copied) throw new Error("Copy failed");
}
elements.copy.addEventListener("click", async () => {
  try { await writeClipboard(); showToast("已複製完整結算文字"); } catch { showToast("複製失敗，請再試一次"); }
});
elements.share.addEventListener("click", async () => {
  const text = buildReport();
  if (!navigator.share) {
    try { await writeClipboard(); showToast("瀏覽器唔支援分享，已改為複製"); } catch { showToast("分享失敗，請用複製文字"); }
    return;
  }
  try { await navigator.share({ title: "撲克結算", text }); }
  catch (error) {
    if (error.name === "AbortError") return;
    try { await writeClipboard(); showToast("已改為複製結算"); } catch { showToast("分享失敗，請再試一次"); }
  }
});

document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close("cancel");
}));

syncSettings(); renderPlayers(); renderQuickNames(); renderExpenseForm(); updateAll();

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

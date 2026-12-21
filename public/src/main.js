import { calculateSettlement } from "./core.mjs";

const STORAGE_KEY = "poker-ledger-calculator-v3";
const $ = (selector) => document.querySelector(selector);
const elements = {
  playerList: $("#player-list"), addPlayer: $("#add-player-button"),
  newGame: $("#new-game-button"), newGameDialog: $("#new-game-dialog"),
  history: $("#history-button"), historyDialog: $("#history-dialog"), historyContent: $("#history-content"),
  gameDate: $("#game-date"), baseChips: $("#base-chips"), cashPerBuyin: $("#cash-per-buyin"),
  currency: $("#currency"), currencyPrefix: $("#currency-prefix"), settingsRate: $("#settings-rate"),
  saveStatus: $("#save-status"), playerCount: $("#player-count"), progressBadge: $("#progress-badge"),
  totalInitial: $("#total-initial"), totalFinal: $("#total-final"), totalPnl: $("#total-pnl"),
  chipBalance: $("#chip-balance"), cashBalance: $("#cash-balance"),
  copy: $("#copy-button"), share: $("#share-button"), saveHistory: $("#save-history-button"), toast: $("#toast"),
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
    date: localDate(), baseChips: 1000, baseCashCents: 10000, currency: "HK$",
    players: [], nextPlayerNumber: 1, history: [], currentHistoryId: null,
  };
}
function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function legacyInitialChips(player) {
  if (player.initialChips !== undefined) return Math.max(0, number(player.initialChips));
  if (!Array.isArray(player.buyins)) return 1000;
  return player.buyins.reduce((total, buyin) => total + Math.max(0, number(buyin.chips)), 0);
}
function loadState() {
  const fallback = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.players)) return fallback;
    return {
      ...fallback, ...saved,
      baseChips: Math.max(1, number(saved.baseChips, 1000)),
      baseCashCents: Math.max(0, number(saved.baseCashCents, 10000)),
      currency: ["HK$", "$", "NT$", "¥", "US$"].includes(saved.currency) ? saved.currency : "HK$",
      players: saved.players.map((player, index) => ({
        id: typeof player.id === "string" ? player.id : createId(),
        name: typeof player.name === "string" ? player.name : `玩家 ${index + 1}`,
        initialChips: legacyInitialChips(player),
        finalChips: player.finalChips === null || player.finalChips === "" || player.finalChips === undefined ? null : Math.max(0, number(player.finalChips)),
        settled: Boolean(player.settled),
      })),
      nextPlayerNumber: Math.max(1, Math.floor(number(saved.nextPlayerNumber, saved.players.length + 1))),
      history: Array.isArray(saved.history) ? saved.history : [],
    };
  } catch { return fallback; }
}

let state = loadState();
let calculation = calculateSettlement(state);
let toastTimer;
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function formatNumber(value) { return numberFormat.format(number(value)); }
function formatMoney(cents, withSign = false, currency = state.currency) {
  const rounded = Math.round(number(cents));
  const absolute = Math.abs(rounded);
  const amount = `${numberFormat.format(Math.floor(absolute / 100))}${absolute % 100 ? `.${String(absolute % 100).padStart(2, "0")}` : ""}`;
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
function setTone(element, value) {
  element.classList.remove("positive", "negative", "neutral");
  element.classList.add(value > 0 ? "positive" : value < 0 ? "negative" : "neutral");
}
function createPlayer() {
  const number = state.nextPlayerNumber++;
  return { id: createId(), name: `玩家 ${number}`, initialChips: state.baseChips, finalChips: null, settled: false };
}
function commit({ structure = false } = {}) {
  saveState();
  if (structure) renderPlayers();
  updateAll();
}

function playerRow(player, index) {
  const row = document.createElement("li");
  row.className = "player-row"; row.dataset.id = player.id;
  row.innerHTML = `
    <label class="settled-check" title="剔選已搞掂"><input class="settled-input" type="checkbox" aria-label="玩家 ${index + 1} 已搞掂"><span>已搞掂</span></label>
    <div class="player-name"><input class="name-input" type="text" maxlength="40" aria-label="玩家 ${index + 1} 名稱" placeholder="玩家名稱"></div>
    <div class="initial-field"><label for="initial-${index}">初始籌碼</label><input class="initial-input" id="initial-${index}" type="number" min="0" step="any" inputmode="decimal" aria-label="玩家 ${index + 1} 初始籌碼"></div>
    <div class="final-field"><label for="final-${index}">最終籌碼</label><input class="final-input" id="final-${index}" type="number" min="0" step="any" inputmode="decimal" placeholder="未輸入" aria-label="玩家 ${index + 1} 最終籌碼"></div>
    <div class="player-pnl neutral">—</div>
    <button class="remove-player" type="button" data-action="remove" aria-label="刪除玩家 ${index + 1}" title="刪除玩家">×</button>`;
  row.querySelector(".name-input").value = player.name;
  row.querySelector(".initial-input").value = String(player.initialChips);
  row.querySelector(".final-input").value = player.finalChips === null ? "" : String(player.finalChips);
  row.querySelector(".settled-input").checked = player.settled;
  row.classList.toggle("settled", player.settled);
  return row;
}
function renderPlayers() {
  elements.playerList.replaceChildren();
  if (!state.players.length) {
    const empty = document.createElement("li"); empty.className = "empty-state";
    empty.innerHTML = `<strong>未有任何玩家</strong><p>加玩家後，填初始同最終籌碼，就會即時見到現金盈虧。</p><button class="button secondary" type="button" data-action="add-player">加第一位玩家</button>`;
    elements.playerList.append(empty); return;
  }
  const fragment = document.createDocumentFragment();
  state.players.forEach((player, index) => fragment.append(playerRow(player, index)));
  elements.playerList.append(fragment);
}
function syncSettings() {
  elements.gameDate.value = state.date;
  elements.baseChips.value = state.baseChips;
  elements.cashPerBuyin.value = state.baseCashCents / 100;
  elements.currency.value = state.currency;
  elements.currencyPrefix.textContent = state.currency;
}
function updateAll() {
  calculation = calculateSettlement(state);
  const rows = new Map([...elements.playerList.querySelectorAll(".player-row")].map((row) => [row.dataset.id, row]));
  calculation.rows.forEach((player) => {
    const row = rows.get(player.id); if (!row) return;
    row.classList.toggle("settled", player.settled);
    row.querySelector(".settled-input").checked = player.settled;
    const initialInput = row.querySelector(".initial-input");
    const finalInput = row.querySelector(".final-input");
    if (document.activeElement !== initialInput) initialInput.value = String(player.initialChips);
    if (document.activeElement !== finalInput) finalInput.value = player.finalChips === null ? "" : String(player.finalChips);
    const pnl = row.querySelector(".player-pnl");
    pnl.textContent = player.pnlCents === null ? "—" : formatMoney(player.pnlCents, true);
    setTone(pnl, player.pnlCents === null ? 0 : player.pnlCents);
  });

  elements.playerCount.textContent = state.players.length ? `${state.players.length} 位玩家 · 逐個剔已搞掂` : "未有任何玩家";
  elements.progressBadge.textContent = `${calculation.filledCount} / ${state.players.length} 已填`;
  elements.settingsRate.textContent = `${formatNumber(state.baseChips)} 籌碼＝${formatMoney(state.baseCashCents)}`;
  elements.totalInitial.textContent = formatNumber(calculation.totalInitialChips);
  elements.totalFinal.textContent = formatNumber(calculation.totalFinalChips);
  elements.totalPnl.textContent = formatMoney(calculation.totalPnlCents, true);
  setTone(elements.totalPnl, calculation.totalPnlCents);

  if (!state.players.length) {
    elements.chipBalance.textContent = "未開始點碼";
    elements.cashBalance.textContent = "等待玩家";
  } else if (!calculation.allFilled) {
    elements.chipBalance.textContent = `已填 ${calculation.filledCount} / ${state.players.length} 人`;
    elements.cashBalance.textContent = "只計已填玩家";
  } else {
    const difference = calculation.chipDifference;
    elements.chipBalance.textContent = difference === 0 ? "籌碼已平數" : `籌碼差額 ${difference > 0 ? "+" : "−"}${formatNumber(Math.abs(difference))}`;
    elements.cashBalance.textContent = calculation.totalPnlCents === 0 ? "現金已平數" : "總額未歸零，請核對";
  }
  elements.copy.disabled = !calculation.canReport;
  elements.share.disabled = !calculation.canReport;
  elements.saveHistory.disabled = !calculation.canReport;
}

function addPlayer() {
  state.players.push(createPlayer()); commit({ structure: true });
  requestAnimationFrame(() => {
    const input = elements.playerList.lastElementChild?.querySelector(".name-input"); input?.focus(); input?.select();
  });
}
elements.addPlayer.addEventListener("click", addPlayer);
function findPlayer(target) {
  const row = target.closest(".player-row"); if (!row) return {};
  const index = state.players.findIndex((player) => player.id === row.dataset.id);
  return { row, index, player: state.players[index] };
}

elements.playerList.addEventListener("input", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !["name-input", "initial-input", "final-input"].some((name) => input.classList.contains(name))) return;
  const { index, player } = findPlayer(input); if (!player) return;
  if (input.classList.contains("name-input")) {
    player.name = input.value;
  } else {
    if (input.classList.contains("initial-input")) player.initialChips = Math.max(0, number(input.value));
    if (input.classList.contains("final-input")) player.finalChips = input.value.trim() === "" ? null : Math.max(0, number(input.value));
    player.settled = false;
  }
  state.players[index] = player; commit();
});
elements.playerList.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.classList.contains("settled-input")) return;
  const { player } = findPlayer(input); if (!player) return;
  player.settled = input.checked; commit();
});
elements.playerList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]"); if (!button) return;
  if (button.dataset.action === "add-player") { addPlayer(); return; }
  const { index, player } = findPlayer(button); if (!player || button.dataset.action !== "remove") return;
  if (!window.confirm(`刪除 ${player.name.trim() || `玩家 ${index + 1}`}？`)) return;
  state.players.splice(index, 1); state.currentHistoryId = null; commit({ structure: true });
});

elements.baseChips.addEventListener("change", () => {
  const value = number(elements.baseChips.value);
  if (value <= 0) { showToast("初始籌碼需要大過 0"); syncSettings(); return; }
  if (value === state.baseChips) return;
  state.baseChips = value;
  state.players.forEach((player) => { player.initialChips = value; player.settled = false; });
  state.currentHistoryId = null; commit({ structure: true }); showToast("已更新全場初始籌碼");
});
elements.cashPerBuyin.addEventListener("change", () => {
  const value = number(elements.cashPerBuyin.value);
  if (value < 0) { syncSettings(); return; }
  const cents = Math.round(value * 100);
  if (cents === state.baseCashCents) return;
  state.baseCashCents = cents;
  state.players.forEach((player) => { player.settled = false; });
  state.currentHistoryId = null; syncSettings(); commit();
});
elements.gameDate.addEventListener("input", () => { state.date = elements.gameDate.value; saveState(); });
elements.currency.addEventListener("change", () => { state.currency = elements.currency.value; syncSettings(); commit(); });

elements.newGame.addEventListener("click", () => elements.newGameDialog.showModal());
$("#new-game-keep").addEventListener("click", () => {
  state.date = localDate();
  state.players.forEach((player) => { player.initialChips = state.baseChips; player.finalChips = null; player.settled = false; });
  state.currentHistoryId = null; commit({ structure: true }); showToast("已保留玩家開新局");
});
$("#new-game-clear").addEventListener("click", () => {
  const { history } = state;
  state = { ...defaultState(), history };
  syncSettings(); commit({ structure: true }); showToast("已完全清空");
});

function saveCurrentHistory() {
  if (!calculation.canReport) return;
  const id = state.currentHistoryId || createId();
  const record = {
    id, date: state.date, savedAt: new Date().toISOString(), currency: state.currency,
    baseChips: state.baseChips, baseCashCents: state.baseCashCents,
    totalInitialChips: calculation.totalInitialChips, totalFinalChips: calculation.totalFinalChips,
    totalPnlCents: calculation.totalPnlCents, chipDifference: calculation.chipDifference,
    players: calculation.rows.map((row) => ({ ...row })),
  };
  const index = state.history.findIndex((item) => item.id === id);
  if (index >= 0) state.history[index] = record; else state.history.unshift(record);
  state.currentHistoryId = id; saveState(); showToast("已儲存此局紀錄");
}
function historyPnl(record) {
  if (record.totalPnlCents !== undefined) return number(record.totalPnlCents);
  return (record.players || []).reduce((total, player) => total + number(player.pnlCents ?? player.netCents), 0);
}
function historyFinalChips(record) {
  if (record.totalFinalChips !== undefined) return number(record.totalFinalChips);
  return (record.players || []).reduce((total, player) => total + number(player.finalChips), 0);
}
function renderHistory() {
  if (!state.history.length) { elements.historyContent.innerHTML = `<p class="history-empty">暫時未有歷史紀錄。</p>`; return; }
  const totals = new Map();
  state.history.forEach((record) => {
    const currency = record.currency || state.currency;
    (record.players || []).forEach((player) => {
      const key = `${player.name}\n${currency}`;
      const total = totals.get(key) || { name: player.name, currency, cents: 0 };
      total.cents += number(player.pnlCents ?? player.netCents); totals.set(key, total);
    });
  });
  const leaderboard = [...totals.values()].sort((a, b) => b.cents - a.cents);
  elements.historyContent.innerHTML = `
    <div class="leaderboard"><h3>累計戰績</h3>${leaderboard.map(({ name, cents, currency }) => `<div class="leaderboard-row"><span>${escapeHtml(name)}</span><strong class="numbers ${cents > 0 ? "positive" : cents < 0 ? "negative" : ""}">${formatMoney(cents, true, currency)}</strong></div>`).join("")}</div>
    ${state.history.map((record) => `<details class="history-card"><summary><div class="history-summary"><span><strong>${escapeHtml(record.date || "未填日期")}</strong><small>最終 ${formatNumber(historyFinalChips(record))} 籌碼 · 現金 ${formatMoney(historyPnl(record), true, record.currency || state.currency)}</small></span><span>睇明細</span></div></summary><div class="history-details">
      ${(record.players || []).map((player) => `<div class="history-player"><span>${escapeHtml(player.name)}｜初始 ${formatNumber(player.initialChips)}｜最終 ${formatNumber(player.finalChips)}${player.settled ? "｜已搞掂" : ""}</span><strong class="numbers">${formatMoney(player.pnlCents ?? player.netCents, true, record.currency || state.currency)}</strong></div>`).join("")}
      <button class="text-button history-delete" type="button" data-history-delete="${record.id}">刪除此紀錄</button>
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
    `兌換比例：${formatNumber(state.baseChips)} 籌碼＝${formatMoney(state.baseCashCents)}`,
    `總初始：${formatNumber(calculation.totalInitialChips)} 籌碼`,
    `總最終：${formatNumber(calculation.totalFinalChips)} 籌碼（差額 ${calculation.chipDifference > 0 ? "+" : ""}${formatNumber(calculation.chipDifference)}）`,
    `總現金盈虧：${formatMoney(calculation.totalPnlCents, true)}`,
    "", "【玩家明細】",
  ];
  calculation.rows.forEach((row) => lines.push(`${row.name}｜初始 ${formatNumber(row.initialChips)}｜最終 ${formatNumber(row.finalChips)}｜現金 ${formatMoney(row.pnlCents, true)}｜${row.settled ? "已搞掂" : "未搞掂"}`));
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
  try { await writeClipboard(); showToast("已複製結算文字"); } catch { showToast("複製失敗，請再試一次"); }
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

syncSettings(); renderPlayers(); updateAll();
if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

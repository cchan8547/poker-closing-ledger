export function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function allocateInteger(total, count) {
  if (!count) return [];
  const sign = total < 0 ? -1 : 1;
  const absolute = Math.abs(Math.round(total));
  const base = Math.floor(absolute / count);
  const remainder = absolute % count;
  return Array.from({ length: count }, (_, index) => sign * (base + (index < remainder ? 1 : 0)));
}

export function largestRemainder(rawValues, unit = 1, target = 0) {
  if (!rawValues.length) return [];
  if (!Number.isFinite(unit) || unit <= 0) throw new Error("Rounding unit must be positive");
  const scaled = rawValues.map((value) => value / unit);
  const floors = scaled.map((value) => Math.floor(value + Number.EPSILON));
  const targetUnits = Math.round(target / unit);
  let remaining = targetUnits - sum(floors);
  const order = rawValues.map((_, index) => index).sort((a, b) => {
    const remainderDifference = (scaled[b] - floors[b]) - (scaled[a] - floors[a]);
    if (Math.abs(remainderDifference) > 1e-9) return remainderDifference;
    const magnitudeDifference = Math.abs(rawValues[b]) - Math.abs(rawValues[a]);
    if (Math.abs(magnitudeDifference) > 1e-9) return magnitudeDifference;
    return a - b;
  });
  const result = [...floors];
  const reverseOrder = [...order].reverse();
  let cursor = 0;
  while (remaining > 0) {
    result[order[cursor % order.length]] += 1;
    remaining -= 1;
    cursor += 1;
  }
  while (remaining < 0) {
    result[reverseOrder[cursor % reverseOrder.length]] -= 1;
    remaining += 1;
    cursor += 1;
  }
  return result.map((value) => value * unit);
}

export function distributeExact(total, count) {
  return largestRemainder(Array.from({ length: count }, () => total / count), 1, total);
}

export function proportionalAllocation(total, weights) {
  if (!weights.length) return [];
  const positiveWeights = weights.map((weight) => Math.max(0, weight));
  let weightTotal = sum(positiveWeights);
  if (weightTotal <= 0) return distributeExact(total, weights.length);
  return largestRemainder(positiveWeights.map((weight) => total * weight / weightTotal), 1, total);
}

export function uniqueDisplayNames(players) {
  const normalized = players.map((player) => player.name.trim() || "未命名玩家");
  const counts = new Map();
  normalized.forEach((name) => {
    const key = name.toLocaleLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const seen = new Map();
  return players.map((player, index) => {
    const name = normalized[index];
    const key = name.toLocaleLowerCase();
    if (counts.get(key) === 1) return { id: player.id, name, duplicate: false };
    const occurrence = (seen.get(key) || 0) + 1;
    seen.set(key, occurrence);
    return { id: player.id, name: `${name} (${occurrence})`, duplicate: true };
  });
}

export function optimizeTransfers(players) {
  const debtors = players.filter((player) => player.netCents < 0)
    .map((player) => ({ id: player.id, name: player.name, amount: -player.netCents }));
  const creditors = players.filter((player) => player.netCents > 0)
    .map((player) => ({ id: player.id, name: player.name, amount: player.netCents }));
  const transfers = [];

  const addTransfer = (debtor, creditor, amount) => {
    if (amount > 0 && debtor.id !== creditor.id) {
      transfers.push({ fromId: debtor.id, toId: creditor.id, from: debtor.name, to: creditor.name, cents: amount });
    }
    debtor.amount -= amount;
    creditor.amount -= amount;
  };

  let foundExact = true;
  while (foundExact) {
    foundExact = false;
    const debtor = debtors.find((item) => item.amount > 0);
    if (!debtor) break;
    for (const currentDebtor of debtors.filter((item) => item.amount > 0)) {
      const creditor = creditors.find((item) => item.amount === currentDebtor.amount);
      if (creditor) {
        addTransfer(currentDebtor, creditor, currentDebtor.amount);
        foundExact = true;
        break;
      }
    }
  }

  const remainingDebtors = debtors.filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
  const remainingCreditors = creditors.filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < remainingDebtors.length && creditorIndex < remainingCreditors.length) {
    const debtor = remainingDebtors[debtorIndex];
    const creditor = remainingCreditors[creditorIndex];
    addTransfer(debtor, creditor, Math.min(debtor.amount, creditor.amount));
    if (debtor.amount === 0) debtorIndex += 1;
    if (creditor.amount === 0) creditorIndex += 1;
  }
  return transfers;
}

export function calculateSettlement(state) {
  const players = state.players || [];
  const names = uniqueDisplayNames(players);
  const baseChips = Number(state.baseChips) || 0;
  const baseCashCents = Number(state.baseCashCents) || 0;
  const roundingUnit = Number(state.roundingUnit) || 100;
  const allFilled = players.length > 0 && players.every((player) => player.finalChips !== null && player.finalChips !== "");
  const filledCount = players.filter((player) => player.finalChips !== null && player.finalChips !== "").length;

  const rows = players.map((player, index) => {
    const buyins = player.buyins || [];
    const initialChips = sum(buyins.map((buyin) => Number(buyin.chips) || 0));
    const investedCents = sum(buyins.map((buyin) => Number(buyin.cashCents) || 0));
    const hands = sum(buyins.map((buyin) => Number(buyin.hands) || 0));
    const finalChips = player.finalChips === null || player.finalChips === "" ? null : Number(player.finalChips);
    const chipPnl = finalChips === null ? null : finalChips - initialChips;
    return {
      id: player.id,
      name: names[index].name,
      duplicate: names[index].duplicate,
      hands,
      initialChips,
      investedCents,
      finalChips,
      chipPnl,
      rawGameCents: 0,
      locked: Boolean(player.locked),
    };
  });

  const totalInitialChips = sum(rows.map((row) => row.initialChips));
  const totalFinalChips = allFilled ? sum(rows.map((row) => row.finalChips)) : sum(rows.filter((row) => row.finalChips !== null).map((row) => row.finalChips));
  const chipDifference = allFilled ? totalFinalChips - totalInitialChips : 0;
  const totalPotCents = sum(rows.map((row) => row.investedCents));
  // When buy-ins used different prices, each final chip is worth the table's
  // actual average buy-in value. This keeps a chip-balanced table zero-sum.
  const chipValueCents = totalInitialChips > 0
    ? totalPotCents / totalInitialChips
    : baseChips > 0 ? baseCashCents / baseChips : 0;
  rows.forEach((row) => {
    row.rawGameCents = row.finalChips === null ? 0 : row.finalChips * chipValueCents - row.investedCents;
  });
  const rawGameTotal = sum(rows.map((row) => row.rawGameCents));
  const discrepancyMode = state.discrepancy?.mode || "none";
  const discrepancyPlayerId = state.discrepancy?.playerId || null;
  const needsDiscrepancy = allFilled && chipDifference !== 0;
  const discrepancyResolved = !needsDiscrepancy || (discrepancyMode !== "none" && (discrepancyMode !== "player" || rows.some((row) => row.id === discrepancyPlayerId)));
  const adjustments = rows.map(() => 0);

  if (needsDiscrepancy && discrepancyResolved) {
    const offset = -rawGameTotal;
    if (discrepancyMode === "equal") {
      const allocated = largestRemainder(rows.map(() => offset / rows.length), 1, Math.round(offset));
      allocated.forEach((value, index) => { adjustments[index] = value; });
    } else if (discrepancyMode === "winners") {
      const allocated = proportionalAllocation(Math.round(offset), rows.map((row) => Math.max(0, row.rawGameCents)));
      allocated.forEach((value, index) => { adjustments[index] = value; });
    } else if (discrepancyMode === "player") {
      const index = rows.findIndex((row) => row.id === discrepancyPlayerId);
      if (index >= 0) adjustments[index] = offset;
    }
  }

  const adjustedRawGame = rows.map((row, index) => row.rawGameCents + adjustments[index]);
  const gameCents = largestRemainder(adjustedRawGame, roundingUnit, 0);
  const expenseCents = rows.map(() => 0);
  const expenseBreakdown = [];

  (state.expenses || []).forEach((expense) => {
    const amount = Math.round(Number(expense.amountCents) || 0);
    if (amount <= 0) return;
    const payerIndex = rows.findIndex((row) => row.id === expense.payerId);
    if (payerIndex < 0) return;
    expenseCents[payerIndex] += amount;
    let participantIndexes;
    if (expense.splitMode === "winners") {
      participantIndexes = rows.map((row, index) => row.rawGameCents > 0 ? index : -1).filter((index) => index >= 0);
      if (!participantIndexes.length) participantIndexes = rows.map((_, index) => index);
      const shares = proportionalAllocation(amount, participantIndexes.map((index) => rows[index].rawGameCents));
      participantIndexes.forEach((index, shareIndex) => { expenseCents[index] -= shares[shareIndex]; });
      expenseBreakdown.push({ id: expense.id, title: expense.title, amountCents: amount, payerId: expense.payerId, splitMode: expense.splitMode, participantIds: participantIndexes.map((index) => rows[index].id), shares });
    } else {
      const ids = (expense.participantIds || []).filter((id) => rows.some((row) => row.id === id));
      if (!ids.length) ids.push(...rows.map((row) => row.id));
      participantIndexes = ids.map((id) => rows.findIndex((row) => row.id === id));
      const shares = distributeExact(amount, participantIndexes.length);
      participantIndexes.forEach((index, shareIndex) => { expenseCents[index] -= shares[shareIndex]; });
      expenseBreakdown.push({ id: expense.id, title: expense.title, amountCents: amount, payerId: expense.payerId, splitMode: "equal", participantIds: ids, shares });
    }
  });

  const combinedRaw = rows.map((row, index) => adjustedRawGame[index] + expenseCents[index]);
  const netCents = largestRemainder(combinedRaw, roundingUnit, 0);
  const settlementRows = rows.map((row, index) => ({
    ...row,
    adjustmentCents: adjustments[index],
    gameCents: gameCents[index],
    expenseCents: expenseCents[index],
    netCents: netCents[index],
  }));
  const transfers = optimizeTransfers(settlementRows);
  const lockedFinalChips = sum(settlementRows.filter((row) => row.locked && row.finalChips !== null).map((row) => row.finalChips));

  return {
    rows: settlementRows,
    transfers,
    expenseBreakdown,
    allFilled,
    filledCount,
    totalInitialChips,
    totalFinalChips,
    totalPotCents,
    chipDifference,
    rawGameTotal,
    needsDiscrepancy,
    discrepancyResolved,
    canSettle: allFilled && baseChips > 0 && discrepancyResolved,
    remainingTableChips: totalInitialChips - lockedFinalChips,
    netSum: sum(netCents),
  };
}

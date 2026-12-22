function largestRemainder(rawValues, target) {
  const floors = rawValues.map((value) => Math.floor(value + Number.EPSILON));
  let remaining = Math.round(target) - floors.reduce((total, value) => total + value, 0);
  const order = rawValues.map((_, index) => index).sort((a, b) => {
    const fractionA = rawValues[a] - floors[a];
    const fractionB = rawValues[b] - floors[b];
    const fractionDifference = fractionB - fractionA;
    if (Math.abs(fractionDifference) > 1e-9) return fractionDifference;
    return Math.abs(rawValues[b]) - Math.abs(rawValues[a]) || a - b;
  });
  const result = [...floors];
  const reverseOrder = [...order].reverse();
  let cursor = 0;
  while (remaining > 0) { result[order[cursor % order.length]] += 1; remaining -= 1; cursor += 1; }
  while (remaining < 0) { result[reverseOrder[cursor % reverseOrder.length]] -= 1; remaining += 1; cursor += 1; }
  return result;
}

export function uniqueDisplayNames(players) {
  const normalized = players.map((player) => String(player.name || "").trim() || "未命名玩家");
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

export function calculateSettlement(state) {
  const players = Array.isArray(state.players) ? state.players : [];
  const names = uniqueDisplayNames(players);
  const baseChips = Number(state.baseChips) || 0;
  const baseCashCents = Number(state.baseCashCents) || 0;
  const rows = players.map((player, index) => {
    const initialChips = Math.max(0, Number(player.initialChips) || 0);
    const finalChips = player.finalChips === null || player.finalChips === "" || player.finalChips === undefined
      ? null
      : Math.max(0, Number(player.finalChips) || 0);
    const rawPnlCents = finalChips === null || baseChips <= 0
      ? 0
      : (finalChips - initialChips) * baseCashCents / baseChips;
    return {
      id: player.id,
      name: names[index].name,
      duplicate: names[index].duplicate,
      initialChips,
      finalChips,
      chipPnl: finalChips === null ? null : finalChips - initialChips,
      rawPnlCents,
      pnlCents: finalChips === null ? null : Math.round(rawPnlCents),
      settled: Boolean(player.settled),
    };
  });
  const filledRows = rows.filter((row) => row.finalChips !== null);
  const allFilled = rows.length > 0 && filledRows.length === rows.length;
  const totalInitialChips = rows.reduce((total, row) => total + row.initialChips, 0);
  const totalFinalChips = filledRows.reduce((total, row) => total + row.finalChips, 0);
  if (allFilled && baseChips > 0) {
    const targetPnlCents = Math.round((totalFinalChips - totalInitialChips) * baseCashCents / baseChips);
    const rounded = largestRemainder(rows.map((row) => row.rawPnlCents), targetPnlCents);
    rows.forEach((row, index) => { row.pnlCents = rounded[index]; });
  }
  const totalPnlCents = filledRows.reduce((total, row) => total + row.pnlCents, 0);
  const totalChipPnl = filledRows.reduce((total, row) => total + row.chipPnl, 0);
  return {
    rows,
    allFilled,
    filledCount: filledRows.length,
    totalInitialChips,
    totalFinalChips,
    totalChipPnl,
    totalPnlCents,
    chipDifference: allFilled ? totalFinalChips - totalInitialChips : null,
    canReport: allFilled && baseChips > 0,
  };
}

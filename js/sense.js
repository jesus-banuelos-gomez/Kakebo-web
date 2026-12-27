const day = 86400000;

export function reviewedDays(db) {
  return new Set([
    ...db.transactions.filter((t) => !t.legacy).map((t) => t.date),
    ...(db.noSpend || []),
  ]);
}

export function suggestions(db, events, now, currency) {
  const result = [];
  const days = reviewedDays(db);
  const since = (date) => (Date.parse(now) - Date.parse(date)) / day;
  const add = (category, key, priority, title, detail, target, tone = category) =>
    result.push({ category, id: JSON.stringify([category, key]), priority,
      title, detail, target, tone });

  for (const event of events) {
    const { date, account, label, source } = event;
    const left = -since(date);
    if (account) {
      if (date === now && !depositRecorded(db, event))
        add("income", [account.id, date], 75, "¿Recibiste tu depósito?",
          label, "#agenda");
    } else if (source && left <= 3) {
      const title = left < 0 ? "Revisa esta fecha de pago"
        : left === 0 ? "Pago previsto para hoy"
        : left === 1 ? "Pago previsto para mañana"
        : "Pago previsto en " + left + " días";
      add("payment", [currency, source, date], left < 0 ? 95 : 100 - left * 5,
        title, label + " · " + date.split("-").reverse().join("/"), "#agenda",
        event.card ? "card" : "payment");
    }
  }
  if (db.accounts.length && !days.has(now)) {
    const returning = days.size && ![...days].some((date) => since(date) < 3);
    add("habit", now, 40, returning ? "Retoma tu registro desde hoy" : "¿Cómo estuvo tu día?",
      "Registra una compra o confirma que hoy no gastaste.", ".habit");
  }
  const count = [...days].filter((date) => since(date) >= 0 && since(date) < 7).length;
  if (days.has(now) && [1, 3, 5, 7].includes(count) && (count > 1 || days.size === 1))
    add("reward", now, 30, count === 1 ? "¡Primer día registrado!" :
      "¡Llevas " + count + " de 7 días registrados!",
      "También cuentan los días que confirmas sin gastos.", ".habit",
      count === 7 ? "streak" : "reward");
  return result.sort((a, b) => b.priority - a.priority);
}

export function depositRecorded(db, event) {
  return db.transactions.some((t) => t.type === "income" &&
    t.date === event.date && t.account === event.account.id);
}

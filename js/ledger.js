// Montos internos en centavos. Los saldos se recalculan desde el registro original.
export const types = {
  cash: "Efectivo",
  pay: "Nómina",
  debit: "Débito",
  saving: "Ahorro",
  digital: "Cuenta digital",
  smart: "Smart Cash",
  voucher: "Vales de despensa",
  card: "Tarjeta de crédito",
  line: "Línea de crédito",
  loan: "Préstamo personal",
  investment: "Inversión bursátil",
};
export const kinds = {
  expense: "Gasto",
  income: "Ingreso",
  payment: "Pago de deuda",
  transfer: "Transferencia",
};
export const currencies = ["MXN", "USD", "EUR", "GBP", "JPY"];
export const debt = (a) => ["card", "line", "loan"].includes(a.type);
export const liquid = (a) => !debt(a) && a.type !== "voucher";
export const today = () => {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
export function ageAt(birth, date = today()) {
  return (
    Number(date.slice(0, 4)) -
    Number(birth.slice(0, 4)) -
    Number(date.slice(5) < birth.slice(5))
  );
}
export function greeting(profile) {
  return profile
    ? "¡Hola, " + (profile.nickname || profile.firstName) + "!"
    : "Tu resumen";
}
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
export function validDate(d) {
  return (
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d
  );
}
export function addMonths(date, n) {
  const d = new Date(date + "T12:00Z"),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n + 1, 0);
  d.setUTCDate(Math.min(day, d.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
export const money = (n, c = "MXN") =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: c,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
export const sum = (list, fn) => list.reduce((s, x) => s + fn(x), 0);
const amount = (n) => Number.isSafeInteger(n) && n >= 0 && n < 1e13;
const word = (x) => typeof x === "string" && x.trim() && x.length <= 500;
const id = (x) => typeof x === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
const term = (p) =>
  Number.isInteger(p.months) &&
  p.months >= 1 &&
  p.months <= 120 &&
  validDate(p.first) &&
  p.amount >= p.months;
export const order = (a, b) => a.date.localeCompare(b.date);
export function plans(db, a) {
  return [
    ...a.plans,
    ...db.transactions.filter((t) => t.account === a.id && t.months),
  ].map((p) => {
    const paid = sum(
      db.transactions.filter((t) => t.plan === p.id),
      (t) => t.amount - t.fee,
    );
    const remaining = p.amount - paid;
    // El importe del banco es la referencia. Ajustar la última cuota al saldo real.
    const installment = p.quota || Math.ceil(p.amount / p.months);
    let covered = 0;
    const schedule = [];
    for (let i = 1; i <= p.months; i++) {
      const target =
        i === p.months
          ? p.amount
          : p.quota
            ? Math.min(i * installment, p.amount)
            : Math.ceil((i * p.amount) / p.months);
      const due = target - Math.max(covered, paid);
      if (due > 0) schedule.push({ date: addMonths(p.first, i - 1), due });
      covered = target;
    }
    return {
      ...p,
      remaining,
      paid,
      installment,
      schedule,
      next: schedule[0]?.date,
      due: schedule[0]?.due || 0,
    };
  });
}
// En cuotas fijas el saldo representa pagos pactados, incluidos sus costos.
export function loanStatus(a, balance) {
  const paid = a.loanTotal - balance;
  const completed = Math.floor(paid / a.payment);
  const due = a.dates[completed - a.paidCount];
  return {
    paid,
    completed,
    due,
    amount: Math.min(balance, a.payment - (paid % a.payment)),
  };
}
export function loanGroups(accounts, balances) {
  const groups = new Map();
  for (const a of accounts) {
    if (!a.loanTotal || !balances.get(a.id)) continue;
    const { due, amount } = loanStatus(a, balances.get(a.id));
    const key = JSON.stringify([a.bank, a.currency, due]);
    const group = groups.get(key) || {
      bank: a.bank,
      currency: a.currency,
      date: due,
      amount: 0,
      parts: [],
    };
    group.parts.push({ id: a.id, amount });
    group.amount += amount;
    groups.set(key, group);
  }
  return [...groups.values()];
}
export function compute(db) {
  check(
    db?.version === 1 &&
      Array.isArray(db.accounts) &&
      Array.isArray(db.transactions),
    "Respaldo incompatible.",
  );
  check(
    db.noSpend === undefined ||
      (Array.isArray(db.noSpend) &&
        db.noSpend.every((d) => validDate(d) && d <= today())),
    "Registro de hábitos inválido.",
  );
  if (db.profile !== undefined) {
    const p = db.profile;
    check(
      p &&
        [p.firstName, p.lastName].every((s) => word(s) && s.length <= 120) &&
        (p.nickname === undefined ||
          (typeof p.nickname === "string" && p.nickname.length <= 120)),
      "Escribe tu nombre y apellido.",
    );
    check(
      validDate(p.birth) && p.birth <= today(),
      "Revisa tu fecha de nacimiento. No puede ser posterior a hoy.",
    );
  }
  const accounts = new Map(),
    balances = new Map(),
    ids = new Set(),
    pending = new Map();
  function unique(x) {
    check(id(x) && !ids.has(x), "Identificador inválido o repetido.");
    ids.add(x);
  }
  for (const a of db.accounts) {
    unique(a.id);
    check(
      typeof a.type === "string" &&
        Object.hasOwn(types, a.type) &&
        word(a.name) &&
        word(a.bank) &&
        currencies.includes(a.currency) &&
        validDate(a.date) &&
        a.date <= today() &&
        amount(a.initial) &&
        Array.isArray(a.plans),
      "Revisa la cuenta y su saldo inicial.",
    );
    for (const k of [
      "limit",
      "minimum",
      "full",
      "payment",
      "original",
      "expected",
      "statement",
      "combined",
      "interest",
    ])
      if (a[k] != null) check(amount(a[k]), "Importe de cuenta inválido.");
    for (const k of ["due", "cut"])
      if (a[k]) check(validDate(a[k]), "Fecha inválida.");
    if (a.rate != null)
      check(Number.isFinite(a.rate) && a.rate >= 0, "Tasa inválida.");
    if (a.weekday != null)
      check(
        Number.isInteger(a.weekday) && a.weekday >= 0 && a.weekday <= 6,
        "Día inválido.",
      );
    if (a.frequency)
      check(
        ["Semanal", "Quincenal", "Mensual"].includes(a.frequency),
        "Frecuencia inválida.",
      );
    if (debt(a)) check(validDate(a.due), "Revisa el vencimiento.");
    if (a.type === "card")
      check(
        validDate(a.cut) && amount(a.full) && amount(a.minimum),
        "Falta información del estado de cuenta.",
      );
    if (a.type === "card") {
      check(
        a.history == null || Array.isArray(a.history),
        "Historial de cortes inválido.",
      );
      for (const h of [a, ...(a.history || [])]) {
        check(
          validDate(h.cut) &&
            validDate(h.due) &&
            amount(h.full) &&
            (h.statement == null || amount(h.statement)),
          "Corte inválido.",
        );
        if (h.openingDue != null)
          check(
            amount(h.openingDue) && h.openingDue <= h.full,
            "El pendiente al iniciar debe estar entre cero y el pago para no generar intereses.",
          );
      }
    }
    if (["line", "card"].includes(a.type))
      check(amount(a.limit) && a.limit > 0, "Falta el límite de crédito.");
    if (["line", "loan"].includes(a.type))
      check(amount(a.payment), "Falta el importe de pago.");
    if (a.type === "loan")
      check(amount(a.original) && a.original > 0, "Falta el capital original.");
    if (a.loanTotal !== undefined) {
      check(
        a.type === "loan" &&
          amount(a.loanTotal) &&
          a.loanTotal >= a.original &&
          Number.isInteger(a.count) &&
          a.count > 0 &&
          a.count <= 360 &&
          Number.isInteger(a.paidCount) &&
          a.paidCount >= 0 &&
          a.paidCount < a.count &&
          a.payment > 0 &&
          a.count * a.payment === a.loanTotal &&
          a.initial === a.loanTotal - a.paidCount * a.payment,
        "Revisa el total, el importe de la mensualidad y las cuotas pagadas.",
      );
      check(
        Array.isArray(a.dates) &&
          a.dates.length === a.count - a.paidCount &&
          a.due === a.dates[0] &&
          a.dates.every((d, i) => validDate(d) && (!i || d > a.dates[i - 1])),
        "Revisa las fechas de las mensualidades. Deben ir en orden.",
      );
    } else if (a.original)
      check(
        a.initial <= a.original,
        "El capital pendiente supera el monto original.",
      );
    if (a.limit) check(a.initial <= a.limit, "El saldo supera el límite.");
    accounts.set(a.id, a);
    balances.set(a.id, a.initial);
    for (const p of a.plans) {
      unique(p.id);
      check(
        a.type === "card" && word(p.description) && amount(p.amount) && term(p),
        "Revisa las mensualidades pendientes.",
      );
      if (p.original != null)
        check(
          amount(p.original) && p.original >= p.amount,
          "El saldo del plan supera su importe original.",
        );
      if (p.quota != null)
        check(
          amount(p.quota) && p.quota > 0 && p.quota * (p.months - 1) < p.amount,
          "Revisa la cuota y el número de meses. La última cuota debe conservar un saldo.",
        );
      if (p.term != null || p.billed != null)
        check(
          Number.isInteger(p.term) &&
            Number.isInteger(p.billed) &&
            p.term <= 120 &&
            p.billed >= 0 &&
            p.term > p.billed &&
            p.months <= p.term,
          "Revisa el plazo original y la cuota facturada.",
        );
      if (p.bought) check(validDate(p.bought), "Fecha de compra inválida.");
      pending.set(p.id, { account: a.id, left: p.amount });
    }
    check(
      sum(a.plans, (p) => p.amount) <= a.initial,
      "Los planes iniciales deben estar incluidos en la deuda inicial.",
    );
  }
  for (const t of db.transactions) {
    unique(t.id);
    check(
      typeof t.type === "string" &&
        Object.hasOwn(kinds, t.type) &&
        word(t.description) &&
        validDate(t.date) &&
        amount(t.amount) &&
        t.amount > 0 &&
        amount(t.fee) &&
        t.fee <= t.amount,
      "Movimiento inválido.",
    );
    if (t.parts !== undefined) {
      check(
        t.type === "payment" &&
          t.account &&
          !t.to &&
          !t.plan &&
          !t.fee &&
          Array.isArray(t.parts) &&
          t.parts.length >= 2 &&
          t.parts.every(
            (p) => p && id(p.id) && amount(p.amount) && p.amount > 0,
          ) &&
          new Set(t.parts.map((p) => p.id)).size === t.parts.length &&
          sum(t.parts, (p) => p.amount) === t.amount,
        "Revisa el desglose del pago conjunto.",
      );
    }
    check(t.type === "payment" || !t.fee, "Comisión sin pago.");
    if (t.months != null)
      check(
        t.type === "expense" && t.months >= 2 && term(t) && t.first >= t.date,
        "Revisa plazo y primera mensualidad.",
      );
    if (!t.account)
      check(
        t.legacy === true &&
          ["expense", "income"].includes(t.type) &&
          !t.months &&
          !t.to &&
          !t.plan,
        "Falta una cuenta.",
      );
    else
      check(
        !t.legacy && t.date <= today(),
        "Registra únicamente movimientos realizados.",
      );
  }
  for (const t of db.transactions.slice().sort(order)) {
    if (!t.account) continue;
    const a = accounts.get(t.account),
      b = accounts.get(t.to),
      pair = ["payment", "transfer"].includes(t.type);
    if (t.parts) {
      const bank = accounts.get(t.parts[0].id)?.bank;
      check(
        a && liquid(a) && a.date <= t.date && balances.get(a.id) >= t.amount,
        "Revisa la fecha y el saldo de la cuenta de origen del pago conjunto.",
      );
      for (const part of t.parts) {
        const loan = accounts.get(part.id);
        check(
          loan?.loanTotal &&
            loan.bank === bank &&
            loan.currency === a.currency &&
            loan.date <= t.date &&
            balances.get(part.id) >= part.amount,
          "Revisa las cuentas, fechas y saldos del pago conjunto.",
        );
        balances.set(part.id, balances.get(part.id) - part.amount);
      }
      balances.set(a.id, balances.get(a.id) - t.amount);
      continue;
    }
    check(
      a &&
        (!pair
          ? !t.to
          : b &&
            liquid(a) &&
            a.id !== b.id &&
            a.currency === b.currency &&
            (t.type === "payment" ? debt(b) : liquid(b))),
      "Revisa origen, destino y moneda.",
    );
    check(
      t.date >= a.date && (!b || t.date >= b.date),
      "La fecha es anterior al saldo inicial de una cuenta.",
    );
    check(t.type !== "income" || !debt(a), "Elige una cuenta de depósito.");
    check(
      t.type !== "expense" || a.type !== "loan",
      "El préstamo no admite compras.",
    );
    if (t.months) {
      check(a.type === "card", "Los MSI requieren una tarjeta.");
      pending.set(t.id, { account: a.id, left: t.amount });
    }
    if (t.plan) {
      const p = pending.get(t.plan);
      check(
        t.type === "payment" &&
          p &&
          p.account === b.id &&
          p.left >= t.amount - t.fee,
        "Revisa el plan y su saldo pendiente.",
      );
      p.left -= t.amount - t.fee;
    }
    balances.set(
      a.id,
      balances.get(a.id) + (debt(a) || t.type === "income" ? 1 : -1) * t.amount,
    );
    if (b)
      balances.set(
        b.id,
        balances.get(b.id) + (debt(b) ? t.fee - t.amount : t.amount),
      );
    for (const x of b ? [a, b] : [a]) {
      const n = balances.get(x.id);
      check(
        amount(n),
        "Saldo insuficiente o pago excesivo en " +
          x.name +
          ". Revisa el historial.",
      );
      if (debt(x) && x.limit)
        check(n <= x.limit, "Se supera el límite de " + x.name + ".");
      if (x.type === "card")
        check(
          n >=
            sum(
              [...pending.values()].filter((p) => p.account === x.id),
              (p) => p.left,
            ),
          "El pago supera la deuda fuera de los planes. Verifica el saldo pendiente de cada plan y la distribución del abono con tu banco.",
        );
    }
  }
  return balances;
}
export function summary(db, period, currency) {
  const accounts = db.accounts.filter((a) => a.currency === currency);
  const rows = db.transactions.filter(
    (t) =>
      t.date.startsWith(period) &&
      (t.account
        ? accounts.some((a) => a.id === t.account)
        : currency === "MXN"),
  );
  return {
    rows,
    income: sum(rows, (t) => (t.type === "income" ? t.amount : 0)),
    expense: sum(rows, (t) => (t.type === "expense" ? t.amount : t.fee)),
  };
}
// El estado es una referencia. Solo las compras y los abonos modifican la deuda.
export function billingCycle(db, a) {
  const partial = a.date > a.cut;
  const rows = db.transactions.filter((t) => t.date > a.cut);
  const charges = sum(
    rows.filter((t) => t.type === "expense" && t.account === a.id),
    (t) => t.amount,
  );
  const payments = rows.filter((t) => t.type === "payment" && t.to === a.id);
  const reduction = (t) => t.amount - t.fee;
  const paid = sum(payments, reduction);
  const inTime = sum(
    payments.filter((t) => !t.plan && t.date <= a.due),
    reduction,
  );
  const base = partial ? a.openingDue : a.full;
  const remaining =
    base == null || a.date > a.due ? null : Math.max(0, base - inTime);
  const balanceAtCut = partial
    ? null
    : a.initial +
      sum(
        db.transactions.filter((t) => t.date <= a.cut),
        (t) =>
          t.account === a.id && t.type === "expense"
            ? t.amount
            : t.to === a.id && t.type === "payment"
              ? -reduction(t)
              : 0,
      );
  return { charges, paid, inTime, partial, remaining, balanceAtCut };
}
// Los importes son alternativas del mismo corte. No se suman entre sí.
export function paymentTargets(db, card, date, editingId) {
  if (!date || date <= card.cut || date > card.due || date < card.date)
    return [];
  const rows = db.transactions.filter(
    (t) => t.id !== editingId && t.date <= date,
  );
  const cycle = billingCycle({ transactions: rows }, card);
  if (cycle.remaining == null) return [];
  const targets = [["Para no generar intereses", cycle.remaining]];
  // Si falta historial, solo conocemos el pendiente que confirmó el usuario.
  if (!cycle.partial) {
    if (card.combined != null)
      targets.push([
        "Mínimo con mensualidades",
        Math.max(0, card.combined - cycle.inTime),
      ]);
    targets.push(["Mínimo", Math.max(0, card.minimum - cycle.inTime)]);
  }
  return targets;
}
export function statementHistory(a, next) {
  const prior = a.history || [];
  if (!a.id || a.type !== "card" || a.cut === next.cut) return prior;
  const { cut, due, full, statement, openingDue, interest, rate } = a;
  return [
    ...prior.filter((h) => h.cut !== cut && h.cut !== next.cut),
    { cut, due, full, statement, openingDue, interest, rate },
  ].sort((x, y) => y.cut.localeCompare(x.cut));
}

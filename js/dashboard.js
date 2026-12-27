import { notifications } from "./notifications.js";
import { depositRecorded } from "./sense.js";
import { habit } from "./habit.js";
import {
  greeting,
  loanGroups,
  addMonths,
  billingCycle,
  today,
  summary,
  sum,
  liquid,
  debt,
  money,
  plans,
  order,
} from "./ledger.js";
import {
  $,
  accountLabel,
  template,
  button,
  dateText,
  currencyPicker,
  val,
} from "./ui.js";
import { editTransaction } from "./transaction.js";
function nextDeposit(a) {
  const date = new Date(today() + "T12:00Z");
  if (a.type === "pay" && a.weekday != null)
    date.setUTCDate(
      date.getUTCDate() + ((a.weekday - date.getUTCDay() + 7) % 7),
    );
  else if (a.type === "voucher") {
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 3) % 7));
    if (date.toISOString().slice(0, 10) < today()) {
      date.setUTCMonth(date.getUTCMonth() + 2, 0);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 3) % 7));
    }
  } else return;
  return date.toISOString().slice(0, 10);
}
function bars(items, fmt, maximum, showShare = false) {
  const max = maximum || Math.max(1, ...items.map((x) => x.amount));
  return items.map(({ label, amount, tone }) => {
    const row = template("balanceBar");
    row.querySelector(".balance-bar").classList.add(tone);
    row.querySelector("span").textContent = label;
    if (showShare && maximum > 0) {
      const share = document.createElement("em");
      share.textContent = (amount / maximum).toLocaleString("es-MX", {
        style: "percent", maximumFractionDigits: 1,
      });
      row.querySelector("span").append(share);
    }
    row.querySelector("b").textContent = fmt(amount);
    const meter = row.querySelector("meter");
    meter.max = max;
    meter.value = amount;
    return row;
  });
}
function monthChart(db, c, fmt, end, selectPeriod) {
  const el = $("#trend");
  el.replaceChildren();
  const months = Array.from({ length: 6 }, (_, i) => {
    const date = addMonths(end + "-01", i - 5);
    const key = date.slice(0, 7);
    const label = new Date(date + "T12:00Z")
      .toLocaleDateString("es-MX", { month: "short", timeZone: "UTC" })
      .slice(0, 3);
    return { key, label, ...summary(db, key, c) };
  });
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
  for (const m of months) {
    const text =
      m.key + " · Ingresos " + fmt(m.income) + " · Gastos " + fmt(m.expense);
    const b = button(m.label, () => selectPeriod(m.key), "month-bar");
    b.dataset.period = m.key;
    b.title = text;
    b.setAttribute("aria-label", text);
    const chart = template("monthBar");
    for (const rect of chart.querySelectorAll("rect")) {
      const height = (88 * m[rect.dataset.kind]) / max;
      rect.setAttribute("y", 92 - height);
      rect.setAttribute("height", height);
    }
    b.prepend(chart);
    el.append(b);
  }
}
function spending(rows, fmt) {
  const totals = new Map();
  for (const t of rows) {
    const amount = t.type === "expense" ? t.amount : t.fee;
    if (!amount) continue;
    const label =
      t.type === "expense" ? t.description.trim() : "Cargos de pagos";
    const key = label.toLowerCase().replace(/\s+/g, " ");
    const group = totals.get(key) || { label, amount: 0, tone: "out" };
    group.amount += amount;
    totals.set(key, group);
  }
  const items = [...totals.values()].sort((a, b) => b.amount - a.amount);
  const box = $("#spending");
  box.hidden = !items.length;
  box.open = false;
  $("#topExpenses").replaceChildren(
    ...bars(
      items.slice(0, 5),
      fmt,
      sum(items, (x) => x.amount),
    ),
  );
  $("#otherExpenses").hidden = items.length <= 5;
  $("#otherExpenses").textContent =
    "Resto · " + fmt(sum(items.slice(5), (x) => x.amount));
}
export function dashboard(db, balances) {
  $("main h1").textContent = greeting(db.profile);
  const date = $("#home-date");
  date.dateTime = today();
  date.textContent = new Date(date.dateTime + "T12:00").toLocaleDateString("es-MX", {
    weekday: "long", day: "numeric", month: "long",
  });
  const c = currencyPicker(),
    fmt = (n) => money(n, c);
  const accounts = db.accounts.filter((a) => a.currency === c),
    total = (filter) => sum(accounts.filter(filter), (a) => balances.get(a.id));
  $("#available").textContent = fmt(total(liquid));
  $("#vouchers").textContent = fmt(total((a) => a.type === "voucher"));
  $("#debts").textContent = fmt(total(debt));
  if (!accounts.length) {
    const shortcut = $(".hero .cta");
    shortcut.href = "cuentas.html#new";
    shortcut.querySelector("span").textContent = "Crear cuenta en " + c;
  }
  $("#month").value = today().slice(0, 7);
  habit(db);
  for (const [name, filter, tone] of [
    ["Disponible", liquid, "in"],
    ["Vales", (a) => a.type === "voucher", "voucher"],
    ["Deudas", debt, "out"],
  ]) {
    const items = accounts
      .filter(filter)
      .map((a) => ({
        label: accountLabel(a, accounts),
        amount: balances.get(a.id),
        tone,
      }))
      .sort((a, b) => b.amount - a.amount);
    if (!items.length) continue;
    if (tone === "in") {
      $("#holdings").append(...bars(items, fmt, total(filter), true));
      continue;
    }
    const group = document.createElement("h3");
    group.className = "group-total";
    group.textContent = name;
    $("#holdings").append(group, ...bars(items, fmt, total(filter)));
  }
  const note = $("#holdingNote");
  if (!accounts.length) note.textContent = "Aún no tienes cuentas en " + c + ".";
  else if (!accounts.some(liquid))
    note.textContent = "No tienes cuentas de saldo disponible en " + c + ".";
  else if (accounts.some((a) => !liquid(a)))
    note.textContent = "Vales y deudas no se incluyen en el disponible.";
  if (db.accounts.length > accounts.length)
    note.textContent += " Cambia la moneda para ver tus otras cuentas.";
  note.hidden = !note.textContent;
  function render() {
    for (const btn of $("#trend").children)
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset.period === val("month")),
      );
    const { income, expense, rows } = summary(
      db,
      val("month") || today().slice(0, 7),
      c,
    );
    const net = income - expense;
    const note =
      !income && !expense
        ? "Sin ingresos ni gastos registrados en este mes."
        : net < 0
          ? "Los gastos superan los ingresos registrados."
          : income
            ? new Intl.NumberFormat("es-MX", {
                style: "percent",
                maximumFractionDigits: 1,
              }).format(net / income) + " de tus ingresos quedó sin gastar."
            : "";
    $("#monthIncome").textContent = fmt(income);
    $("#monthExpense").textContent = fmt(expense);
    $("#monthNet").textContent = fmt(net);
    $(".net-box").classList.toggle("negative", net < 0);
    $(".net-box small").textContent = note;
    $("#legacyNote").hidden = !rows.some((t) => t.legacy);
    spending(rows, fmt);
  }
  function refresh() {
    const picker = $("#month");
    if (!picker.value) picker.value = today().slice(0, 7);
    monthChart(db, c, fmt, picker.value, (key) => {
      picker.value = key;
      render();
    });
    render();
  }
  $("#month").onchange = refresh;
  refresh();
  const events = loanGroups(accounts, balances).map((g) => ({
    source: g.parts.map((p) => p.id).sort(),
    date: g.date,
    amount: g.amount,
    label:
      (g.parts.length > 1 ? g.bank + " · Pago conjunto · " : "") +
      g.parts
        .map((p) =>
          accountLabel(
            accounts.find((a) => a.id === p.id),
            accounts,
          ),
        )
        .join(" + "),
  }));
  for (const a of accounts) {
    if (!a.loanTotal && debt(a) && balances.get(a.id) > 0) {
      const cycle = a.type === "card" ? billingCycle(db, a) : null;
      if (a.due && cycle?.remaining !== 0)
        events.push({
          date: a.due,
          source: a.id,
          card: a.type === "card",
          label:
            a.name +
            " · " +
            (a.type === "card"
              ? cycle.remaining == null
                ? "verifica el pendiente en BBVA"
                : a.due < today()
                  ? "estimado al vencimiento · revisa abonos"
                  : "pendiente estimado del corte"
              : "próximo pago"),
          amount: cycle ? cycle.remaining : a.payment,
        });
      if (a.cut) events.push({ date: a.cut, label: a.name + " · corte" });
      for (const p of plans(db, a))
        if (p.remaining)
          events.push({
            date: p.next,
            source: p.id,
            label: p.description + " · cuota MSI",
            amount: p.due,
          });
    }
    const date = nextDeposit(a);
    if (date)
      events.push({
        date,
        label: a.name + " · depósito previsto",
        amount: a.expected,
        account: a,
      });
  }
  $("#emptyAgenda").hidden = Boolean(events.length);
  $("#agendaNote").hidden = !events.length;
  for (const e of events.sort(order)) {
    const row = template("eventRow").querySelector(".entry");
    row.querySelector("small").textContent =
      dateText(e.date) + (e.date < today() ? " · Revisar" : "");
    row.querySelector("span").append(e.label);
    row.querySelector("b").textContent = e.amount != null ? fmt(e.amount) : "";
    if (
      e.account &&
      e.date === today() &&
      !depositRecorded(db, e)
    )
      row.append(
        button(
          "Registrar depósito",
          () =>
            editTransaction(db, {
              account: e.account.id,
              type: "income",
              amount: e.amount,
              description: e.account.name,
            }),
          "link",
        ),
      );
    $("#agenda").append(row);
  }
  notifications(db, events, c);
}

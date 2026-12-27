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
  esc,
  heading,
  button,
  dateText,
  currencyPicker,
  input,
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
function bars(items, fmt, maximum) {
  const max = maximum || Math.max(1, ...items.map((x) => x.amount));
  return items
    .map(
      ({ label, amount, tone }) =>
        `<div class="balance-bar ${tone}"><div class="row"><span>${esc(label)}</span><b>${fmt(amount)}</b></div><meter aria-hidden="true" min="0" max="${max}" value="${amount}"></meter></div>`,
    )
    .join("");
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
    const rect = (x, value, color) => {
      const h = (88 * value) / max;
      return `<rect x="${x}" y="${92 - h}" width="12" height="${h}" rx="3" fill="${color}"/>`;
    };
    b.insertAdjacentHTML(
      "afterbegin",
      `<svg aria-hidden="true" viewBox="0 0 36 96"><path d="M1 93H35" stroke="#dfe6dd"/>${rect(4, m.income, "#227961")}${rect(20, m.expense, "#cd6044")}</svg>`,
    );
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
  return items.length
    ? "<details><summary>Gastos por descripción</summary>" +
        bars(
          items.slice(0, 5),
          fmt,
          sum(items, (x) => x.amount),
        ) +
        (items.length > 5
          ? "<p>Resto · " + fmt(sum(items.slice(5), (x) => x.amount)) + "</p>"
          : "") +
        "</details>"
    : "";
}
export function dashboard(db, balances) {
  heading(esc(greeting(db.profile)), "Saldos de hoy y actividad por mes.");
  const c = currencyPicker(),
    fmt = (n) => money(n, c);
  const accounts = db.accounts.filter((a) => a.currency === c),
    total = (filter) => sum(accounts.filter(filter), (a) => balances.get(a.id));
  const block = document.createElement("section");
  block.innerHTML = `<article class="hero"><small>Disponible · ${c}</small><strong class="amount">${fmt(total(liquid))}</strong><div class="split"><div>Vales<small>${fmt(total((a) => a.type === "voucher"))}</small></div><div>Deuda total<small>${fmt(total(debt))}</small></div></div><div class="actions"><a class="cta" href="${accounts.length ? "add.html#new" : "cuentas.html#new"}">+ ${accounts.length ? "Movimiento" : "Primera cuenta en " + c}</a><a href="cuentas.html">Mis cuentas →</a></div></article>
<div class="grid" id="overview"><article><div class="head"><h2>Balance mensual</h2>${input("month", "Periodo", today().slice(0, 7), "month")}</div><div class="chart-key"><span>Ingresos</span><span>Gastos</span></div><div id="trend" aria-label="Comparación de seis meses"></div><div id="totals" aria-live="polite"></div></article>
<article><div class="head"><h2>Mis cuentas hoy</h2><a href="cuentas.html#new">+ Cuenta</a></div><div id="holdings"></div></article></div>
<div class="grid" id="planning"><article><h2>Agenda</h2><div id="agenda"></div></article></div>`;
  $("main").append(block);
  habit(db, block);
  $("#planning").prepend(block.querySelector(".habit"));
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
    if (items.length)
      $("#holdings").insertAdjacentHTML(
        "beforeend",
        '<div class="row group-total"><strong>' +
          name +
          "</strong><strong>" +
          fmt(total(filter)) +
          "</strong></div>" +
          bars(items, fmt, total(filter)),
      );
  }
  $("#holdings").insertAdjacentHTML(
    "beforeend",
    accounts.length
      ? "<p>Las barras muestran la parte de cada cuenta dentro de su grupo.</p>"
      : "<p>Agrega tus cuentas para comparar saldos y deudas en " + c + ".</p>",
  );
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
    $("#totals").innerHTML =
      `<div class="monthly-numbers"><div>Ingresos<b>${fmt(income)}</b></div><div>Gastos<b>${fmt(expense)}</b></div></div><div class="net-box ${net < 0 ? "negative" : ""}"><div class="row"><strong>Balance del mes</strong><strong>${fmt(net)}</strong></div><small>${note}</small></div>` +
      spending(rows, fmt) +
      "<small>Solo movimientos registrados. Las compras a meses cuentan al comprar. Los traspasos y el pago de capital no son gastos.</small>" +
      (rows.some((t) => t.legacy)
        ? "<p>Incluye registros anteriores sin cuenta. Estos no cambian tus saldos.</p>"
        : "");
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
  if (!events.length)
    $("#agenda").innerHTML =
      "<p>Configura tus fechas de pago o depósito en Cuentas.</p>";
  for (const e of events.sort(order)) {
    const row = document.createElement("div");
    row.className = "entry";
    row.innerHTML =
      '<div class="row"><span><small>' +
      dateText(e.date) +
      (e.date < today() ? " · Revisar" : "") +
      "</small>" +
      esc(e.label) +
      "</span><b>" +
      (e.amount != null ? fmt(e.amount) : "") +
      "</b></div>";
    if (
      e.account &&
      e.date === today() &&
      !db.transactions.some(
        (t) =>
          t.type === "income" &&
          t.date === e.date &&
          t.account === e.account.id,
      )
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
  if (events.length)
    $("#agenda").insertAdjacentHTML(
      "beforeend",
      "<p>Recordatorios sin cargos automáticos. Actualiza vencimientos en Cuentas. Las cuotas MSI pueden estar incluidas en el pago de tu tarjeta.</p>",
    );
}

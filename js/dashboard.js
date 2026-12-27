import { habit } from "./habit.js";
import {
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
  esc,
  heading,
  button,
  dateText,
  currencyPicker,
  input,
  val,
} from "./ui.js";
import { editTransaction, historyList } from "./transaction.js";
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
export function dashboard(db, balances) {
  heading("Tu resumen", "Saldos de hoy y actividad por mes.");
  const c = currencyPicker(),
    fmt = (n) => money(n, c);
  const accounts = db.accounts.filter((a) => a.currency === c),
    total = (filter) => sum(accounts.filter(filter), (a) => balances.get(a.id));
  const block = document.createElement("section");
  block.innerHTML = `<article class="hero"><small>Disponible · ${c}</small><strong class="amount">${fmt(total(liquid))}</strong><div class="split"><div>Vales<small>${fmt(total((a) => a.type === "voucher"))}</small></div><div>Deuda total<small>${fmt(total(debt))}</small></div></div><div class="actions"><a class="cta" href="${accounts.length ? "add.html#new" : "cuentas.html#new"}">+ ${accounts.length ? "Movimiento" : "Primera cuenta en " + c}</a><a href="cuentas.html">Mis cuentas →</a></div></article>
<div class="grid"><article><div class="head"><h2>Balance mensual</h2>${input("month", "Periodo", today().slice(0, 7), "month")}</div><div id="totals"></div></article>
<article><h2>Agenda</h2><div id="agenda"></div></article></div>
<article><div class="head"><h2>Últimos movimientos</h2><a href="add.html">Ver todos →</a></div><div id="recent"></div></article>`;
  $("main").append(block);
  habit(db, block);
  function render() {
    const { income, expense, rows } = summary(
      db,
      val("month") || today().slice(0, 7),
      c,
    );
    $("#totals").innerHTML =
      `<div class="row">Ingresos<b class="income">${fmt(income)}</b></div><div class="row">Gastos<b class="expense">${fmt(expense)}</b></div><div class="row">Diferencia<b>${fmt(income - expense)}</b></div>` +
      (rows.some((t) => t.legacy)
        ? "<p>Incluye registros anteriores sin cuenta. Estos no cambian tus saldos.</p>"
        : "");
    historyList(
      $("#recent"),
      db,
      rows
        .slice()
        .reverse()
        .sort((a, b) => order(b, a))
        .slice(0, 5)
        .reverse(),
      false,
    );
  }
  $("#month").onchange = render;
  render();
  const events = [];
  for (const a of accounts) {
    if (debt(a) && balances.get(a.id) > 0) {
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

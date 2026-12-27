import {
  kinds,
  liquid,
  debt,
  money,
  today,
  plans,
  order,
  summary,
} from "./ledger.js";
import {
  $,
  esc,
  heading,
  form,
  select,
  input,
  num,
  day,
  val,
  cents,
  uuid,
  button,
  actions,
  commit,
  discard,
  accountLabel,
  dateText,
  currencyPicker,
} from "./ui.js";
export function editTransaction(db, t = {}) {
  if (!db.accounts.length && !t.legacy) {
    location.href = "cuentas.html#new";
    return;
  }
  const find = (id) => db.accounts.find((a) => a.id === id);
  const list = (accounts) => [
    ["", "Selecciona una cuenta"],
    ...accounts.map((a) => [a.id, accountLabel(a, db.accounts)]),
  ];
  form(
    t.id ? "Editar movimiento" : "Nuevo movimiento",
    select("type", "Operación", Object.entries(kinds), t.type || "expense") +
      '<div id="from"></div><div id="destination"></div>' +
      num("amount", "Importe total", t.amount, true, 0.01) +
      input("description", "Descripción", t.description) +
      day("date", "Fecha", t.date) +
      '<div id="details"></div>',
    () => {
      const next = {
        id: t.id || uuid(),
        type: val("type"),
        description: val("description"),
        amount: cents("amount"),
        date: val("date"),
        fee: cents("fee"),
      };
      if (val("account") === "old") next.legacy = true;
      else next.account = val("account");
      if (val("to")) next.to = val("to");
      if (val("plan")) next.plan = val("plan");
      if (val("months")) {
        next.months = Number(val("months"));
        next.first = val("first");
      }
      commit({
        ...db,
        ...(db.noSpend && (next.type === "expense" || next.fee)
          ? { noSpend: db.noSpend.filter((d) => d !== next.date) }
          : {}),
        transactions: t.id
          ? db.transactions.map((x) => (x.id === t.id ? next : x))
          : [...db.transactions, next],
      });
    },
  );
  function details() {
    const type = val("type"),
      a = find(val("account")),
      b = find(val("to")),
      box = $("#details");
    box.replaceChildren();
    if (type === "payment" && b) {
      box.innerHTML =
        num(
          "fee",
          "Intereses y comisiones incluidos en el pago",
          t.fee ?? 0,
          false,
        ) +
        "<p>Solo estos cargos se cuentan como gasto. El resto reduce tu deuda. Actualiza la próxima fecha en Cuentas al recibir tu estado de cuenta.</p>";
      const ps = plans(db, b).filter((p) => p.remaining || p.id === t.plan);
      if (ps.length)
        box.innerHTML +=
          select(
            "plan",
            "Aplicar abono a",
            [
              ["", "Deuda fuera de MSI"],
              ...ps.map((p) => [
                p.id,
                p.description +
                  " · pendiente " +
                  money(p.remaining, b.currency),
              ]),
            ],
            t.plan,
            false,
          ) +
          "<p>Si cubres varios conceptos, registra cada parte por separado.</p>";
    }
    if (type === "expense" && a?.type === "card") {
      box.innerHTML =
        select(
          "mode",
          "Modalidad de compra",
          [
            ["normal", "Compra normal"],
            ["msi", "Meses sin intereses"],
          ],
          t.months ? "msi" : "normal",
        ) +
        '<div id="terms">' +
        input(
          "months",
          "Plazo en meses",
          t.months,
          "number",
          'min="2" max="120"',
          false,
        ) +
        '<output id="estimate"></output></div><div id="firstBox"></div><p>El total se registra una vez como gasto en la fecha de compra.</p>';
      const first = () => {
        $("#firstBox").innerHTML = val("months")
          ? day(
              "first",
              "Vencimiento de la primera cuota",
              t.first || "",
              true,
              false,
            )
          : "";
      };

      const estimate = () => {
        if ($("#estimate"))
          $("#estimate").textContent =
            Number(val("months")) >= 2
              ? "Cuota estimada · " +
                money(
                  Math.ceil(cents("amount") / Number(val("months"))),
                  a.currency,
                )
              : "";
      };
      $("#mode").onchange = () => {
        const active = val("mode") === "msi";
        $("#terms").hidden = !active;
        $("#months").required = active;
        if (!active) $("#months").value = "";
        first();
        estimate();
      };
      $("#amount").oninput = estimate;
      $("#mode").onchange();
      $("#months").oninput = () => {
        estimate();
        if (Boolean(val("months")) !== Boolean($("#first"))) first();
      };
      first();
    }
  }
  function destinations() {
    const type = val("type"),
      a = find(val("account")),
      box = $("#destination");
    box.replaceChildren();
    if (a && ["payment", "transfer"].includes(type)) {
      const targets = db.accounts.filter(
        (b) =>
          b.id !== a.id &&
          b.currency === a.currency &&
          (type === "payment" ? debt(b) : liquid(b)),
      );
      box.innerHTML = select(
        "to",
        type === "payment" ? "Deuda a pagar" : "Cuenta de destino",
        list(targets),
        t.to,
      );
      if (!targets.length)
        box.innerHTML +=
          "<p>Agrega una cuenta de destino en la misma moneda.</p>";
      $("#to").onchange = details;
    }
    details();
  }
  function sources() {
    const type = val("type");
    const choices = list(
      db.accounts.filter((a) =>
        type === "income"
          ? !debt(a)
          : type === "expense"
            ? a.type !== "loan"
            : liquid(a),
      ),
    );
    if (t.legacy && ["income", "expense"].includes(type))
      choices.push(["old", "Histórico sin cuenta (MXN)"]);
    $("#from").innerHTML = select(
      "account",
      type === "income" ? "Depositar en" : "Cuenta de origen",
      choices,
      t.legacy ? "old" : t.account,
    );
    if (choices.length === 1)
      $("#from").innerHTML += "<p>Agrega una cuenta compatible en Cuentas.</p>";
    $("#account").onchange = destinations;
    destinations();
  }
  $("#type").onchange = sources;
  sources();
}
export function historyList(container, db, rows, editable = true) {
  container.replaceChildren();
  if (!rows.length)
    container.innerHTML = "<p>Aún no hay movimientos en este periodo.</p>";
  for (const t of rows
    .slice()
    .reverse()
    .sort((a, b) => order(b, a))) {
    const a = db.accounts.find((x) => x.id === t.account),
      b = db.accounts.find((x) => x.id === t.to);
    const el = document.createElement("div"),
      unit = a?.currency || "MXN";
    el.className = "entry";
    el.innerHTML = `<div class="row"><span><small>${dateText(t.date)} · ${kinds[t.type]}${t.months ? " · " + t.months + " MSI" : ""}</small><b>${esc(t.description)}</b><small>${esc(a?.name || "Histórico sin cuenta")}${b ? " → " + esc(b.name) : ""}</small></span><strong class="${t.type}">${money(t.amount, unit)}</strong></div>`;
    if (t.fee)
      el.innerHTML +=
        "<small>Incluye cargos de " + money(t.fee, unit) + "</small>";
    if (editable)
      actions(el, [
        button("Editar", () => editTransaction(db, t), "link"),
        button("Eliminar", () => discard(db, "transactions", t.id), "link"),
      ]);
    container.append(el);
  }
}
export function transactions(db) {
  heading("Movimientos", "Compras, depósitos y pagos registrados.");
  const c = currencyPicker();
  const panel = document.createElement("article");
  panel.innerHTML =
    '<div class="head">' +
    input("month", "Periodo", today().slice(0, 7), "month", "", "") +
    '<div id="new"></div></div><p>Deja el periodo vacío para ver todo el historial de esta moneda.</p><div id="list"></div>';
  $("main").append(panel);
  $("#new").append(button("+ Movimiento", () => editTransaction(db)));
  function render() {
    historyList($("#list"), db, summary(db, val("month"), c).rows);
  }
  $("#month").onchange = render;
  render();
  if (location.hash === "#new") {
    history.replaceState(null, "", location.pathname);
    editTransaction(db);
  }
}

import {
  compute,
  loanGroups,
  loanStatus,
  paymentTargets,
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
  decimal,
  accountLabel,
  dateText,
  currencyPicker,
} from "./ui.js";
function merchantSuggestions(db) {
  const counts = new Map();
  const rows = db.transactions
    .filter((t) => t.type === "expense")
    .reverse()
    .sort((a, b) => order(b, a));
  for (const t of rows) {
    const name = t.description.trim();
    const key = name.toLowerCase().replace(/\s+/g, " ");
    if (!counts.has(key)) counts.set(key, { name, count: 0 });
    counts.get(key).count++;
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}
export function editTransaction(db, t = {}) {
  if (!db.accounts.length && !t.legacy) {
    location.href = "cuentas.html#new";
    return;
  }
  const find = (id) => db.accounts.find((a) => a.id === id);
  const balances = compute(db);
  const groups = new Map(
    loanGroups(db.accounts, balances)
      .filter((g) => g.parts.length > 1)
      .map((g, i) => ["group:" + i, g]),
  );
  if (t.parts)
    groups.set("group:saved", {
      parts: t.parts,
      amount: t.amount,
      bank: find(t.parts[0].id).bank,
      currency: find(t.account).currency,
    });
  const list = (accounts) => [
    ["", "Selecciona una cuenta"],
    ...accounts.map((a) => [a.id, accountLabel(a, db.accounts)]),
  ];
  form(
    t.id ? "Editar movimiento" : "Nuevo movimiento",
    select("type", "Operación", Object.entries(kinds), t.type || "expense") +
      day("date", "Fecha", t.date) +
      '<div id="from"></div><div id="destination"></div><div id="paymentChoices"></div>' +
      num("amount", "Importe total", t.amount, true, 0.01) +
      input("description", "Descripción", t.description) +
      '<div id="merchants"></div>' +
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
      const group = groups.get(val("to"));
      if (group) next.parts = group.parts;
      else if (val("to")) next.to = val("to");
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
  let suggestedAmount = false;
  $("#amount").addEventListener("input", () => {
    suggestedAmount = false;
  });
  function clearSuggestion() {
    if (suggestedAmount) $("#amount").value = "";
    suggestedAmount = false;
  }
  function paymentOptions(card) {
    clearSuggestion();
    const box = $("#paymentChoices");
    box.replaceChildren();
    if (val("plan")) {
      box.textContent =
        "Abono a un plan específico. Reduce ese plan y la deuda total. Confirma con el banco cómo se aplicó.";
      return;
    }
    const date = val("date");
    const targets = paymentTargets(db, card, date, t.id);
    box.innerHTML =
      "<strong>Corte del " +
      dateText(card.cut) +
      " · Vence " +
      dateText(card.due) +
      "</strong>";
    if (!targets.length) {
      const reason =
        date <= card.cut || date > card.due
          ? "La fecha está fuera del periodo de pago de este corte."
          : "Falta confirmar cuánto quedaba por pagar al iniciar el registro.";
      box.append(document.createElement("p"));
      box.lastChild.textContent = reason + " Escribe el abono real.";
      return;
    }
    const options = document.createElement("div");
    options.className = "actions";
    for (const [label, amount] of targets) {
      const option = button(
        label + " · " + money(amount, card.currency),
        () => {
          $("#amount").value = decimal(amount + cents("fee"));
          suggestedAmount = true;
          $("#amount").focus();
        },
        "ghost",
      );
      option.disabled = !amount;
      options.append(option);
    }
    box.append(options);
    box.insertAdjacentHTML(
      "beforeend",
      "<small>Estimaciones al día del pago. Elige una opción o escribe lo que abonaste. Ya se restaron los pagos generales registrados hasta esa fecha. El pago para no generar intereses incluye las mensualidades del corte. El mínimo por sí solo no confirma que estén cubiertas. Verifica en tu banco.</small>",
    );
  }
  function details() {
    const type = val("type"),
      a = find(val("account")),
      b = find(val("to")),
      box = $("#details");
    clearSuggestion();
    $("#paymentChoices").replaceChildren();
    $("#date").onchange = null;
    box.replaceChildren();
    $("#amount").readOnly = false;
    const group = groups.get(val("to"));
    if (type === "payment" && group) {
      $("#amount").value = decimal(group.amount);
      $("#amount").readOnly = true;
      suggestedAmount = true;
      $("#paymentChoices").innerHTML =
        "<strong>Un solo pago · " +
        esc(group.bank) +
        "</strong>" +
        group.parts
          .map(
            (p) =>
              '<div class="row">' +
              esc(accountLabel(find(p.id), db.accounts)) +
              "<b>" +
              money(p.amount, group.currency) +
              "</b></div>",
          )
          .join("") +
        "<small>Confirma que el desglose coincide con el pago real. Para abonos distintos elige cada préstamo por separado.</small>";
      return;
    }
    if (type === "payment" && b) {
      box.innerHTML =
        "<details " +
        (t.fee || t.plan || b.type !== "card" ? "open" : "") +
        "><summary>Cargos adicionales y pagos dirigidos</summary>" +
        num(
          "fee",
          "Cargos incluidos en el pago que no estaban en la deuda",
          t.fee ?? 0,
          false,
        ) +
        "<p>Deja cero si ya se incluyeron en la deuda del corte. Los cargos adicionales se suman al importe sugerido y cuentan como gasto.</p>";
      box
        .querySelector("details")
        .addEventListener(
          "invalid",
          (e) => (e.currentTarget.open = true),
          true,
        );
      const ps = plans(db, b).filter((p) => p.remaining || p.id === t.plan);
      if (ps.length)
        box.querySelector("details").innerHTML +=
          select(
            "plan",
            "Destino confirmado por el banco",
            [
              ["", "Pago general de la tarjeta"],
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
          "<p>Elige un plan solo si el banco confirmó un abono directo a esa compra.</p>";
      if (b.loanTotal) {
        const status = loanStatus(b, balances.get(b.id));
        box.querySelector("details").open = !!t.fee;
        box.querySelector("summary").textContent =
          "Cargos adicionales fuera del plan";
        if (status.amount && !t.id)
          $("#paymentChoices").append(
            button(
              "Cuota del " +
                dateText(status.due) +
                " · " +
                money(status.amount, b.currency),
              () => {
                $("#amount").value = decimal(status.amount + cents("fee"));
                suggestedAmount = true;
              },
              "ghost",
            ),
          );
        $("#fee").oninput = clearSuggestion;
        $("#paymentChoices").append(
          Object.assign(document.createElement("small"), {
            textContent:
              "El total ya incluye los costos pactados. No vuelvas a sumar los intereses.",
          }),
        );
      }
      if (b.type === "card") {
        const refresh = () => paymentOptions(b);
        $("#date").onchange = refresh;
        $("#fee").oninput = refresh;
        if ($("#plan")) $("#plan").onchange = refresh;
        refresh();
      }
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
        t.parts
          ? [["group:saved", "Pago conjunto guardado"]]
          : [
              ...list(targets),
              ...[...groups]
                .filter(
                  ([, g]) => type === "payment" && g.currency === a.currency,
                )
                .map(([key, g]) => [
                  key,
                  g.bank +
                    " · Pago conjunto " +
                    dateText(g.date) +
                    " · " +
                    money(g.amount, g.currency),
                ]),
            ],
        t.parts ? "group:saved" : t.to,
      );
      if (!targets.length)
        box.innerHTML +=
          "<p>Agrega una cuenta de destino en la misma moneda.</p>";
      $("#to").disabled = !!t.parts;
      $("#to").onchange = details;
    }
    details();
  }
  function sources() {
    const type = val("type");
    const merchants = $("#merchants"),
      description = $("#description");
    merchants.replaceChildren();
    description.removeAttribute("list");
    description.parentElement.firstChild.textContent =
      type === "expense" ? "Comercio o descripción" : "Descripción";
    if (type === "expense") {
      const options = merchantSuggestions(db);
      const list = document.createElement("datalist");
      list.id = "merchantList";
      for (const { name } of options) list.append(new Option(name, name));
      merchants.append(list);
      description.setAttribute("list", list.id);
      const frequent = options.filter((x) => x.count >= 2).slice(0, 3);
      if (frequent.length) {
        const shortcuts = document.createElement("div");
        shortcuts.className = "actions";
        for (const { name } of frequent)
          shortcuts.append(
            button(
              name,
              () => {
                description.value = name;
              },
              "ghost",
            ),
          );
        merchants.append(shortcuts);
      }
    }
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
  $("#type").disabled = !!t.parts;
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
    if (t.parts)
      el.innerHTML +=
        "<small>Pago conjunto · " +
        t.parts
          .map(
            (p) =>
              esc(
                accountLabel(
                  db.accounts.find((x) => x.id === p.id),
                  db.accounts,
                ),
              ) +
              " " +
              money(p.amount, unit),
          )
          .join(" + ") +
        "</small>";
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

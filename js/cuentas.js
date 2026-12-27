import { importCard, projection, acceptShare } from "./card.js";
import {
  loanStatus,
  addMonths,
  check,
  billingCycle,
  statementHistory,
  types,
  currencies,
  today,
  debt,
  money,
  plans,
  sum,
} from "./ledger.js";
import {
  $,
  heading,
  actions,
  button,
  form,
  select,
  day,
  input,
  num,
  cents,
  val,
  uuid,
  esc,
  commit,
  discard,
  dateText,
} from "./ui.js";
const banks = [
  "BBVA",
  "Efectivo",
  "Pluxee",
  "Mercado Libre",
  "Mercado Pago",
  "Santander",
  "Banorte",
  "HSBC",
  "Citibanamex",
  "Inbursa",
  "Scotiabank",
  "Banco Azteca",
  "Banregio",
  "Banco del Bienestar",
  "Banco Famsa",
  "Banco Multiva",
  "Banco Interacciones",
  "Banco Invex",
  "Banco Ve por Más",
];
const choices = {
  Efectivo: ["cash", "saving"],
  Pluxee: ["voucher"],
  "Mercado Libre": ["line", "loan", "digital"],
  "Mercado Pago": ["debit", "card", "saving", "loan"],
};
const regular = [
  "pay",
  "debit",
  "card",
  "line",
  "loan",
  "saving",
  "digital",
  "smart",
  "investment",
];
const balance = ["initial", "Saldo inicial"],
  credit = ["initial", "Deuda inicial total"],
  limit = ["limit", "Límite de crédito"],
  due = ["due", "Próximo vencimiento", "date"],
  expected = ["expected", "Depósito habitual (opcional)"],
  payment = ["payment", "Importe del próximo pago"];
const accountFields = {
  cash: [balance],
  debit: [balance],
  pay: [balance, expected, ["weekday", "Día de depósito"]],
  voucher: [balance, expected],
  saving: [balance, ["rate", "Tasa anual (%) · opcional"]],
  card: [
    ["initial", "¿Cuánto debías en total ese día?"],
    limit,
    ["statement", "Deuda total al último corte (opcional)"],
    ["combined", "Pago mínimo con mensualidades (opcional)"],
    ["cut", "Fecha de corte", "date"],
    due,
    ["minimum", "Pago mínimo"],
    ["rate", "Tasa de interés anual (%) · opcional"],
    ["interest", "Intereses cobrados en el periodo (opcional)"],
    ["full", "Pago para no generar intereses del corte"],
    [
      "openingDue",
      "¿Cuánto faltaba para cubrir el pago del corte ese día? (opcional)",
    ],
  ],
  line: [credit, limit, payment, due],
  loan: [
    ["initial", "Capital pendiente"],
    ["original", "Monto original"],
    payment,
    ["frequency", "Frecuencia"],
    due,
  ],
  investment: [["initial", "Efectivo disponible"]],
};
accountFields.smart = accountFields.digital = accountFields.saving;
function createField([id, label, type], a) {
  if (type === "date") return day(id, label, a[id] || "", true, false);
  if (id === "rate")
    return input(id, label, a.rate, "number", 'min="0" step="0.01"', false);
  if (id === "weekday")
    return select(
      id,
      label,
      [
        ["", "Sin recordatorio"],
        ...[
          "Domingo",
          "Lunes",
          "Martes",
          "Miércoles",
          "Jueves",
          "Viernes",
          "Sábado",
        ].map((d, i) => [i, d]),
      ],
      a.weekday,
      false,
    );
  if (id === "frequency")
    return select(
      id,
      label,
      ["Semanal", "Quincenal", "Mensual"].map((x) => [x, x]),
      a.frequency,
    );
  return num(
    id,
    label,
    a[id],
    !["interest", "expected", "statement", "combined", "openingDue"].includes(
      id,
    ),
    id === "limit" || id === "original" ? 0.01 : 0,
  );
}
export function editAccount(db, a = { plans: [] }, sharedFile) {
  const bank = a.bank || "BBVA",
    locked = db.transactions.some(
      (t) =>
        a.id &&
        (t.account === a.id ||
          t.to === a.id ||
          t.parts?.some((p) => p.id === a.id)),
    );
  form(
    a.id ? "Editar cuenta" : "Nueva cuenta",
    select(
      "bank",
      "Institución",
      [...banks.map((b) => [b, b]), ["other", "Otra institución"]],
      banks.includes(bank) ? bank : "other",
    ) +
      '<div id="custom"></div><div id="typeBox"></div>' +
      input("name", "Nombre personalizado", a.name) +
      select(
        "unit",
        "Moneda",
        currencies.map((x) => [x, x]),
        a.currency || "MXN",
      ) +
      '<div id="startDate">' +
      day("date", "Fecha del saldo inicial", a.date) +
      "</div>" +
      '<p id="balanceHint">Usa el saldo al iniciar tu registro. No se contará como ingreso o gasto. Evita números de tarjeta, NIP y contraseñas.</p><div id="dynamic-fields"></div><div id="plans"></div>',
    () => {
      const type = val("type"),
        next = {
          id: a.id || uuid(),
          bank: val("customBank") || val("bank"),
          name: val("name"),
          date: val("date"),
          currency: val("unit"),
          type,
          plans: [],
        };
      for (const [key, , kind] of accountFields[type])
        if (val(key))
          next[key] =
            kind === "date" || key === "frequency"
              ? val(key)
              : ["rate", "weekday"].includes(key)
                ? Number(val(key))
                : cents(key);
      if (type === "loan" && val("loanMode") === "fixed") {
        next.loanTotal = cents("loanTotal");
        next.count = Number(val("count"));
        next.paidCount = Number(val("paidCount"));
        next.initial = next.loanTotal - next.paidCount * next.payment;
        next.frequency = "Mensual";
        next.dates = [
          next.due,
          ...Array.from(
            document.querySelectorAll("#dates input"),
            (e) => e.value,
          ),
        ];
        check(
          next.loanTotal === next.count * next.payment,
          "El total debe coincidir con el número de cuotas por la mensualidad.",
        );
      }
      if (type === "card") {
        if (next.date <= next.cut || next.date > next.due)
          delete next.openingDue;
        next.history = statementHistory(a, next);
      }
      for (const el of document.querySelectorAll("fieldset[data-plan]")) {
        const id = el.dataset.plan;
        next.plans.push({
          id,
          description: val("item" + id),
          amount: cents("amount" + id),
          months: Number(val("months" + id)),
          first: val("first" + id),
          ...(val("original" + id) ? { original: cents("original" + id) } : {}),
          ...(val("quota" + id) ? { quota: cents("quota" + id) } : {}),
          ...(val("term" + id) || val("billed" + id)
            ? {
                term: Number(val("term" + id)),
                billed: Number(val("billed" + id)),
              }
            : {}),
          ...(val("bought" + id) ? { bought: val("bought" + id) } : {}),
        });
      }
      commit({
        ...db,
        accounts: a.id
          ? db.accounts.map((x) => (x.id === a.id ? next : x))
          : [...db.accounts, next],
      });
    },
  );
  function addPlan(p = { id: uuid() }) {
    const el = document.createElement("fieldset"),
      id = p.id;
    el.dataset.plan = id;
    el.innerHTML =
      "<legend>Compra anterior a MSI</legend>" +
      input("item" + id, "Descripción", p.description) +
      day("bought" + id, "Fecha de compra (opcional)", p.bought || "", false) +
      num(
        "original" + id,
        "Monto original (opcional)",
        p.original,
        false,
        0.01,
      ) +
      input(
        "term" + id,
        "Plazo original en meses (opcional)",
        p.term,
        "number",
        'min="1" max="120"',
        false,
      ) +
      input(
        "billed" + id,
        "Número de cuota ya facturada (opcional)",
        p.billed,
        "number",
        'min="0" max="120"',
        false,
      ) +
      num(
        "quota" + id,
        "Mensualidad de referencia (opcional)",
        p.quota,
        false,
        0.01,
      ) +
      num("amount" + id, "Saldo pendiente al inicio", p.amount, true, 0.01) +
      input(
        "months" + id,
        "Mensualidades restantes al inicio",
        p.months,
        "number",
        'min="1" max="120"',
      ) +
      day(
        "first" + id,
        "Próxima cuota del saldo pendiente",
        p.first || "",
        true,
        false,
      ) +
      "<small>Facturada no significa pagada. El saldo pendiente del plan excluye la cuota del corte. Revisa la fecha y los meses restantes al inicio.</small>";
    const suggest = () => {
      const term = el.querySelector("[id^=term]").value,
        billed = el.querySelector("[id^=billed]").value;
      if (term && billed && Number(term) > Number(billed))
        el.querySelector("[id^=months]").value = term - billed;
    };
    for (const node of el.querySelectorAll("[id^=term],[id^=billed]"))
      node.oninput = suggest;
    el.append(button("Quitar plan", () => el.remove(), "ghost"));
    $("#planList").append(el);
  }
  function loanForm(data) {
    const holder = $("#dynamic-fields");
    holder.innerHTML =
      select(
        "loanMode",
        "¿Cómo muestra tu préstamo la institución?",
        [
          ["fixed", "Mensualidades fijas con costos incluidos"],
          ["capital", "Capital pendiente y cargos por separado"],
        ],
        data.id && !data.loanTotal ? "capital" : "fixed",
      ) + '<div id="loanFields"></div>';
    const mode = $("#loanMode");
    mode.disabled = locked;
    function draw() {
      const box = $("#loanFields");
      if (mode.value === "capital") {
        box.innerHTML = accountFields.loan
          .map((f) => createField(f, data.loanTotal ? {} : data))
          .join("");
        return;
      }
      box.innerHTML =
        num("original", "Monto solicitado", data.original, true, 0.01) +
        num(
          "loanTotal",
          "Total a pagar desde el inicio, con intereses",
          data.loanTotal,
          true,
          0.01,
        ) +
        input(
          "count",
          "Número total de mensualidades",
          data.count,
          "number",
          'min="1" max="360"',
        ) +
        input(
          "paidCount",
          "Mensualidades ya pagadas al iniciar el registro",
          data.paidCount ?? 0,
          "number",
          'min="0" max="359"',
        ) +
        num(
          "payment",
          "Importe de cada mensualidad",
          data.payment,
          true,
          0.01,
        ) +
        '<small>Si dejas el importe vacío, se calcula con el total y el plazo. No registres otra vez las cuotas que ya pagaste al iniciar.</small><div id="loanPreview" role="status"></div>' +
        day(
          "due",
          "Primer vencimiento pendiente al iniciar",
          data.due || "",
          true,
          false,
        ) +
        '<details id="calendar"><summary>Revisar fechas de las siguientes cuotas</summary><small>Fechas estimadas. Ajusta cada una según el calendario del préstamo.</small><div id="dates"></div></details>';
      let auto = !data.payment;
      const custom = new Map(
        (data.dates || []).slice(1).map((d, i) => [i + 1, d]),
      );
      function update() {
        const count = Number(val("count")),
          paid = Number(val("paidCount")),
          total = cents("loanTotal"),
          remaining = count - paid;
        const valid =
          Number.isInteger(count) &&
          count > 0 &&
          count <= 360 &&
          Number.isInteger(paid) &&
          paid >= 0 &&
          remaining > 0;
        if (auto)
          $("#payment").value =
            valid && total && total % count === 0
              ? (total / count / 100).toFixed(2)
              : "";
        const quota = cents("payment"),
          fmt = (n) => money(n, val("unit"));
        $("#loanPreview").textContent = !valid
          ? "Indica cuántas cuotas son en total y cuántas ya pagaste."
          : !total
            ? ""
            : quota * count !== total
              ? "Comprueba el importe. Todas las mensualidades deben ser iguales."
              : total < cents("original")
                ? "El total es menor al monto solicitado."
                : "Pagado al inicio · " +
                  fmt(paid * quota) +
                  " · Pendiente · " +
                  fmt(remaining * quota) +
                  " · Costo del financiamiento · " +
                  fmt(total - cents("original"));
        $("#calendar").hidden = !valid || remaining < 2 || !val("due");
        $("#dates").innerHTML = $("#calendar").hidden
          ? ""
          : Array.from({ length: remaining - 1 }, (_, i) =>
              day(
                "due" + (i + 1),
                "Cuota " + (paid + i + 2),
                custom.get(i + 1) || addMonths(val("due"), i + 1),
                true,
                false,
              ),
            ).join("");
      }
      if (!data.id) {
        const previous = db.accounts.find(
          (x) =>
            x.loanTotal && x.bank === val("bank") && x.currency === val("unit"),
        );
        if (previous) {
          const copy = button(
            "Usar fechas de " + previous.name,
            () => {
              const remaining = Number(val("count")) - Number(val("paidCount"));
              if (remaining !== previous.dates.length) {
                alert(
                  "Para copiar las fechas debe coincidir la cantidad de cuotas pendientes al inicio.",
                );
                return;
              }
              $("#due").value = previous.dates[0];
              previous.dates.slice(1).forEach((d, i) => custom.set(i + 1, d));
              update();
              $("#calendar").open = true;
            },
            "ghost",
          );
          $("#calendar").before(copy);
        }
      }
      $("#dates").oninput = (e) =>
        custom.set(Number(e.target.id.slice(3)), e.target.value);
      $("#calendar").addEventListener(
        "invalid",
        () => ($("#calendar").open = true),
        true,
      );
      for (const key of [
        "original",
        "loanTotal",
        "paidCount",
        "count",
        "payment",
        "due",
      ]) {
        $("#" + key).oninput = () => {
          if (key === "payment") auto = false;
          update();
        };
      }
      $("#payment").onblur = () => {
        if (!val("payment")) {
          auto = true;
          update();
        }
      };
      $("#unit").onchange = update;
      update();
    }
    mode.onchange = () => {
      $("#unit").onchange = null;
      draw();
    };
    draw();
  }
  function renderFields() {
    const type = val("type"),
      selected = type === a.type ? a : {};
    const card = type === "card";
    const start = $("#startDate");
    start.querySelector("button")?.remove();
    $("#balanceHint").before(start);
    start.querySelector("label").firstChild.textContent = card
      ? "¿Desde qué fecha quieres registrar movimientos?"
      : "Fecha del saldo inicial";
    $("#balanceHint").hidden = card;
    $("#dynamic-fields").innerHTML = accountFields[type]
      .map((f) => createField(f, selected))
      .join("");
    $("#plans").replaceChildren();
    $("#date").onchange = $("#unit").onchange = null;
    if (type === "loan") loanForm(selected);
    if (type === "card") {
      const fields = $("#dynamic-fields");
      const initial = $("#initial");
      const cycle = document.createElement("details");
      cycle.innerHTML =
        "<summary>Datos del corte y límite de crédito</summary>";
      cycle.open = !a.id;
      for (const label of [...fields.children].slice(1)) cycle.append(label);
      fields.prepend(start);
      fields.append(cycle);
      initial.parentElement.insertAdjacentHTML(
        "afterend",
        '<small id="debtHint"></small>',
      );
      initial.setAttribute("aria-describedby", "debtHint");
      const explain = () => {
        const current = val("date") === today();
        initial.parentElement.firstChild.textContent = current
          ? "¿Cuánto debes en total hoy?"
          : "¿Cuánto debías en total ese día?";
        $("#debtHint").textContent =
          val("date") === val("cut") &&
          val("cut") &&
          val("statement") &&
          cents("initial") === cents("statement")
            ? "Saldo del corte. Registra desde el día siguiente solo las compras y pagos que no aparezcan ya en el estado. Revisa también la fecha y el saldo de la cuenta desde la que pagaste."
            : current
              ? "Busca la deuda total en la app de tu banco. Incluye lo que falta por pagar a meses sin intereses. Registra solo las compras y pagos que hagas a partir de ahora."
              : "Usa la deuda total de esa fecha, incluidos los meses sin intereses. Registra solo compras y pagos posteriores que aún no estén incluidos.";
      };
      $("#plans").innerHTML =
        '<details><summary>Compras a meses sin intereses (opcional)</summary><p>Estas compras ya forman parte de tu deuda. Puedes detallarlas más adelante.</p><div id="planList"></div></details>';
      $("#planList").append(
        button("+ Compra anterior a MSI", () => addPlan(), "ghost"),
      );
      if (type === a.type) a.plans.forEach(addPlan);
      const opening = $("#openingDue");
      opening.parentElement.insertAdjacentHTML(
        "beforeend",
        "<small>Solo si empezaste después del corte. Resta los abonos anteriores al registro que ya incluía tu deuda inicial. Usa 0 si ya cubriste el pago. Si lo desconoces, déjalo vacío.</small>",
      );
      const toggle = () => {
        explain();
        opening.parentElement.hidden = !(
          val("date") > val("cut") && val("date") <= val("due")
        );
        opening.disabled = opening.parentElement.hidden;
      };
      let copiedDate = "";
      initial.oninput = () => {
        explain();
        copiedDate = "";
      };
      $("#date").onchange = () => {
        if (copiedDate && copiedDate !== val("date")) {
          initial.value = "";
          copiedDate = "";
        }
        opening.value = "";
        toggle();
      };

      cycle.addEventListener("invalid", () => (cycle.open = true), true);
      $("#planList").addEventListener(
        "invalid",
        () => ($("#plans details").open = true),
        true,
      );
      if (!locked) {
        const useCut = button(
          "Empezar desde el corte",
          () => {
            if (!val("statement") || !val("cut")) return;
            if (
              initial.value &&
              !confirm(
                "¿Reemplazar la fecha y la deuda por las del corte? Después tendrás que registrar las compras y pagos posteriores.",
              )
            )
              return;
            $("#date").value = val("cut");
            initial.value = val("statement");
            copiedDate = val("cut");
            opening.value = "";
            toggle();
            initial.focus();
          },
          "ghost",
        );
        start.prepend(useCut);
        const offerCut = () => {
          useCut.hidden =
            !val("statement") ||
            !val("cut") ||
            val("cut") > today() ||
            !$("#statement").validity.valid;
          if (!useCut.hidden)
            useCut.textContent =
              "Empezar desde el corte del " +
              dateText(val("cut")) +
              " · " +
              money(cents("statement"), val("unit"));
        };
        $("#statement").oninput = offerCut;
        $("#cut").addEventListener("change", offerCut);
        $("#unit").onchange = offerCut;
        offerCut();
      }
      $("#due").onchange = toggle;
      $("#cut").onchange = () => {
        if (val("cut") !== a.cut) opening.value = "";
        toggle();
      };
      toggle();
      if (val("bank") === "BBVA")
        importCard($("#dynamic-fields"), db, a, addPlan, sharedFile);
      sharedFile = null;
    }
    if (type === "voucher")
      $("#plans").innerHTML =
        "<p>Recordatorio de depósito el último jueves del mes. El saldo cambia cuando registres el ingreso.</p>";
  }
  function setup() {
    const b = val("bank");
    $("#custom").innerHTML =
      b === "other"
        ? input(
            "customBank",
            "Nombre de institución",
            banks.includes(bank) ? "" : bank,
          )
        : "";
    const items = [
      ...(choices[b] || (b === "other" ? Object.keys(types) : regular)),
    ];
    // Conservar el tipo original de cuentas creadas antes del filtro.
    if (a.id && b === a.bank && !items.includes(a.type)) items.push(a.type);
    $("#typeBox").innerHTML = select(
      "type",
      "Tipo de cuenta",
      items.map((k) => [
        k,
        b === "Mercado Pago" && k === "debit" ? "Tarjeta de débito" : types[k],
      ]),
      a.type,
    );
    $("#type").disabled = locked;
    $("#type").onchange = renderFields;
    renderFields();
  }
  $("#bank").disabled = $("#unit").disabled = locked;
  $("#bank").onchange = setup;
  setup();
}
export function accounts(db, balances) {
  heading("Mis cuentas", "Saldos actuales · cada cuenta conserva su moneda.");
  $("#tools").append(button("+ Cuenta", () => editAccount(db)));
  const list = document.createElement("div");
  list.className = "grid";
  $("main").append(list);
  if (!db.accounts.length)
    list.innerHTML =
      "<article><h2>Empieza con tu cartera</h2><p>Agrega el efectivo que tienes hoy. Después registra tu nómina, vales y deudas.</p></article>";
  for (const a of db.accounts) {
    const el = document.createElement("article"),
      n = balances.get(a.id),
      fmt = (x) => money(x, a.currency),
      ps = plans(db, a);
    el.innerHTML = `<small>${esc(a.bank)} · ${types[a.type]} · ${a.currency}</small><h2>${esc(a.name)}</h2><strong class="amount ${debt(a) ? "red" : ""}">${fmt(n)}</strong><p>${debt(a) ? "Deuda" : "Saldo"} inicial de ${fmt(a.initial)} al ${dateText(a.date)}</p>`;
    if (a.limit)
      el.innerHTML +=
        "<p>Crédito libre " + fmt(a.limit - n) + " de " + fmt(a.limit) + "</p>";
    if (a.loanTotal) {
      const state = loanStatus(a, n);
      el.innerHTML +=
        "<small>Pagado " +
        fmt(state.paid) +
        " de " +
        fmt(a.loanTotal) +
        '</small><progress max="' +
        a.loanTotal +
        '" value="' +
        state.paid +
        '"></progress><b>' +
        state.completed +
        " de " +
        a.count +
        " cuotas pagadas · " +
        ((100 * state.paid) / a.loanTotal).toFixed(1) +
        "%</b><p>Solicitado " +
        fmt(a.original) +
        " · Costo del financiamiento " +
        fmt(a.loanTotal - a.original) +
        "</p>" +
        (n
          ? "<p>Próximo pago · " +
            fmt(state.amount) +
            " el " +
            dateText(state.due) +
            "</p><details><summary>Calendario pendiente</summary>" +
            a.dates
              .slice(state.completed - a.paidCount)
              .map(
                (d, i) =>
                  '<div class="row">' +
                  dateText(d) +
                  "<b>" +
                  fmt(i ? a.payment : state.amount) +
                  "</b></div>",
              )
              .join("") +
            "</details>"
          : "<p>Préstamo liquidado</p>");
    }
    if (!a.loanTotal && debt(a) && a.initial && n <= a.initial)
      el.innerHTML +=
        "<small>Reducción de deuda inicial · " +
        Math.round((1 - n / a.initial) * 100) +
        '%</small><progress max="' +
        a.initial +
        '" value="' +
        Math.max(0, a.initial - n) +
        '"></progress>';
    if (debt(a) && n > a.initial)
      el.innerHTML +=
        "<small>Deuda adicional desde el inicio · " +
        fmt(n - a.initial) +
        "</small>";
    if (a.type === "card")
      el.innerHTML +=
        "<p>Corte " + dateText(a.cut) + " · Mínimo " + fmt(a.minimum) + "</p>";
    if (a.type === "card") {
      el.innerHTML +=
        (a.rate != null ? "<small>Tasa anual · " + a.rate + "%</small>" : "") +
        (a.interest != null
          ? "<small>Intereses del periodo · " + fmt(a.interest) + "</small>"
          : "") +
        "<p>Deuda al corte · " +
        (a.statement != null ? fmt(a.statement) : "Sin registrar") +
        "</p>" +
        (a.combined != null
          ? "<small>Mínimo con mensualidades · " + fmt(a.combined) + "</small>"
          : "") +
        "<p>Pago para no generar intereses al corte · " +
        fmt(a.full) +
        " · Vence " +
        dateText(a.due) +
        "</p><small>Importes del estado, sin descontar abonos posteriores.</small>";
    }
    if (a.type === "card") {
      const c = billingCycle(db, a);
      const past = today() > a.due;
      el.innerHTML +=
        '<div class="cycle"><strong>' +
        (c.partial ? "Desde el inicio del registro" : "Después del corte") +
        '</strong><div class="row">' +
        (c.partial ? "Deuda al iniciar" : "Deuda calculada al corte") +
        "<b>" +
        fmt(c.partial ? a.initial : c.balanceAtCut) +
        "</b></div>" +
        (a.statement != null && !c.partial && a.statement !== c.balanceAtCut
          ? '<small class="red">Diferencia al corte (banco menos registro) ' +
            fmt(a.statement - c.balanceAtCut) +
            ". Revisa cargos y abonos antes de ajustar.</small>"
          : "") +
        '<div class="row">Compras nuevas<b>+ ' +
        fmt(c.charges) +
        '</b></div><div class="row">Abonos a deuda<b>− ' +
        fmt(c.paid) +
        '</b></div><div class="row">Deuda actual<b>' +
        fmt(n) +
        '</b></div><div class="row">' +
        (past
          ? "Pendiente estimado al vencer"
          : "Pendiente estimado del corte") +
        "<b>" +
        (c.remaining === null ? "Sin confirmar" : fmt(c.remaining)) +
        "</b></div><small>" +
        (c.remaining === null
          ? "Tu seguimiento empezó después del corte. Revisa el pendiente en tu banco."
          : "Se descuentan los abonos generales netos hasta el vencimiento. Los abonos dirigidos a planes se revisan por separado. Verifica su aplicación en tu banco.") +
        "</small></div>";
      if (a.history?.length)
        el.innerHTML +=
          "<details><summary>Cortes anteriores</summary>" +
          a.history
            .map(
              (h) =>
                "<p>" +
                dateText(h.cut) +
                " · Deuda " +
                (h.statement == null ? "sin dato" : fmt(h.statement)) +
                "<small>Pago para no generar intereses " +
                fmt(h.full) +
                " · Venció o vence " +
                dateText(h.due) +
                "</small></p>",
            )
            .join("") +
          "</details>";
    }
    if (!a.loanTotal && a.due && n && a.type !== "card")
      el.innerHTML +=
        "<p>Vence el " +
        dateText(a.due) +
        " · " +
        fmt(a.payment ?? a.full) +
        "</p>";
    if (a.type === "card")
      el.innerHTML +=
        "<p>Deuda fuera de MSI · " +
        fmt(n - sum(ps, (p) => p.remaining)) +
        "</p>";
    for (const p of ps)
      el.innerHTML +=
        '<div class="row"><span>' +
        esc(p.description) +
        " · MSI<small>" +
        (p.term ? "Facturada " + p.billed + " de " + p.term + " · " : "") +
        p.schedule.length +
        " de " +
        (p.term || p.months) +
        " cuotas restantes</small><small>" +
        (p.remaining
          ? "Siguiente " + dateText(p.next) + " · " + fmt(p.due)
          : "Liquidado") +
        "</small></span><b>" +
        fmt(p.remaining) +
        "</b></div>";
    if (a.type === "card") el.innerHTML += projection(ps, fmt);
    actions(el, [
      button("Editar", () => editAccount(db, a), "ghost"),
      button("Eliminar", () => discard(db, "accounts", a.id), "link"),
    ]);
    list.append(el);
  }
  if (location.hash.startsWith("#pdf=")) return acceptShare(db, editAccount);
  if (location.hash === "#new") {
    history.replaceState(null, "", location.pathname);
    editAccount(db);
  }
}

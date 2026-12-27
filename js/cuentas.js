import { importCard, projection } from "./card.js";
import { types, currencies, today, debt, money, plans, sum } from "./ledger.js";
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
    ["initial", "Deuda al inicio del seguimiento (incluye MSI)"],
    limit,
    ["statement", "Deuda total al último corte (opcional)"],
    ["combined", "Pago mínimo con mensualidades (opcional)"],
    ["cut", "Fecha de corte", "date"],
    due,
    ["minimum", "Pago mínimo"],
    ["full", "Pago para no generar intereses"],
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
    !["expected", "statement", "combined"].includes(id),
    id === "limit" || id === "original" ? 0.01 : 0,
  );
}
export function editAccount(db, a = { plans: [] }) {
  const bank = a.bank || "BBVA",
    locked = db.transactions.some(
      (t) => a.id && (t.account === a.id || t.to === a.id),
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
      day("date", "Fecha del saldo inicial", a.date) +
      '<p>Usa el saldo al iniciar tu registro. No se contará como ingreso o gasto. Evita números de tarjeta, NIP y contraseñas.</p><div id="dynamic-fields"></div><div id="plans"></div>',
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
    $("#plans").append(el);
  }
  function renderFields() {
    const type = val("type"),
      selected = type === a.type ? a : {};
    $("#dynamic-fields").innerHTML = accountFields[type]
      .map((f) => createField(f, selected))
      .join("");
    $("#plans").replaceChildren();
    if (type === "card") {
      $("#plans").innerHTML =
        "<p>Incluye todos los MSI en la deuda inicial total. Desglosa aquí solo lo que ya debías al iniciar. Las nuevas compras van en Movimientos.</p>";
      $("#plans").append(
        button("+ Compra anterior a MSI", () => addPlan(), "ghost"),
      );
      if (type === a.type) a.plans.forEach(addPlan);
      if (val("bank") === "BBVA")
        importCard($("#dynamic-fields"), db, a, addPlan);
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
    const items = choices[b] || (b === "other" ? Object.keys(types) : regular);
    $("#typeBox").innerHTML = select(
      "type",
      "Tipo de cuenta",
      items.map((k) => [k, types[k]]),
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
    if (debt(a) && a.initial && n <= a.initial)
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
    if (a.due && n && a.type !== "card")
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
  if (location.hash === "#new") {
    history.replaceState(null, "", location.pathname);
    editAccount(db);
  }
}

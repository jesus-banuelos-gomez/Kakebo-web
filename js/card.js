import { compute, check, money, sum, addMonths } from "./ledger.js";
import { $, esc, button, uuid, dateText, decimal, val, cents } from "./ui.js";
function comparison(db, a, s) {
  if (!a.id || a.date > s.cut)
    return "Tu registro comienza después del corte o la cuenta es nueva. Usa el total del PDF como referencia histórica.";
  const rows = db.transactions.filter((t) => t.date <= s.cut);
  const expected = compute({ ...db, transactions: rows }).get(a.id);
  const diff = s.statement - expected;
  return (
    "Saldo registrado al corte " +
    money(expected) +
    " · Diferencia (BBVA menos Kakebo) " +
    money(diff) +
    ". Revisa fechas de cargo y abonos. Los movimientos individuales se registran a mano."
  );
}
export function importCard(container, db, a, addPlan) {
  const panel = document.createElement("div");
  panel.className = "statement";
  panel.innerHTML =
    '<strong>Estado de cuenta BBVA</strong><p>Calcula la diferencia al corte y completa los datos de la tarjeta. Tu deuda inicial y tus movimientos se conservan.</p><label>Elegir PDF local<input id="statementFile" type="file" accept="application/pdf,.pdf"></label><small>El documento se lee en este dispositivo. No se guarda ni se envía.</small><div role="status"></div>';
  container.prepend(panel);
  const file = panel.querySelector("input"),
    view = panel.querySelector("[role=status]");
  file.onchange = async () => {
    const pdf = file.files[0];
    if (!pdf) return;
    view.textContent = "Leyendo el estado de cuenta…";
    file.disabled = true;
    try {
      check(val("unit") === "MXN", "Esta lectura de BBVA solo admite MXN.");
      const { readStatement } = await import("./statement.js");
      const s = await readStatement(pdf);
      if (!panel.isConnected) return;
      const mismatch =
        s.deferred == null || s.deferred !== sum(s.plans, (p) => p.amount);
      view.innerHTML =
        "<h3>Revisión del corte</h3><p>Corte " +
        dateText(s.cut) +
        " · Vence " +
        dateText(s.due) +
        "</p><p>Deuda al corte " +
        money(s.statement) +
        " · Límite " +
        money(s.limit) +
        "</p><p>Mínimo " +
        money(s.minimum) +
        (s.combined == null
          ? ""
          : " · Mínimo con mensualidades " + money(s.combined)) +
        " · Para no generar intereses " +
        money(s.full) +
        "</p><p>" +
        comparison(db, a, s) +
        "</p><p>" +
        s.plans.length +
        " planes encontrados. Marca solo los que ya existían al iniciar tu registro y que aún no has agregado. La cuota facturada va en el saldo regular del corte.</p>";
      if (mismatch)
        view.insertAdjacentHTML(
          "beforeend",
          '<p class="red">No pude conciliar el total de los planes. Verifica cada saldo antes de agregarlo.</p>',
        );
      const checks = [];
      for (const p of s.plans) {
        const row = document.createElement("label");
        const duplicate =
          [...document.querySelectorAll("fieldset[data-plan]")].some((el) => {
            const id = el.dataset.plan;
            return (
              val("item" + id) === p.description &&
              (cents("original" + id) === p.original ||
                cents("amount" + id) === p.amount)
            );
          }) ||
          db.transactions.some(
            (t) =>
              t.account === a.id &&
              t.months &&
              t.amount === p.original &&
              t.date === p.bought,
          );
        const reason = duplicate
          ? "Posible duplicado. Revisa el plan existente."
          : p.conflict
            ? "Se detectó otra cuota del mismo plan o un plazo incompatible. Verifica con BBVA y agrega manualmente si corresponde."
            : p.bought > val("date")
              ? "Compra posterior al inicio. Regístrala manualmente."
              : "";
        row.innerHTML =
          '<input type="checkbox"> ' +
          esc(p.description) +
          " · " +
          dateText(p.bought) +
          "<small>Original " +
          money(p.original) +
          " · Facturada " +
          p.billed +
          " de " +
          p.term +
          " por " +
          money(p.quota) +
          " · Pendiente " +
          money(p.amount) +
          "</small>" +
          (reason ? '<small class="red">' + reason + "</small>" : "");
        const box = row.querySelector("input");
        box.disabled = Boolean(reason);
        checks.push({ box, p });
        view.append(row);
      }
      view.insertAdjacentHTML(
        "beforeend",
        "<p>Se actualizarán los campos del corte y el límite. Comprueba las próximas fechas estimadas antes de guardar.</p>",
      );
      view.append(
        button(
          "Aplicar al formulario",
          () => {
            if (val("unit") !== "MXN" || !val("date")) {
              alert("Revisa moneda y fecha de inicio.");
              return;
            }
            if (
              val("cut") &&
              s.cut < val("cut") &&
              !confirm("Este corte es anterior al registrado. ¿Usar sus datos?")
            )
              return;
            const picked = checks.filter(({ box }) => box.checked);
            if (picked.some(({ p }) => p.bought > val("date"))) {
              alert("Revisa la fecha de inicio.");
              return;
            }
            for (const key of [
              "cut",
              "due",
              "statement",
              "full",
              "minimum",
              "combined",
              "limit",
            ])
              $("#" + key).value = ["cut", "due"].includes(key)
                ? s[key]
                : decimal(s[key]);
            for (const { p } of picked)
              addPlan({ ...p, id: uuid(), first: addMonths(s.due, 1) });
            view.textContent =
              "Se completaron los datos del corte y se añadieron " +
              picked.length +
              " planes al formulario. Verifica los importes antes de guardar.";
          },
          "ghost",
        ),
      );
    } catch (e) {
      view.textContent = e.message;
    } finally {
      file.disabled = false;
      file.value = "";
    }
  };
}
export function projection(ps, fmt) {
  const totals = new Map();
  for (const p of ps)
    for (const x of p.schedule) {
      const month = x.date.slice(0, 7);
      totals.set(month, (totals.get(month) || 0) + x.due);
    }
  return totals.size
    ? "<details><summary>Proyección mensual de MSI</summary><small>Estimación según cuotas y abonos registrados. No genera movimientos.</small>" +
        [...totals]
          .sort()
          .map(
            ([m, n]) => '<div class="row">' + m + "<b>" + fmt(n) + "</b></div>",
          )
          .join("") +
        "</details>"
    : "";
}

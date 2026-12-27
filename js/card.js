import { validDate, compute, check, money, sum, addMonths } from "./ledger.js";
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
export function importCard(container, db, a, addPlan, sharedFile) {
  const panel = document.createElement("div");
  panel.className = "statement";
  panel.innerHTML =
    '<strong>Estado de cuenta BBVA</strong><p>El PDF completa el corte. Tu saldo y tus movimientos se conservan.</p><label>Elegir PDF local<input id="statementFile" type="file" accept="application/pdf,.pdf"></label><details><summary>Compartir desde Android y privacidad</summary><small>También puedes abrir el PDF y usar Compartir → Kakebo en Android compatible. Para mayor privacidad usa el selector local o comparte en modo avión después de abrir Kakebo con internet. Si el servicio local no está disponible, el navegador podría enviar el PDF compartido al alojamiento.</small></details><div role="status"></div>';
  container.prepend(panel);
  const file = panel.querySelector("input"),
    view = panel.querySelector("[role=status]");
  file.onchange = () => preview(file.files[0]);
  if (sharedFile) preview(sharedFile);
  async function preview(pdf) {
    if (!pdf) return;
    view.textContent = "Leyendo el estado de cuenta…";
    file.disabled = true;
    try {
      check(val("unit") === "MXN", "Esta lectura de BBVA solo admite MXN.");
      const { readStatement, labels } = await import("./statement.js");
      const s = await readStatement(pdf);
      if (!panel.isConnected) return;
      if (s.missing.length) {
        view.innerHTML =
          "<h3>Lectura parcial</h3><p>Encontré " +
          s.plans.length +
          " planes MSI. Completa los datos que no pude confirmar en el PDF para continuar.</p>";
        for (const key of s.missing) {
          const label = document.createElement("label");
          label.textContent = labels[key];
          const input = document.createElement("input");
          input.type = ["cut", "due"].includes(key) ? "date" : "number";
          if (input.type === "number") {
            input.min = "0";
            input.step = "0.01";
          }
          input.dataset.missing = key;
          label.append(input);
          view.append(label);
        }
        view.append(
          button(
            "Revisar datos",
            () => {
              for (const field of view.querySelectorAll("[data-missing]")) {
                if (!field.value || !field.checkValidity()) {
                  field.focus();
                  field.reportValidity();
                  return;
                }
                s[field.dataset.missing] =
                  field.type === "date"
                    ? field.value
                    : Math.round(Number(field.value) * 100);
              }
              if (!validDate(s.cut) || !validDate(s.due) || s.due <= s.cut) {
                alert("El vencimiento debe ser posterior al corte.");
                return;
              }
              showReview(s);
            },
            "ghost",
          ),
        );
      } else showReview(s);
      function showReview(s) {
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
          "</p><details><summary>Ver pagos y comparación</summary><p>Mínimo " +
          money(s.minimum) +
          (s.combined == null
            ? ""
            : " · Mínimo con mensualidades " + money(s.combined)) +
          " · Para no generar intereses " +
          money(s.full) +
          (s.rate == null ? "" : " · Tasa anual variable " + s.rate + "%") +
          (s.interest == null
            ? ""
            : " · Intereses del periodo " + money(s.interest)) +
          "</p><p>" +
          comparison(db, a, s) +
          '</p></details><details class="reviewPlans"><summary>' +
          s.plans.length +
          " compras a meses (opcional)</summary><p>Marca solo los que ya existían al iniciar tu registro y que aún no has agregado. La mensualidad facturada ya está en el pago del corte. Aquí se desglosan las futuras.</p></details>";
        if (s.deferred != null && s.full + s.deferred !== s.statement)
          view.insertAdjacentHTML(
            "beforeend",
            '<p class="red">Revisa los importes. El pago del corte más los cargos a meses no coincide con el total.</p>',
          );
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
          view.querySelector(".reviewPlans").append(row);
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
                !confirm(
                  "Este corte es anterior al registrado. ¿Usar sus datos?",
                )
              )
                return;
              const picked = checks.filter(({ box }) => box.checked);
              if (picked.some(({ p }) => p.bought > val("date"))) {
                alert("Revisa la fecha de inicio.");
                return;
              }
              if (val("cut") !== s.cut) $("#openingDue").value = "";
              for (const key of [
                "cut",
                "due",
                "statement",
                "full",
                "minimum",
                "combined",
                "interest",
                "limit",
              ])
                $("#" + key).value = ["cut", "due"].includes(key)
                  ? s[key]
                  : decimal(s[key]);
              $("#rate").value = s.rate ?? "";
              $("#cut").dispatchEvent(new Event("change"));
              for (const { p } of picked)
                addPlan({ ...p, id: uuid(), first: addMonths(s.due, 1) });
              container.querySelector("details:not(.statement details)").open =
                false;
              const plans = $("#plans details");
              plans.open = picked.length > 0;
              view.textContent =
                "Corte aplicado. " +
                (val("initial")
                  ? "Conservamos tu deuda y fecha de inicio."
                  : "Si empiezas hoy, escribe lo que debes hoy. Para empezar desde el corte, usa el botón de abajo.") +
                (picked.length
                  ? " Revisa las fechas y saldos de los planes agregados."
                  : "");
              view.scrollIntoView({ block: "start" });
            },
            "ghost",
          ),
        );
      }
    } catch (e) {
      view.textContent = e.message;
    } finally {
      file.disabled = false;
      file.value = "";
    }
  }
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
export function acceptShare(db, editAccount) {
  const token = location.hash.slice(5);
  history.replaceState(null, "", location.pathname);
  const modal = $("dialog");
  modal.innerHTML =
    '<h2>Estado compartido</h2><p role="status">Recibiendo el PDF…</p>';
  const status = modal.querySelector("[role=status]");
  modal.append(button("Cancelar", () => modal.close(), "ghost"));
  modal.showModal();
  let shared = null;
  modal.addEventListener(
    "close",
    () => {
      shared = null;
    },
    { once: true },
  );
  const fail = (msg) => {
    status.textContent = msg;
  };
  if (token === "large")
    return fail("El PDF supera los 12 MB. Comparte un estado más pequeño.");
  if (token === "invalid") return fail("Comparte un solo archivo PDF válido.");
  const expired =
    "No se recibió el archivo. Vuelve a compartirlo desde el visor o usa Elegir PDF local al editar tu tarjeta.";
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return fail(expired);
  const channel = new MessageChannel();
  const timer = setTimeout(() => {
    channel.port1.close();
    fail(expired);
  }, 8000);
  channel.port1.onmessage = (e) => {
    clearTimeout(timer);
    channel.port1.close();
    if (!modal.open || !status.isConnected) return;
    shared = e.data;
    if (!shared) return fail(expired);
    const cards = db.accounts.filter(
      (a) => a.bank === "BBVA" && a.type === "card" && a.currency === "MXN",
    );
    status.textContent =
      "Elige la tarjeta BBVA en MXN. Revisar el documento no cambia tu saldo. Solo se aplicará lo que confirmes al guardar. No se adjuntará el PDF a tu cuenta.";
    const list = document.createElement("div");
    list.className = "shared-choices";
    const open = (a) => {
      const pdf = shared;
      shared = null;
      editAccount(db, a, pdf);
    };
    for (const a of cards)
      list.append(button(a.name + " · BBVA", () => open(a), "wide"));
    list.append(
      button(
        "+ Crear tarjeta BBVA",
        () => open({ bank: "BBVA", type: "card", currency: "MXN", plans: [] }),
        "wide ghost",
      ),
    );
    status.after(list);
  };
  worker.postMessage({ type: "take-pdf", token }, [channel.port2]);
}

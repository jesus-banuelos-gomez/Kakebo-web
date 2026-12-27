import { setupAlerts } from "./alerts.js";
import { suggestions } from "./sense.js";
import { today } from "./ledger.js";
import { $, button } from "./ui.js";

const key = "kakebo.sense";
const categories = {
  payment: "Pagos y cuotas",
  income: "Depósitos",
  habit: "Registro diario",
  reward: "Logros",
};

export function notifications(db, events, currency) {
  const panel = $("#sense");
  const list = $("#sense-list");
  const options = $("#sense-options");
  let state;
  try {
    state = JSON.parse(localStorage.getItem(key));
  } catch {
    // Una preferencia dañada no debe bloquear el resumen.
  }
  const muted = new Set(Array.isArray(state?.muted) ? state.muted : []);
  const read = new Set(Array.isArray(state?.read) ? state.read : []);
  const alerts = setupAlerts(state?.alerts, save);
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({
        muted: [...muted], read: [...read].slice(-200),
        alerts: alerts.settings,
      }));
    } catch {
      $("#sense-error").hidden = false;
    }
  }
  function render() {
    const items = suggestions(db, events, today(), currency)
      .filter((item) => !muted.has(item.category));
    const unread = items.filter((item) => !read.has(item.id));
    alerts.update(unread);
    const count = $("#sense-count");
    count.hidden = !unread.length;
    count.textContent = unread.length;
    $("#sense-open").setAttribute("aria-label", "Avisos, " + unread.length + " sin leer");
    list.replaceChildren();
    if (!items.length) list.textContent = "No tienes avisos pendientes.";
    for (const item of items) {
      const row = document.createElement("div");
      const title = document.createElement("strong");
      const detail = document.createElement("p");
      title.textContent = item.title;
      detail.textContent = item.detail;
      const seen = read.has(item.id);
      row.className = seen ? "seen" : "fresh";
      row.append(title, detail);
      const open = button(item.target === "#agenda" ? "Ver agenda" : "Ver registro", () => {
        read.add(item.id);
        save();
        panel.close();
        render();
        const target = $(item.target).closest("article");
        target.tabIndex = -1;
        target.focus();
        target.scrollIntoView({ block: "center" });
      }, "link");
      const toggle = button(seen ? "Marcar sin leer" : "Marcar leído", () => {
        if (seen) read.delete(item.id);
        else read.add(item.id);
        save();
        const index = [...list.children].indexOf(row);
        render();
        list.children[index]?.lastChild.focus();
      }, "link");
      row.append(open, toggle);
      list.append(row);
    }
  }
  for (const [id, name] of Object.entries(categories)) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = !muted.has(id);
    input.onchange = () => {
      if (input.checked) muted.delete(id);
      else muted.add(id);
      save();
      render();
    };
    label.append(input, name);
    options.append(label);
  }
  $("#sense-open").hidden = false;
  $("#sense-open").onclick = () => {
    panel.showModal();
    panel.scrollTop = 0;
  };
  $("#sense-close").onclick = () => panel.close();
  render();
}

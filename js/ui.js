import { check, today, types, currencies } from "./ledger.js";
import { save } from "./storage.js";
export const $ = (s) => document.querySelector(s);
export const esc = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export function accountLabel(account, accounts) {
  const normalize = (text) => text.trim().toLowerCase();
  let matches = accounts.filter(
    (a) => normalize(a.name) === normalize(account.name),
  );
  const parts = [account.name];
  for (const key of ["type", "bank", "currency"]) {
    if (matches.length === 1) break;
    const same = matches.filter((a) => a[key] === account[key]);
    if (same.length < matches.length) {
      parts.push(key === "type" ? types[account.type] : account[key]);
      matches = same;
    }
  }
  if (matches.length > 1) parts.push("#" + (matches.indexOf(account) + 1));
  return parts.join(" · ");
}
export const dateText = (d) => d.split("-").reverse().join("/");
export const options = (entries, v) =>
  entries
    .map(
      ([k, label]) =>
        `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
export const select = (id, label, entries, v, required = true) =>
  `<label>${label}<select id="${id}" ${required ? "required" : ""}>${options(entries, v)}</select></label>`;
export const input = (
  id,
  label,
  value = "",
  type = "text",
  extra = "",
  required = true,
) =>
  `<label>${label}<input id="${id}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} ${extra} maxlength="120"></label>`;
export const decimal = (n) => (n == null ? "" : (n / 100).toFixed(2));
export const num = (id, label, value, req = true, min = 0) =>
  input(
    id,
    label,
    decimal(value),
    "number",
    `inputmode="decimal" min="${min}" max="99999999999" step="0.01"`,
    req,
  );
export const day = (id, label, d = today(), req = true, max = true) =>
  input(id, label, d, "date", max ? 'max="' + today() + '"' : "", req);
export const val = (id) => $("#" + id)?.value.trim() || "";
export const cents = (id) => Math.round(Number(val(id)) * 100);
export const uuid = () => crypto.randomUUID();
export const button = (text, action, cls = "") => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.className = cls;
  b.onclick = action;
  return b;
};
export function actions(container, buttons) {
  const bar = document.createElement("div");
  bar.className = "actions";
  bar.append(...buttons);
  container.append(bar);
}
export function form(title, body, onSave, submit = "Guardar") {
  const modal = $("dialog");
  modal.replaceChildren(template("formShell"));
  modal.querySelector("h2").textContent = title;
  modal.querySelector(".wide").textContent = submit;
  const alert = modal.querySelector('[role="alert"]');
  alert.before(body);
  $("#close").onclick = () => modal.close();
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    try {
      onSave();
    } catch (err) {
      modal.querySelector("[role=alert]").textContent = err.message;
    }
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
export function commit(next) {
  save(next);
  location.reload();
}
export function discard(db, group, id) {
  if (!confirm("¿Eliminar este registro y recalcular los saldos?")) return;
  try {
    commit({ ...db, [group]: db[group].filter((x) => x.id !== id) });
  } catch (e) {
    alert("No se pudo eliminar. " + e.message);
  }
}
export function currencyPicker() {
  const code = localStorage.getItem("kakebo.currency");
  const c = currencies.includes(code) ? code : "MXN";
  $("#tools").innerHTML = select(
    "currency",
    "Moneda",
    currencies.map((x) => [x, x]),
    c,
  );
  $("#currency").onchange = () => {
    localStorage.setItem("kakebo.currency", val("currency"));
    location.reload();
  };
  return c;
}

let templates;
export async function loadTemplates() {
  const response = await fetch(new URL("../plantillas.html", import.meta.url));
  if (!response.ok) throw Error("No se pudieron cargar las plantillas.");
  templates = new DOMParser().parseFromString(
    await response.text(),
    "text/html",
  );
}
export function template(id) {
  return document.importNode(
    (document.getElementById(id) || templates.getElementById(id)).content,
    true,
  );
}

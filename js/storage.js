import { compute, check } from "./ledger.js";
const key = "kakebo.v1";
const read = () => localStorage.getItem(key);
let original;
export function load() {
  original = read();
  if (original !== null) return JSON.parse(original);
  const legacy = JSON.parse(localStorage.getItem("transactions") || "[]");
  return {
    version: 1,
    accounts: [],
    transactions: legacy.map((t) => ({
      id: t.id || crypto.randomUUID(),
      amount: Math.round(Number(t.amount) * 100),
      description: t.description?.trim() || "Movimiento anterior",
      date: t.date,
      type: t.type,
      legacy: true,
      fee: 0,
    })),
  };
}
export function save(next) {
  compute(next);
  check(
    original === read(),
    "Otra pestaña modificó los datos. Recarga antes de guardar.",
  );
  localStorage.setItem(key, JSON.stringify(next));
  original = read();
}
export function erase() {
  for (const k of [
    key,
    "transactions",
    "kakebo.tour",
    "kakebo.currency",
    "kakebo.backup",
    "kakebo.sense",
    "kakebo.played",
  ])
    localStorage.removeItem(k);
}
export const welcome = () => !localStorage.getItem("kakebo.tour");
export const finish = () => localStorage.setItem("kakebo.tour", "1");
export function exportFile(data, name = "kakebo") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(
      [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
      { type: "application/json" },
    ),
  );
  link.download =
    name +
    "-" +
    (data.backupDate || new Date().toISOString().slice(0, 10)) +
    ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function rescue() {
  exportFile(
    read() ?? localStorage.getItem("transactions") ?? "[]",
    "recuperacion",
  );
}

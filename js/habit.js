import { today } from "./ledger.js";
import { actions, button, commit, dateText } from "./ui.js";
import { editTransaction } from "./transaction.js";
export function habit(db, block) {
  const now = today();
  const back = (n) =>
    new Date(Date.parse(now) - n * 86400000).toISOString().slice(0, 10);
  const logs = new Set(
    db.transactions.filter((t) => !t.legacy).map((t) => t.date),
  );
  const reviewed = new Set([...logs, ...(db.noSpend || [])]);
  const spent = db.transactions.some(
    (t) => t.date === now && (t.type === "expense" || t.fee),
  );
  let streak = 0;
  const offset = reviewed.has(now) ? 0 : 1;
  while (reviewed.has(back(streak + offset))) streak++;
  const box = document.createElement("article");
  box.className = "habit";
  box.innerHTML =
    "<small>ÚLTIMOS 7 DÍAS · TODAS TUS CUENTAS</small><h2>" +
    streak +
    " " +
    (streak === 1 ? "día seguido" : "días seguidos") +
    '</h2><div class="week"></div>';
  for (let i = 6; i >= 0; i--) {
    const d = back(i),
      day = document.createElement("span");
    day.className = reviewed.has(d) ? "done" : "";
    day.innerHTML =
      (i === 0 ? "Hoy" : dateText(d).slice(0, 5)) +
      "<b>" +
      (reviewed.has(d) ? "✓" : "·") +
      "</b>";
    box.querySelector(".week").append(day);
  }
  const marked = db.noSpend?.includes(now);
  const text = document.createElement("p");
  text.textContent = marked
    ? "Confirmaste que hoy no gastaste."
    : logs.has(now)
      ? "Hoy ya registraste actividad. ¿Te falta alguna compra?"
      : "Registra tus compras o confirma que hoy no gastaste.";
  box.append(text);
  const buttons = [
    button(db.accounts.length ? "Registrar gasto" : "Agregar cuenta", () =>
      editTransaction(db),
    ),
  ];
  if (!spent)
    buttons.push(
      button(
        marked ? "Deshacer confirmación" : "Hoy no tuve gastos",
        () =>
          commit({
            ...db,
            noSpend: marked
              ? db.noSpend.filter((x) => x !== now)
              : [...(db.noSpend || []), now],
          }),
        "ghost",
      ),
    );
  actions(box, buttons);
  block.querySelector(".hero").after(box);
}

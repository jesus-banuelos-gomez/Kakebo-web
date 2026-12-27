import { reviewedDays } from "./sense.js";
import { today } from "./ledger.js";
import { actions, button, commit, dateText } from "./ui.js";
import { editTransaction } from "./transaction.js";
export function habit(db) {
  const now = today();
  const back = (n) =>
    new Date(Date.parse(now) - n * 86400000).toISOString().slice(0, 10);
  const logs = new Set(
    db.transactions.filter((t) => !t.legacy).map((t) => t.date),
  );
  const reviewed = reviewedDays(db);
  const spent = db.transactions.some(
    (t) => t.date === now && (t.type === "expense" || t.fee),
  );
  let streak = 0;
  const offset = reviewed.has(now) ? 0 : 1;
  while (reviewed.has(back(streak + offset))) streak++;
  const box = document.querySelector(".habit");
  box.querySelector("h2").textContent =
    streak + " " + (streak === 1 ? "día seguido" : "días seguidos");
  for (let i = 6; i >= 0; i--) {
    const d = back(i),
      day = document.createElement("span");
    day.className = reviewed.has(d) ? "done" : "";
    day.textContent = i === 0 ? "Hoy" : dateText(d).slice(0, 5);
    const mark = document.createElement("b");
    mark.textContent = reviewed.has(d) ? "✓" : "·";
    day.append(mark);
    box.querySelector(".week").append(day);
  }
  const marked = db.noSpend?.includes(now);
  const text = box.querySelector("p");
  text.textContent = marked
    ? "Confirmaste que hoy no gastaste."
    : logs.has(now)
      ? "Hoy ya registraste actividad. ¿Te falta alguna compra?"
      : "Registra tus compras o confirma que hoy no gastaste.";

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
}

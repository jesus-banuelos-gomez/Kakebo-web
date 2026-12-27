import { finish, welcome } from "./storage.js";
import { restorePicker } from "./backup.js";
import { profileForm } from "./profile.js";
import { $, actions, button, template } from "./ui.js";
export function showGuide(db, renderInstall, step, replayMode) {
  function tour(i = 0, replay = false) {
    const slides = template("guideSlides").children;
    const modal = $("dialog");
    modal.oncancel = (event) => {
      if (!db.profile && welcome()) event.preventDefault();
    };
    modal.replaceChildren(template("guidePage"));
    modal.querySelector("small span").textContent =
      i + 1 + " / " + slides.length;
    const progress = modal.querySelector("progress");
    progress.max = slides.length;
    progress.value = i + 1;
    modal.querySelector(".guideText").append(slides[i].cloneNode(true));
    if (!modal.open) modal.showModal();
    const close = () => {
      if (!db.profile) return profileForm(db, close, () => tour(i, replay));
      modal.oncancel = null;
      finish();
      modal.close();
    };
    const buttons = [
      button(
        i < slides.length - 1
          ? "Siguiente"
          : replay || db.accounts.length
            ? "Entendido"
            : "Crear mi primera cuenta",
        () => {
          if (!db.profile)
            return profileForm(
              db,
              () => tour(i + 1, replay),
              () => tour(i, replay),
            );
          if (i < slides.length - 1) return tour(i + 1, replay);
          close();
          if (!replay && !db.accounts.length)
            location.href = "cuentas.html#new";
        },
      ),
    ];
    if (i) buttons.push(button("Atrás", () => tour(i - 1, replay), "ghost"));
    buttons.push(button(db.profile ? "Cerrar" : "Saltar guía", close, "link"));
    if (i === 0 || i === slides.length - 1) renderInstall();
    else modal.querySelector("[data-install]").remove();
    actions(modal, buttons);
    modal.scrollTop = 0;
    if (i === 0) restorePicker(modal);
  }
  tour(step, replayMode);
}

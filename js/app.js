import { profileForm } from "./profile.js";
import { showGuide } from "./tutorial.js";
import { backups, restorePicker } from "./backup.js";
import { load, save, erase, welcome, rescue } from "./storage.js";
import { compute, ageAt, greeting } from "./ledger.js";
import { $, button, actions, loadTemplates, template } from "./ui.js";
import { dashboard } from "./dashboard.js";
import { accounts } from "./cuentas.js";
import { transactions } from "./transaction.js";
const page = document.body.dataset.page;
let db,
  promptInstall,
  installing = false,
  justInstalled = false;
const standalone = matchMedia("(display-mode: standalone)");
const ios =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const android =
  /Android/i.test(navigator.userAgent) ||
  navigator.userAgentData?.platform === "Android";
const mobile =
  ios ||
  android ||
  navigator.userAgentData?.mobile === true ||
  matchMedia("(pointer: coarse) and (max-width: 900px)").matches;
const device = ios
  ? /iPhone/.test(navigator.userAgent)
    ? "iPhone"
    : "iPad"
  : android
    ? "Android"
    : mobile
      ? "tu teléfono"
      : "tu equipo";
let directInstall = typeof navigator.install === "function";
let installMessage = "";
function renderInstall() {
  const installed = standalone.matches || navigator.standalone || justInstalled;
  const shortcut = $("#mobile-install");
  const canInstall = directInstall || Boolean(promptInstall);
  if (shortcut) {
    shortcut.hidden = Boolean(installed);
    shortcut.disabled = installing;
    shortcut.textContent = canInstall
      ? "Instalar Kakebo"
      : "Guía de instalación";
    shortcut.onclick = canInstall ? installApp : () => tour(0, !welcome());
  }
  for (const slot of document.querySelectorAll("[data-install]")) {
    const expanded = slot.querySelector("details")?.open;
    slot.replaceChildren();
    if (installed) {
      slot.textContent = justInstalled
        ? "Kakebo instalada. Ábrela desde el icono de tu dispositivo."
        : "Estás usando Kakebo como aplicación.";
      continue;
    }
    const title = document.createElement("strong");
    title.textContent = "Kakebo para " + device;
    const note = document.createElement("p");
    note.textContent =
      "Ábrela desde tu pantalla de inicio, incluso sin conexión.";
    const help = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Cómo instalar en " + device;
    const steps = document.createElement("ol");
    const instructions = ios
      ? [
          "Abre esta página en Safari.",
          "Toca Compartir y luego Agregar a inicio.",
          "Si aparece Abrir como app web, actívalo. Toca Agregar.",
        ]
      : android
        ? [
            "Abre el enlace en Chrome. Si estás en otra aplicación, usa Abrir en Chrome.",
            "Toca ⋮ y elige Instalar aplicación o Agregar a pantalla principal.",
            "Pulsa Instalar o Agregar y abre Kakebo desde su icono.",
          ]
        : mobile
          ? [
              "Abre este enlace en el navegador de tu dispositivo.",
              "Busca Instalar o Agregar a inicio en el menú o en Compartir.",
              "Confirma y abre la app desde su icono.",
            ]
          : [
              "Abre este enlace en Chrome o Edge.",
              "Elige Instalar Kakebo en la barra de direcciones o en el menú.",
              "Confirma la instalación.",
            ];
    for (const text of instructions) {
      const li = document.createElement("li");
      li.textContent = text;
      steps.append(li);
    }
    help.append(summary, steps);
    help.open = Boolean(expanded);
    slot.append(title, note);
    if (canInstall || installing) {
      const action = button(
        installing ? "Confirma en tu dispositivo…" : "Instalar Kakebo",
        installApp,
        "wide",
      );
      action.disabled = installing;
      slot.append(action);
    }
    if ((!canInstall && !installing) || installMessage) {
      const info = document.createElement("p");
      info.setAttribute("role", "status");
      info.textContent =
        installMessage ||
        (ios
          ? "En este dispositivo se instala desde el menú Compartir."
          : "Este navegador aún no ofrece instalación directa. Puedes usar su menú.");
      slot.append(info);
    }
    if (!canInstall && !installing) help.open = true;
    slot.append(help);
  }
}
async function installApp() {
  if (installing || (!directInstall && !promptInstall)) return;
  const direct = directInstall;
  const request = promptInstall;
  installing = true;
  installMessage = "";
  try {
    // La llamada debe ocurrir dentro del toque, antes de cualquier espera.
    if (direct) {
      const result = navigator.install();
      renderInstall();
      await result;
      justInstalled = true;
      promptInstall = null;
    } else {
      promptInstall = null;
      const result = request.prompt();
      renderInstall();
      await result;
      const choice = await request.userChoice;
      installMessage =
        choice.outcome === "accepted"
          ? "Instalación solicitada. Busca el icono de Kakebo."
          : "Instalación cancelada.";
    }
  } catch (error) {
    if (error.name === "AbortError")
      installMessage = "No se completó la instalación.";
    else {
      if (direct) directInstall = false;
      installMessage = promptInstall
        ? "Puedes volver a intentar la instalación con el botón."
        : "No se pudo abrir la instalación. Usa el menú del navegador.";
    }
  } finally {
    installing = false;
    renderInstall();
    if (!justInstalled && !$("dialog").open && installMessage)
      tour(0, !welcome());
  }
}
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installMessage = "";
  promptInstall = event;
  justInstalled = false;
  renderInstall();
});
window.addEventListener("appinstalled", () => {
  justInstalled = true;
  promptInstall = null;
  renderInstall();
});
standalone.addEventListener?.("change", renderInstall);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
window.addEventListener("storage", (e) => {
  if (e.key === "kakebo.v1" || !e.key) {
    if ($("dialog").open)
      alert("Los datos cambiaron en otra pestaña. Recarga antes de guardar.");
    else location.reload();
  }
});
function tour(i = 0, replay = false) {
  showGuide(db, renderInstall, i, replay);
}
function settings() {
  $("#profileName").textContent = db.profile
    ? greeting(db.profile) + " · " + ageAt(db.profile.birth) + " años"
    : "Personaliza tu saludo de inicio.";
  $("#editProfile").onclick = () => profileForm(db, () => location.reload());
  $("#guide").onclick = () => tour(0, true);
  renderInstall();
  $("#erase").onclick = () => {
    if (prompt("Escribe BORRAR para confirmar") === "BORRAR") {
      erase();
      location.href = "index.html";
    }
  };
}
try {
  await loadTemplates();
  db = load();
  const balances = compute(db);
  if (!localStorage.getItem("kakebo.v1")) save(db);
  ({ home: dashboard, accounts, transactions, settings })[page](db, balances);
  backups(db);
  if (page === "home" && mobile) {
    const shortcut = button(
      "Guía de instalación",
      () => tour(0, !welcome()),
      "ghost",
    );
    shortcut.id = "mobile-install";
    $("main").append(shortcut);
    renderInstall();
  }
  function openGuide() {
    const requested = location.hash === "#instalar";
    if (requested)
      history.replaceState(null, "", location.pathname + location.search);
    if ($("dialog").open) return;
    if (requested || welcome()) tour(0, !welcome());
    else if (page === "home" && !db.profile)
      profileForm(db, () => $("dialog").close());
  }
  openGuide();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#instalar") openGuide();
  });
} catch (err) {
  $("main").innerHTML =
    "<article><h2>No se pudo abrir tu registro</h2><p>Comprueba que el navegador permite almacenamiento local. No borres los datos. Guarda una copia de recuperación antes de continuar.</p></article>";
  $("article").append(button("Descargar copia de recuperación", rescue));
  restorePicker($("article"));
  console.error(err);
}
async function offline() {
  const status = $("#status");
  const message = (text) => {
    if (status) status.textContent = text;
  };
  try {
    const worker = navigator.serviceWorker;
    const registration = await worker.register("./sw.js", {
      updateViaCache: "none",
    });
    let requested = false;
    function showUpdate() {
      if (!registration.waiting || !worker.controller || $("#update-ready"))
        return;
      const banner = document.createElement("article");
      banner.id = "update-ready";
      banner.setAttribute("role", "status");
      banner.replaceChildren(template("updateNotice"));
      actions(banner, [
        button("Actualizar ahora", () => {
          if ($("dialog").open) return;
          if (!registration.waiting) {
            location.reload();
            return;
          }
          requested = true;
          registration.waiting.postMessage("ACTIVATE");
        }),
        button("Después", () => banner.remove(), "ghost"),
      ]);
      $("main").prepend(banner);
    }
    worker.addEventListener("controllerchange", () => {
      if (requested && !$("dialog").open) location.reload();
      else $("#update-ready")?.remove();
    });
    function watch() {
      const candidate = registration.installing;
      candidate?.addEventListener("statechange", () => {
        if (candidate.state === "installed") showUpdate();
      });
      showUpdate();
    }
    registration.addEventListener("updatefound", watch);
    watch();
    let checked = Date.now();
    async function checkUpdates() {
      if (document.hidden || !navigator.onLine || Date.now() - checked < 60000)
        return;
      checked = Date.now();
      try {
        await registration.update();
        showUpdate();
      } catch {
        /* La versión local sigue disponible. */
      }
    }
    document.addEventListener("visibilitychange", checkUpdates);
    window.addEventListener("online", () => {
      checked = 0;
      checkUpdates();
    });
    await worker.ready;
    message(
      "Lista para usar sin conexión. Al abrir Kakebo con internet se buscan actualizaciones. No necesitas reinstalarla.",
    );
  } catch {
    message(
      "Modo sin conexión no disponible. Abre Kakebo mediante HTTPS o localhost.",
    );
  }
}
offline();

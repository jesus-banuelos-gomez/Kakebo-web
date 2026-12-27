import { backups, restorePicker } from "./backup.js";
import { load, save, erase, welcome, finish, rescue } from "./storage.js";
import { compute, ageAt, greeting, validDate, today } from "./ledger.js";
import { $, button, actions, heading, form, input, day, val } from "./ui.js";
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
function profileForm(done, back) {
  const p = db.profile || {};
  form(
    p.firstName ? "Editar mi perfil" : "¿Cómo te llamas?",
    "<p>Usaremos tu apodo o tu nombre para saludarte. Tu perfil queda en este navegador y se incluye en tus respaldos.</p>" +
      input("firstName", "Nombre", p.firstName) +
      input("lastName", "Apellido", p.lastName) +
      day("birth", "Fecha de nacimiento", p.birth || "") +
      '<small id="age" aria-live="polite"></small>' +
      input("nickname", "Apodo (opcional)", p.nickname, "text", "", false),
    () => {
      const profile = {
        firstName: val("firstName"),
        lastName: val("lastName"),
        birth: val("birth"),
        nickname: val("nickname"),
      };
      save({ ...db, profile });
      db.profile = profile;
      if (page === "home") $("main h1").textContent = greeting(profile);
      done();
    },
    back ? "Guardar y continuar" : "Guardar perfil",
  );
  const showAge = () => {
    const birth = val("birth");
    const age = validDate(birth) && birth <= today() ? ageAt(birth) : null;
    $("#age").textContent =
      age === null ? "" : "Edad · " + age + (age === 1 ? " año" : " años");
  };
  $("#birth").oninput = showAge;
  showAge();
  if (back) {
    $("#close").textContent = "Atrás";
    $("#close").setAttribute("aria-label", "Atrás");
    $("#close").onclick = back;
  }
  $("#firstName").focus();
}
function tour(i = 0, replay = false) {
  const slides = [
    [
      "Bienvenido a Kakebo",
      "Tu dinero, a tu ritmo. Empieza registrando tus cuentas y anota cada compra donde la pagaste.",
    ],
    [
      "Tus datos se quedan aquí",
      "Tus registros se guardan en el navegador de este dispositivo. La app se conecta para descargar archivos y actualizaciones. El alojamiento puede registrar visitas. No hay sincronización, anuncios ni analítica integrada.",
    ],
    [
      "Protege tu información",
      "Los datos del navegador se guardan sin cifrado propio. Protege tus respaldos con contraseña. Quien use este perfil puede ver tus datos. No ingreses NIP ni números de tarjeta. Borrar datos del sitio puede eliminar tu historial. Exporta respaldos desde Ajustes.",
    ],
    [
      "Empieza con lo que tienes",
      "Registra el saldo de hoy. No vuelvas a registrar compras ya incluidas. En tarjetas, indica la deuda completa y desglosa los MSI pendientes.",
    ],
    [
      "Un gasto, una sola vez",
      "Una compra a crédito aumenta la deuda. Usa Pago de deuda al liquidarla y Transferencia para retirar efectivo de tu nómina. Las fechas son recordatorios. Confirma cada depósito o pago.",
    ],
  ];
  const modal = $("dialog");
  modal.oncancel = (event) => {
    if (!db.profile && welcome()) event.preventDefault();
  };
  modal.innerHTML = `<small>GUÍA DE INICIO · ${i + 1} / 5</small><progress value="${i + 1}" max="5"></progress><h2>${slides[i][0]}</h2><p>${slides[i][1]}</p>`;
  if (!modal.open) modal.showModal();
  const close = () => {
    if (!db.profile) return profileForm(close, () => tour(i, replay));
    modal.oncancel = null;
    finish();
    modal.close();
  };
  const buttons = [
    button(
      i < 4
        ? "Siguiente"
        : replay || db.accounts.length
          ? "Entendido"
          : "Crear mi primera cuenta",
      () => {
        if (!db.profile)
          return profileForm(
            () => tour(i + 1, replay),
            () => tour(i, replay),
          );
        if (i < 4) return tour(i + 1, replay);
        close();
        if (!replay && !db.accounts.length) location.href = "cuentas.html#new";
      },
    ),
  ];
  if (i) buttons.push(button("Atrás", () => tour(i - 1, replay), "ghost"));
  buttons.push(button(db.profile ? "Cerrar" : "Saltar guía", close, "link"));
  if (i === 0 || i === slides.length - 1) {
    modal.insertAdjacentHTML("beforeend", "<div data-install></div>");
    renderInstall();
  }
  actions(modal, buttons);
  modal.scrollTop = 0;
  if (i === 0) restorePicker(modal);
}
function settings() {
  heading("Ajustes", "Tu información y tus copias locales.");
  $("main").insertAdjacentHTML(
    "beforeend",
    `<div class="grid"><article><h2>Mi perfil</h2><p id="profileName"></p><button id="editProfile">Editar perfil</button></article><article id="backups"></article>
<article><h2>Instalación y actualizaciones</h2><div data-install></div><p id="status">Comprobando modo sin conexión…</p></article>
<article><h2>Privacidad</h2><p>Los movimientos y respaldos no se envían al servidor. Al visitar o actualizar la app, el alojamiento recibe solicitudes de archivos. Usa un perfil privado para ti, evita el modo incógnito y bloquea el teléfono. Los datos del sitio podrían borrarse si falta espacio.</p><button id="guide">Repetir tutorial</button></article>
<article><h2>Borrar datos locales</h2><p>Se quitarán el perfil, las cuentas, los movimientos, el historial anterior y las preferencias de Kakebo de este perfil. Los archivos descargados se conservan.</p><button class="danger" id="erase">Borrar mis datos</button></article></div>`,
  );
  $("#profileName").textContent = db.profile
    ? greeting(db.profile) + " · " + ageAt(db.profile.birth) + " años"
    : "Personaliza tu saludo de inicio.";
  $("#editProfile").onclick = () => profileForm(() => location.reload());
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
      profileForm(() => $("dialog").close());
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
      banner.innerHTML =
        "<strong>Hay una nueva versión de Kakebo</strong><p>Ya está descargada. Puedes actualizar ahora o cerrar todas las ventanas de Kakebo y volver a abrirla.</p>";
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

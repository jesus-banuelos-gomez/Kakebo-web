import { backups, restorePicker } from "./backup.js";
import { load, save, erase, welcome, finish, rescue } from "./storage.js";
import { compute } from "./ledger.js";
import { $, button, actions, heading } from "./ui.js";
import { dashboard } from "./dashboard.js";
import { accounts } from "./cuentas.js";
import { transactions } from "./transaction.js";
const page = document.body.dataset.page;
let db, promptInstall;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  promptInstall = e;
  if ($("#install")) $("#install").hidden = false;
});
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
  modal.innerHTML = `<small>GUÍA DE INICIO · ${i + 1} / 5</small><progress value="${i + 1}" max="5"></progress><h2>${slides[i][0]}</h2><p>${slides[i][1]}</p>`;
  if (!modal.open) modal.showModal();
  const close = () => {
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
        if (i < 4) return tour(i + 1, replay);
        close();
        if (!replay && !db.accounts.length) location.href = "cuentas.html#new";
      },
    ),
  ];
  if (i) buttons.push(button("Atrás", () => tour(i - 1, replay), "ghost"));
  buttons.push(button("Cerrar", close, "link"));
  actions(modal, buttons);
  if (i === 0) restorePicker(modal);
}
function settings() {
  heading("Ajustes", "Tu información y tus copias locales.");
  $("main").insertAdjacentHTML(
    "beforeend",
    `<div class="grid"><article id="backups"></article>
<article><h2>Instalar Kakebo</h2><p>En Android, abre el enlace en Chrome y elige Instalar o Agregar a pantalla principal. En iPhone, usa Compartir en Safari y Agregar a inicio. Instala antes de ingresar datos. Usa siempre el mismo perfil y dirección.</p><button id="install" hidden>Instalar</button><p id="status">Comprobando modo sin conexión…</p></article>
<article><h2>Privacidad</h2><p>Los movimientos y respaldos no se envían al servidor. Al visitar o actualizar la app, el alojamiento recibe solicitudes de archivos. Usa un perfil privado para ti, evita el modo incógnito y bloquea el teléfono. Los datos del sitio podrían borrarse si falta espacio.</p><button id="guide">Repetir tutorial</button></article>
<article><h2>Borrar datos locales</h2><p>Se quitarán las cuentas, los movimientos, el historial anterior y las preferencias de Kakebo de este perfil. Los archivos descargados se conservan.</p><button class="danger" id="erase">Borrar mis datos</button></article></div>`,
  );
  $("#guide").onclick = () => tour(0, true);
  $("#install").hidden = !promptInstall;
  $("#install").onclick = async () => {
    await promptInstall?.prompt();
    promptInstall = null;
    $("#install").hidden = true;
  };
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
  if (welcome() && !$("dialog").open) tour();
} catch (err) {
  $("main").innerHTML =
    "<article><h2>No se pudo abrir tu registro</h2><p>Comprueba que el navegador permite almacenamiento local. No borres los datos. Guarda una copia de recuperación antes de continuar.</p></article>";
  $("article").append(button("Descargar copia de recuperación", rescue));
  restorePicker($("article"));
  console.error(err);
}
async function offline() {
  const status = $("#status");
  try {
    await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    if (status)
      status.textContent =
        "Archivos preparados para usar sin conexión. Cierra las pestañas y vuelve a abrir Kakebo para aplicar actualizaciones.";
  } catch {
    if (status)
      status.textContent =
        "Sin conexión no disponible. Abre la aplicación mediante HTTPS o localhost.";
  }
}
offline();

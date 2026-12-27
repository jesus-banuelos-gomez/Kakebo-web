import { compute, check, today, validDate } from "./ledger.js";
import { exportFile, save, finish } from "./storage.js";
import { $, button, actions, dateText } from "./ui.js";
const key = "kakebo.backup";
const addDays = (date, n) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
function prefs() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
function update(changes) {
  localStorage.setItem(key, JSON.stringify({ ...prefs(), ...changes }));
}
const bytes = new TextEncoder();
function encode(data) {
  const view = new Uint8Array(data);
  let str = "";
  for (let i = 0; i < view.length; i += 8192)
    str += String.fromCharCode(...view.subarray(i, i + 8192));
  return btoa(str);
}
function decode(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
async function derive(password, salt) {
  const raw = await crypto.subtle.importKey(
    "raw",
    bytes.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function protect(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await derive(password, salt),
    bytes.encode(JSON.stringify(data)),
  );
  return {
    format: "kakebo-encrypted-1",
    salt: encode(salt),
    iv: encode(iv),
    payload: encode(payload),
  };
}
async function decrypt(data, password) {
  const salt = decode(data.salt),
    iv = decode(data.iv);
  check(salt.length === 16 && iv.length === 12, "Archivo inválido");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    await derive(password, salt),
    decode(data.payload),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
function status() {
  const { last, requested, start } = prefs();
  const base = validDate(last) ? last : validDate(start) ? start : today();
  return {
    next: addDays(base, 7),
    text:
      (validDate(last)
        ? "Última copia confirmada por ti el " + dateText(last)
        : "Sin copias confirmadas") +
      ". " +
      (validDate(requested) && requested !== last
        ? "Última descarga solicitada el " + dateText(requested) + ". "
        : ""),
  };
}
function create(db) {
  const modal = $("dialog");
  modal.innerHTML = `<form><h2>Crear respaldo</h2><p>Se guardará un archivo JSON con tu perfil, cuentas y movimientos. Conserva una copia fuera del navegador, en una carpeta privada.</p><label><input type="checkbox" id="encrypt" checked> Proteger con contraseña</label><div id="secret"><label>Contraseña de 12 caracteres o más<input type="password" autocomplete="new-password" id="pass" minlength="12" required></label><label>Repetir contraseña<input type="password" autocomplete="new-password" id="repeat" required></label><p>Sin esta contraseña no podrás restaurar la copia. Kakebo no la guarda.</p></div><p id="plain" hidden>El archivo será legible por quien tenga acceso a él.</p><p role="alert"></p><button id="download">Descargar copia</button> <button id="cancel" type="button" class="ghost">Cancelar</button></form>`;
  modal.showModal();
  $("#encrypt").onchange = () => {
    const active = $("#encrypt").checked;
    $("#secret").hidden = !active;
    $("#plain").hidden = active;
    $("#pass").disabled = $("#repeat").disabled = !active;
  };
  $("#cancel").onclick = () => modal.close();
  const form = modal.querySelector("form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submit = $("#download");
    try {
      submit.disabled = true;
      const date = today(),
        data = { ...db, backupDate: date };
      const password = $("#pass").value;
      const encrypted = $("#encrypt").checked;
      if (encrypted)
        check(
          password.length >= 12 && password === $("#repeat").value,
          "Comprueba la longitud y que ambas contraseñas coincidan.",
        );
      const result = encrypted ? await protect(data, password) : data;
      if (!modal.open || !form.isConnected) return;
      exportFile(
        encrypted ? { ...result, backupDate: date } : result,
        encrypted ? "kakebo-protegido" : "kakebo",
      );
      update({ requested: date });
      modal.innerHTML =
        "<h2>Comprueba tu descarga</h2><p>Busca el archivo en Descargas. Confirma solo si lo encuentras. El navegador no avisa a Kakebo si cancelas la descarga.</p>";
      actions(modal, [
        button("Ya guardé el archivo", () => {
          update({ last: date, snooze: null });
          location.reload();
        }),
        button("Sin confirmar", () => location.reload(), "ghost"),
      ]);
    } catch (err) {
      form.querySelector("[role=alert]").textContent = err.message;
      submit.disabled = false;
    }
  };
  modal.addEventListener(
    "close",
    () => {
      form.reset();
      if (form.isConnected) form.remove();
    },
    { once: true },
  );
}
export function restorePicker(container) {
  const label = document.createElement("label");
  label.textContent = "Restaurar desde un respaldo";
  const file = document.createElement("input");
  file.type = "file";
  file.id = "import";
  file.accept = ".json,application/json";
  const detail = document.createElement("div");
  label.append(file);
  container.append(label, detail);
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    detail.replaceChildren();
    const failure = () => {
      detail.textContent =
        "No se pudo leer la copia. Verifica el archivo y la contraseña. Tus datos actuales se conservan.";
    };
    function preview(data) {
      compute(data);
      const incoming = {
        version: 1,
        ...(data.profile ? { profile: data.profile } : {}),
        accounts: data.accounts,
        transactions: data.transactions,
        ...(data.noSpend ? { noSpend: data.noSpend } : {}),
      };
      const count =
        data.accounts.reduce((n, a) => n + a.plans.length, 0) +
        data.transactions.filter((t) => t.months).length;
      detail.textContent =
        (validDate(data.backupDate)
          ? "Copia del " + dateText(data.backupDate)
          : "Copia sin fecha") +
        " · " +
        data.accounts.length +
        " cuentas · " +
        data.transactions.length +
        " movimientos · " +
        count +
        " planes MSI. Reemplazará tus datos actuales.";
      actions(detail, [
        button(
          "Restaurar copia",
          () => {
            if (
              !confirm("¿Reemplazar el registro local completo con esta copia?")
            )
              return;
            try {
              save(incoming);
            } catch {
              detail.textContent =
                "No se guardó. Revisa el espacio o recarga si cambiaste datos en otra pestaña.";
              return;
            }
            finish();
            localStorage.removeItem(key);
            if (validDate(data.backupDate) && data.backupDate <= today())
              update({ last: data.backupDate });
            location.href = "index.html";
          },
          "restore",
        ),
        button("Cancelar", () => detail.replaceChildren(), "ghost"),
      ]);
    }
    try {
      file.disabled = true;
      check(selected.size < 10000000, "Archivo demasiado grande.");
      const data = JSON.parse(await selected.text());
      if (data.format !== "kakebo-encrypted-1") return preview(data);
      detail.innerHTML =
        '<label>Contraseña del respaldo<input id="unlock" type="password" autocomplete="off"></label><p role="alert"></p>';
      const field = detail.querySelector("input");
      const open = button("Abrir copia", async () => {
        open.disabled = true;
        try {
          const result = await decrypt(data, field.value);
          if (field.isConnected) preview(result);
        } catch {
          if (field.isConnected)
            detail.querySelector("p").textContent =
              "Contraseña incorrecta o archivo dañado.";
        } finally {
          open.disabled = false;
        }
      });
      detail.append(open);
    } catch {
      failure();
    } finally {
      file.value = "";
      file.disabled = false;
    }
  };
}
export function backups(db) {
  const hasData =
    db.profile ||
    db.accounts.length ||
    db.transactions.length ||
    db.noSpend?.length;
  if (hasData && !validDate(prefs().start)) update({ start: today() });
  const { next, text } = status();
  const panel = $("#backups");
  if (panel) {
    panel.innerHTML =
      "<h2>Respaldo semanal</h2><p>El aviso aparece al abrir Kakebo. Elige el archivo tú mismo al restaurar. Guarda una copia antes de cambiar de equipo o dirección.</p>";
    const note = document.createElement("p");
    note.textContent =
      text +
      (hasData
        ? "Próximo aviso " +
          (next <= today() ? "pendiente" : dateText(next)) +
          "."
        : "");
    const download = button("Crear respaldo", () => create(db));
    download.id = "export";
    panel.append(note, download);
    restorePicker(panel);
  }
  function remind() {
    if (
      !hasData ||
      panel ||
      $("#reminder") ||
      status().next > today() ||
      prefs().snooze === today()
    )
      return;
    const banner = document.createElement("article");
    banner.id = "reminder";
    banner.innerHTML =
      "<h2>Es momento de respaldar</h2><p>Guarda una copia fuera del navegador para poder recuperar tus datos si los borras.</p>";
    actions(banner, [
      button("Crear respaldo", () => create(db)),
      button(
        "Mañana",
        () => {
          update({ snooze: today() });
          banner.remove();
        },
        "ghost",
      ),
    ]);
    $("main").prepend(banner);
  }
  remind();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) remind();
  });
}

const prefix = "kakebo:" + self.registration.scope + ":";
const version = prefix + "20";
const files = [
  "assets/aviso.wav",
  "js/alerts.js",
  "css/notifications.css",
  "js/notifications.js",
  "js/sense.js",
  "index.html",
  "add.html",
  "cuentas.html",
  "configuracion.html",
  "css/global.css",
  "css/dashboard.css",
  "css/cuentas.css",
  "css/transaction.css",
  "plantillas.html",
  "js/tutorial.js",
  "js/profile.js",
  "manifest.webmanifest",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "js/app.js",
  "js/statement.js",
  "js/card.js",
  "js/habit.js",
  "assets/pdf.min.mjs",
  "assets/pdf.worker.min.mjs",
  "assets/pdf-license.txt",
  "js/backup.js",
  "js/ledger.js",
  "js/storage.js",
  "js/ui.js",
  "js/dashboard.js",
  "js/cuentas.js",
  "js/transaction.js",
].map((f) => new URL(f, self.registration.scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c.addAll(files.map((url) => new Request(url, { cache: "reload" }))),
      ),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== version)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method === "POST" &&
    new URL(e.request.url).pathname === sharePath
  ) {
    e.respondWith(receivePdf(e.request));
    return;
  }
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  url.search = "";
  url.hash = "";
  if (url.href === self.registration.scope) url.pathname += "index.html";
  if (files.includes(url.href))
    e.respondWith(
      caches
        .open(version)
        .then(async (c) => (await c.match(url.href)) || fetch(url.href)),
    );
});
self.addEventListener("message", (event) => {
  if (event.data === "ACTIVATE") event.waitUntil(self.skipWaiting());
});
// Interceptar el envío del sistema y entregar el archivo una sola vez, en memoria.
const sharePath = new URL("recibir-pdf", self.registration.scope).pathname;
const inbox = new Map();
const lifetime = 60000;
function redirectShare(token) {
  return Response.redirect(
    new URL("cuentas.html#pdf=" + token, self.registration.scope),
    303,
  );
}
async function receivePdf(request) {
  try {
    if (Number(request.headers.get("content-length")) > 12500000)
      return redirectShare("large");
    const data = await request.formData();
    const files = [...data.values()].filter((v) => typeof v !== "string");
    if (files.length !== 1 || files[0] !== data.get("statement"))
      return redirectShare("invalid");
    const file = files[0];
    if (file.size > 12000000) return redirectShare("large");
    if (!/^%PDF-/.test(await file.slice(0, 5).text()))
      return redirectShare("invalid");
    const token = crypto.randomUUID();
    if (inbox.size >= 4) inbox.delete(inbox.keys().next().value);
    inbox.set(token, { file, expires: Date.now() + lifetime });
    setTimeout(() => inbox.delete(token), lifetime);
    return redirectShare(token);
  } catch {
    return redirectShare("invalid");
  }
}
self.addEventListener("message", (e) => {
  if (e.data?.type !== "take-pdf" || !e.ports[0] || !e.source?.url) return;
  const url = new URL(e.source.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== new URL("cuentas.html", self.registration.scope).pathname
  )
    return;
  const item = inbox.get(e.data.token);
  inbox.delete(e.data.token);
  e.ports[0].postMessage(item && item.expires > Date.now() ? item.file : null);
});

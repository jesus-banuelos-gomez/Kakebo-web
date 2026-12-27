const prefix = "kakebo:" + self.registration.scope + ":";
const version = prefix + "7";
const files = [
  "index.html",
  "add.html",
  "cuentas.html",
  "configuracion.html",
  "css/global.css",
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

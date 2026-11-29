// Fonctionnement hors ligne : réseau d'abord, sinon la copie gardée.
const CACHE = "maisons-v1";
const FICHIERS = ["./", "index.html", "config.js", "qr.js", "photos.js", "app.js", "synchro.js", "manifest.json", "icone-192.png", "icone-512.png"];
const SDK = ["firebase-app.js", "firebase-firestore.js"].map(f => "https://www.gstatic.com/firebasejs/10.14.1/" + f);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(FICHIERS.concat(SDK).map(f => c.add(f).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  // le site github.io est commun à toutes tes applis : on ne nettoie que les caches de celle-ci
  e.waitUntil(caches.keys()
    .then(n => Promise.all(n.filter(x => x.startsWith("maisons-") && x !== CACHE).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const sdk = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (url.origin !== self.location.origin && !sdk) return;
  const garder = res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return res; };
  if (sdk) { e.respondWith(caches.match(req).then(r => r || fetch(req).then(garder))); return; }
  e.respondWith(fetch(req, { cache: "no-cache" }).then(garder)
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});

// Oynatıcı service worker: lets the app open without internet.
// Bump VERSION whenever you upload new files so phones pick up the update.
const VERSION = "tide-v41";
const FILES = ["./", "index.html", "jsmediatags.min.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png", "font-latin.woff2", "font-latin-ext.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // Pages: try the network first so updates arrive, fall back to the saved copy offline.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put("index.html", copy));
      return res;
    }).catch(() => caches.match("index.html")));
    return;
  }
  // Everything else: saved copy first, network if missing.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});

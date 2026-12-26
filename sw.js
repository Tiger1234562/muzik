// Oynatıcı service worker: lets the app open without internet.
// Bump VERSION whenever you upload new files so phones pick up the update.
const VERSION = "tide-v44";
const FILES = ["./", "index.html", "jsmediatags.min.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png", "font-latin.woff2", "font-latin-ext.woff2"];
const WAIT = 1500; // slow network (train, lift): after this long the saved copy opens instead of a blank screen

self.addEventListener("install", e => {
  // "reload": the browser's own cache may still hold the previous version for a few minutes
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  // Only our own old copies: Okuyucu and Almanca live on the same address and keep theirs here too.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("tide-") && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Pages: network first so updates arrive at once, but never wait long and never keep an error page.
async function page(e) {
  const cache = await caches.open(VERSION), saved = await cache.match("index.html");
  const net = fetch(e.request).then(async res => {
    if (!res.ok) throw new Error("status " + res.status);
    if (!res.redirected) await cache.put("index.html", res.clone());
    return res;
  });
  if (!saved) return net;
  e.waitUntil(net.catch(() => {}));
  return Promise.race([net.catch(() => saved), new Promise(r => setTimeout(r, WAIT, saved))]).then(r => r.clone());
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") { e.respondWith(page(e)); return; }
  // Everything else: saved copy first, network if missing.
  e.respondWith(caches.open(VERSION).then(c => c.match(req)).then(hit => hit || fetch(req)));
});

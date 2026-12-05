// Service worker : garde l’appli ouverte même avec une connexion faible. Les données (/api) ne sont jamais mises en cache.
const V = "agenda-v4";
const SHELL = ["/", "/connexion", "/app", "/site.css", "/theme.js", "/pwa.js", "/xlsx.js", "/extra.js", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const keep = res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; };
  if (r.mode === "navigate") {
    // Pages : le réseau d’abord (toujours à jour), le cache si on est hors connexion
    e.respondWith(fetch(r).then(keep).catch(() => caches.match(r).then(m => m || caches.match("/"))));
    return;
  }
  // Fichiers (css, js, icônes) : le cache tout de suite, mis à jour en arrière-plan
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(keep)).then(m => { fetch(r).then(keep).catch(() => {}); return m; }));
});

// Fonctionnement hors ligne : l'appli est gardée en cache, les données sont sur l'appareil
const CACHE = 'seances-foot-v2.0';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/logic.js', 'js/editor.js', 'js/ai.js', 'js/seed.js', 'js/icons.js', 'js/terrain.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const EXTRA = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(SHELL); for (const u of EXTRA) { try { await c.add(u); } catch { } } }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/supabase\.co$|openai\.com$|googleapis\.com$/.test(u.hostname) && !u.hostname.startsWith('fonts')) return; // API : toujours en direct
  // Fichiers de l'appli : réseau d'abord (mises à jour immédiates), cache si hors ligne
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(h => h || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok && /jsdelivr|gstatic|fonts\.googleapis/.test(u.hostname)) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; })));
});

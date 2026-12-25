const V = 'vc-v63';
const SHELL = ['./', './index.html', './style.css', './data.js', './highlight.js', './core.js', './sync.js', './ce.js', './runner.js', './app.js', './compiler.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './materials/index.json', './school/index.json', './catalog.json', './art/scene-light.svg', './art/scene-dark.svg', './art/scene-newyear.svg', './art/scene-forest.svg', './art/scene-sunset.svg', './art/scene-space.svg', './art/scene-light-static.svg', './art/scene-dark-static.svg', './art/scene-newyear-static.svg', './art/scene-forest-static.svg', './art/scene-sunset-static.svg', './art/scene-space-static.svg'];
const FRESH = /\/(catalog\.json|materials\/|school\/|contests\/|compiler\.js)/;   // сначала сеть, при отказе кэш

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && !k.startsWith('vc-wasmcc')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
function netFirst(req, ms){
  return new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(req, {ignoreSearch: true}).then(h => h || Response.error());
    const t = setTimeout(() => { if (!done) { done = true; fallback().then(resolve); } }, ms);
    fetch(req, {cache:'no-cache'}).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); }
      if (!done) { done = true; clearTimeout(t); resolve(res); }
    }).catch(() => { if (!done) { done = true; clearTimeout(t); fallback().then(resolve); } });
  });
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && FRESH.test(url.pathname)) { e.respondWith(netFirst(req, 3000)); return; }
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/pyodide/')) {          // Python (Pyodide): один раз скачали, дальше из кэша
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  if (/\/wasmcc\/p\//.test(url.pathname)) return;       // части компилятора кэширует сам установщик
  if (/\/wasmcc\//.test(url.pathname)) {            // тяжёлый офлайн-компилятор живёт в своём кэше
    e.respondWith(caches.open('vc-wasmcc-v1').then(c => c.match(req.url).then(hit => hit || fetch(req).then(res => { if (res && res.ok && !/\/(clang|lld|sysroot\.tar)$/.test(url.pathname)) c.put(req.url, res.clone()); return res; }))));
    return;
  }
  // оболочка: из кэша, но обновляем в фоне, чтобы правки доезжали со второго открытия
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => {
    const net = fetch(req).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); } return res; }).catch(() => null);
    if (hit) return hit;
    return net.then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
  }));
});

/**
 * sw.js — Service Worker de Leonida Hub.
 *
 * - Precarga la aplicación y los datos para que funcione sin conexión.
 * - Navegación: red primero y, si no hay conexión, index.html en caché
 *   (solo se guardan respuestas correctas, nunca páginas de error).
 * - Archivos propios (JS, CSS, datos, imágenes): RED PRIMERO con copia en caché.
 *   Con conexión siempre llega la última versión publicada (nunca se mezclan
 *   módulos viejos y nuevos); sin conexión se sirve la copia guardada.
 * - Bibliotecas del CDN (Chart.js, Leaflet): se guardan la primera vez que se usan.
 * - Al publicar una versión nueva, cambia VERSION: la web mostrará un aviso
 *   «Actualizar ahora» y borrará las cachés antiguas.
 */
const VERSION = '12.0.2';
const CACHE = `leonida-hub-v${VERSION}`;
const RUNTIME = `leonida-hub-runtime-v${VERSION}`;

const PRECACHE = [
  './', 'index.html', 'manifest.json',
  'css/style.css', 'css/animations.css', 'css/responsive.css', 'css/v2.css', 'css/v3.css', 'css/v4.css',
  'js/app.js', 'js/router.js', 'js/data.js', 'js/storage.js', 'js/ui.js', 'js/search.js', 'js/progress.js', 'js/achievements.js', 'js/boot-theme.js',
  'js/home.js', 'js/map.js', 'js/vehicles.js', 'js/weapons.js', 'js/missions.js', 'js/characters.js', 'js/economy.js',
  'js/secrets.js', 'js/info.js', 'js/tools.js', 'js/admin.js',
  'js/games.js', 'js/garage.js', 'js/customs.js', 'js/phone.js', 'js/immersive.js', 'js/planner.js', 'js/diary.js',
  'js/encyclopedia.js', 'js/assistant.js', 'js/museum.js', 'js/quiz.js',
  'js/notify.js', 'js/cards.js', 'js/challenges.js', 'js/companion.js', 'js/stats.js', 'js/board.js', 'js/times.js', 'js/compare.js', 'js/minigames.js', 'js/print.js', 'js/cloud.js', '404.html', 'offline.html',
  'js/intro.js', 'js/fauna.js', 'js/visit.js', 'js/radio.js', 'js/decisions.js', 'js/snapmatic.js', 'js/updates.js', 'js/library.js',
  'data/meta.json', 'data/sources.json', 'data/vehicles.json', 'data/weapons.json', 'data/missions.json', 'data/characters.json',
  'data/collectibles.json', 'data/completion.json', 'data/trophies.json', 'data/locations.json', 'data/news.json', 'data/secrets.json', 'data/guide.json', 'data/museum.json', 'data/library.json',
  'assets/icons/icon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/icon-maskable-512.png', 'assets/icons/apple-touch-icon.png',
  'assets/images/skyline.svg', 'assets/images/hero.svg', 'assets/images/leonida-schematic.svg', 'assets/images/leonida-map.webp'
];
const CDN_HOSTS = ['cdn.jsdelivr.net'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: 'reload' })))));
  // No se activa solo: espera a que el usuario pulse «Actualizar ahora» (salvo en la primera instalación).
  if (!self.registration.active) self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('leonida-hub') && k !== CACHE && k !== RUNTIME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  // cache: 'no-cache' obliga a revalidar con el servidor (petición condicional, barata)
  const sameOrigin = new URL(request.url).origin === self.location.origin;
  const network = fetch(request, sameOrigin ? { cache: 'no-cache' } : undefined).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await network) || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

async function networkFirst(request) {
  try {
    const res = await fetch(request, { cache: 'no-cache' });
    if (res && res.ok) {
      const inPre = await caches.match(request, { cacheName: CACHE, ignoreSearch: true });
      const c = await caches.open(inPre ? CACHE : RUNTIME); c.put(request, res.clone());
    }
    return res;
  } catch {
    return (await caches.match(request, { ignoreSearch: true })) || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Navegación: red primero, index.html de reserva
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(res => {
      const isRoot = url.pathname === '/' || url.pathname.endsWith('/index.html');
      if (res.ok && isRoot) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('index.html', copy)); }
      return res;
    }).catch(async () => (await caches.match('index.html')) || (await caches.match('./')) || (await caches.match('offline.html')) || Response.error()));
    return;
  }
  // Funciones de servidor (configuración de cuentas): nunca se guardan en caché
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  // Archivos propios: red primero, caché como reserva sin conexión
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(new Request(url.href)));
    return;
  }
  // Bibliotecas del CDN
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req, RUNTIME));
  }
});

const root = "/smarttv-remote/";
const version = 'smarttv-phone-5363291372f34965';
const assets = new Set(["/smarttv-remote/remote/assets/78a542bd055f9a1e/remote.js", "/smarttv-remote/remote/assets/ca3e104fb7d0878e/touchpad.js", "/smarttv-remote/remote/assets/2b98652a0fdd239b/handset.css", "/smarttv-remote/remote/assets/d07bec01e3b07ac6/themes.css", "/smarttv-remote/remote/assets/bf72084f9b517396/gallery-palette.js", "/smarttv-remote/remote/assets/bf24cf068e278307/tokens.css", "/smarttv-remote/hosted-4cbecf3edb33fba5.js", "/smarttv-remote/static/art/smarttv-192.png", "/smarttv-remote/static/art/smarttv-512.png", "/smarttv-remote/static/art/smarttv-maskable.png", "/smarttv-remote/static/art/smarttv.svg", "/smarttv-remote/static/fonts/fraunces.woff2", "/smarttv-remote/static/fonts/manrope.woff2", "/smarttv-remote/static/fonts/OFL-Fraunces.txt", "/smarttv-remote/static/fonts/OFL-Manrope.txt", "/smarttv-remote/manifest.webmanifest", "/smarttv-remote/"]);
self.addEventListener('install', event => event.waitUntil((async () => {
  await (await caches.open(version)).addAll([...assets]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('smarttv-phone-') && key !== version) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !assets.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    if (url.pathname !== root) return (await cache.match(url.pathname)) || fetch(event.request);
    try { return await fetch(event.request); }
    catch { return (await cache.match(root)) || Response.error(); }
  })());
});

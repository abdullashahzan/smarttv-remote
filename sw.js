const root = "/smarttv-remote/";
const version = 'smarttv-phone-4d2ae77556e1ab7e';
const assets = new Set(["/smarttv-remote/remote/assets/96e16ed7b36fe29c/remote.js", "/smarttv-remote/remote/assets/81929a2f51f4d4b4/touchpad.js", "/smarttv-remote/remote/assets/9b6b77f63ef5ad5e/jsQR.js", "/smarttv-remote/remote/assets/c5a58c083425b3ab/handset.css", "/smarttv-remote/remote/assets/d07bec01e3b07ac6/themes.css", "/smarttv-remote/remote/assets/bf72084f9b517396/gallery-palette.js", "/smarttv-remote/remote/assets/bf24cf068e278307/tokens.css", "/smarttv-remote/hosted-2e4f5c2c262ab6df.js", "/smarttv-remote/static/art/smarttv-192.png", "/smarttv-remote/static/art/smarttv-512.png", "/smarttv-remote/static/art/smarttv-maskable.png", "/smarttv-remote/static/art/smarttv.svg", "/smarttv-remote/static/fonts/fraunces.woff2", "/smarttv-remote/static/fonts/manrope.woff2", "/smarttv-remote/static/fonts/OFL-Fraunces.txt", "/smarttv-remote/static/fonts/OFL-Manrope.txt", "/smarttv-remote/manifest.webmanifest", "/smarttv-remote/"]);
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

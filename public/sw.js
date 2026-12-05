// Retires the Workbox service worker from the previous site without reloading open tabs.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const previousCaches = new Set([
      `workbox-precache-v2-${scope}`,
      'js-css-cache',
      'html-cache',
      'images-cache',
    ]);
    const names = await caches.keys();
    await Promise.allSettled(names.filter(name => previousCaches.has(name)).map(name => caches.delete(name)));
    await self.clients.claim();
    await self.registration.unregister();
  })());
});

/* Apex Admin Dedicated Service Worker (scoped strictly to /admin/) */
const CACHE_VERSION = 'apex-admin-shell-v1';
const OFFLINE_URL = '/admin-offline.html';
const STATIC_PRECACHE = [
  OFFLINE_URL,
  '/admin-manifest.webmanifest',
  '/admin-icons/apple-touch-icon-180.png',
  '/admin-icons/admin-icon-192.png',
  '/admin-icons/admin-icon-512.png',
  '/admin-icons/admin-icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(STATIC_PRECACHE)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('apex-admin-') && k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableStaticAsset(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/')) return false;
  return (
    url.pathname.startsWith('/static/') ||
    url.pathname.startsWith('/admin-icons/') ||
    url.pathname === OFFLINE_URL ||
    url.pathname === '/admin-manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // SECURITY: Never intercept or cache authenticated API calls or cross-origin backend calls.
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin) {
    return;
  }

  // Navigation requests inside /admin/: always network-first, branded offline fallback on failure.
  if (request.mode === 'navigate' && url.pathname.startsWith('/admin')) {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_VERSION);
        const offline = await cache.match(OFFLINE_URL);
        return (
          offline ||
          new Response('Offline. Connect to internet to manage Apex Sports Arena.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  // Static app shell bundles, icons, manifest: stale-while-revalidate (no PII/API data).
  if (isCacheableStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        return cached || (await fetchPromise) || Response.error();
      })
    );
  }
});

// Privacy-safe push notification handler (Android Chrome & iOS 16.4+ Home Screen Web Apps)
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Apex Admin Alert', body: 'New operational update in Apex Admin.' };
  }

  const title = String(payload.title || 'Apex Admin Alert').slice(0, 80);
  const body = String(payload.body || 'Open Apex Admin to view updated status.').slice(0, 140);
  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/admin')
      ? payload.url
      : '/admin/bookings';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/admin-icons/admin-icon-192.png',
      badge: '/admin-icons/admin-icon-192.png',
      tag: String(payload.tag || 'apex-admin-alert'),
      renotify: false,
      data: { url: targetUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/admin/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if (client.url.includes('/admin') && 'focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});

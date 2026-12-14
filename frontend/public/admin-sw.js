/* Apex Admin Dedicated Service Worker (served at /admin-sw.js, scoped strictly to /admin/) */
const SW_BUILD_ID = '__APEX_ADMIN_BUILD_ID__';
const CACHE_VERSION = `apex-admin-${SW_BUILD_ID}`;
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
  // Do NOT call self.skipWaiting() unconditionally in install:
  // On subsequent deployments, keep the updated worker in "waiting" state so the open
  // Admin PWA surfaces "Update available - Update now" without tearing down active forms
  // or serving mismatched lazy-loaded chunks mid-session.
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          STATIC_PRECACHE.map((assetUrl) =>
            fetch(assetUrl, { cache: 'no-store', credentials: 'same-origin' }).then((res) => {
              if (res && res.status === 200) {
                return cache.put(assetUrl, res);
              }
              return null;
            })
          )
        )
      )
      .catch(() => {})
  );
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
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'GET_BUILD_ID') {
    const replyPayload = { type: 'BUILD_ID', buildId: SW_BUILD_ID, cacheVersion: CACHE_VERSION };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(replyPayload);
    } else if (event.source && event.source.postMessage) {
      event.source.postMessage(replyPayload);
    }
  }
});

function isHashedStaticBundle(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/static/js/') ||
      url.pathname.startsWith('/static/css/') ||
      url.pathname.startsWith('/static/media/'))
  );
}

function isNonHashedAdminAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/admin-icons/') ||
      url.pathname === OFFLINE_URL ||
      url.pathname === '/admin-manifest.webmanifest')
  );
}

function isSafeStaticResponse(res, expectNonHtml = true) {
  // Never cache 403/404/5xx or HTML fallbacks masquerading as JS/CSS.
  if (!res || res.status !== 200 || res.type !== 'basic') return false;
  if (expectNonHtml) {
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return false;
  }
  return true;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // SECURITY & UPDATE INTEGRITY:
  // Never intercept or cache authenticated API calls, cross-origin requests,
  // Authorization-bearing requests, or SW/version metadata files.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/admin-sw.js' ||
    url.pathname === '/admin-version.json' ||
    url.pathname === '/admin/sw.js' ||
    url.pathname === '/admin/version.json' ||
    request.headers.has('authorization')
  ) {
    return;
  }

  // Navigation requests inside /admin*: always network-first with HTTP cache bypass
  // and never cache HTML responses (especially 403/5xx).
  if (request.mode === 'navigate' && url.pathname.startsWith('/admin')) {
    event.respondWith(
      fetch(request.url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      }).catch(async () => {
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

  // Content-hashed webpack bundles (/static/js/*, /static/css/*, /static/media/*):
  // cache-first inside build-scoped CACHE_VERSION; old versions purged on activate.
  if (isHashedStaticBundle(url)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (isSafeStaticResponse(res, true)) {
            cache.put(request, res.clone()).catch(() => {});
          }
          return res;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // Manifest, icons, offline page: network-first (no-store) with cached offline fallback.
  if (isNonHashedAdminAsset(url)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        try {
          const res = await fetch(request.url, {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
          });
          if (isSafeStaticResponse(res, url.pathname !== OFFLINE_URL)) {
            cache.put(request, res.clone()).catch(() => {});
          }
          return res;
        } catch {
          const cached = await cache.match(request);
          return cached || Response.error();
        }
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

/* eslint-disable no-restricted-globals */
const SW_VERSION = '2026-12-07-v3';
const STATIC_CACHE = `bchat-static-${SW_VERSION}`;
const IS_LOCAL_HOST =
  self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

const PRECACHE_ASSETS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icons/icon-32x32.png',
  '/icons/icon-48x48.png',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-192x192.png',
  '/icons/apple-touch-icon.png',
];

function isSafeStaticAsset(pathname) {
  if (
    pathname === '/offline.html' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/icons/')
  ) {
    return true;
  }
  // Never cache unhashed next dev chunks on localhost dev server
  if (pathname.startsWith('/_next/static/') && !IS_LOCAL_HOST) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      );
      // Activate immediately only if no prior active controller exists
      if (!self.registration.active) {
        await self.skipWaiting();
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE)
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET mutations
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // Never cache cross-origin traffic
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache API endpoints, Next.js RSC payloads, uploaded media, or auth routes
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/storage/') ||
    url.searchParams.has('_rsc') ||
    request.headers.get('rsc') === '1'
  ) {
    return;
  }

  // Page navigations: strictly network-only so private/auth data is never stale;
  // fall back cleanly to branded /offline.html when device has no connectivity.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        const offlinePage = await cache.match('/offline.html');
        if (offlinePage) {
          return offlinePage;
        }
        return new Response('Offline — please reconnect to use B Chat.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // Safe static build chunks & icons: Cache-First + background refresh
  if (isSafeStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          // Non-blocking background refresh
          fetch(request)
            .then((networkRes) => {
              if (networkRes && networkRes.ok && networkRes.type === 'basic') {
                cache.put(request, networkRes.clone()).catch(() => {});
              }
            })
            .catch(() => {});
          return cached;
        }
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            cache.put(request, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          return new Response('', { status: 504 });
        }
      })()
    );
  }
});

self.addEventListener('message', (event) => {
  const payload = event.data || {};
  if (payload.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (payload.type === 'CLEAR_USER_DATA') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        );
        if (self.registration && typeof self.registration.getNotifications === 'function') {
          const notifications = await self.registration.getNotifications();
          notifications.forEach((n) => n.close());
        }
        if (typeof navigator !== 'undefined' && typeof navigator.clearAppBadge === 'function') {
          navigator.clearAppBadge().catch(() => {});
        }
      })()
    );
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = {
      title: 'B Chat WhatsApp CRM',
      body: event.data.text() || 'New activity in your workspace',
      url: '/inbox',
    };
  }

  const title = data.title || 'New WhatsApp Message';
  const body = data.body || 'Tap to view conversation';
  const targetUrl = data.url || '/inbox';
  const conversationId = data.conversationId || null;

  const options = {
    body,
    icon: data.icon || '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    tag: data.tag || (conversationId ? `bchat-conv-${conversationId}` : 'bchat-notification'),
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: targetUrl,
      conversationId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = data.url || '/inbox';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'PUSH_NOTIFICATION_CLICK',
            url: targetPath,
            conversationId: data.conversationId || null,
          });
          if (!client.url.includes('/inbox') && 'navigate' in client) {
            await client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

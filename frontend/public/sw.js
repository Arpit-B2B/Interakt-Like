/* eslint-disable no-restricted-globals */
const SW_VERSION = '2026-12-09-v4';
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
      // Activate updated push/notification handlers right away without forcing a page reload
      await self.skipWaiting();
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
  let data = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = parsed;
      }
    } catch {
      const fallbackText = typeof event.data.text === 'function' ? event.data.text() : '';
      data = {
        title: 'B Chat WhatsApp CRM',
        body: fallbackText || 'New activity in your workspace',
        url: '/inbox',
      };
    }
  } else {
    data = {
      title: 'B Chat WhatsApp CRM',
      body: 'New activity in your workspace',
      url: '/inbox',
    };
  }

  const title = typeof data.title === 'string' && data.title.trim() ? data.title : 'New WhatsApp Activity';
  const body = typeof data.body === 'string' && data.body.trim() ? data.body : 'Tap to view conversation';
  const targetUrl = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/inbox';
  const conversationId = data.conversationId ? Number(data.conversationId) : null;
  const eventType = typeof data.eventType === 'string' ? data.eventType : 'message';
  const timestamp = typeof data.timestamp === 'number' ? data.timestamp : Date.now();
  const icon = typeof data.icon === 'string' && data.icon.startsWith('/') ? data.icon : '/icons/icon-192x192.png';
  const badge = typeof data.badge === 'string' && data.badge.startsWith('/') ? data.badge : '/icons/icon-192x192.png';
  const tag =
    typeof data.tag === 'string' && data.tag.trim()
      ? data.tag.trim()
      : conversationId
        ? `bchat-conv-${conversationId}-${timestamp}`
        : `bchat-notification-${timestamp}`;

  const options = {
    body,
    icon,
    badge,
    tag,
    renotify: true,
    silent: false,
    timestamp,
    vibrate: [120, 60, 120],
    data: {
      url: targetUrl,
      conversationId,
      eventType,
    },
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);

      try {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin)) {
            client.postMessage({
              type: 'PUSH_RECEIVED',
              notification: {
                title,
                body,
                url: targetUrl,
                conversationId,
                eventType,
                tag,
                timestamp,
              },
            });
          }
        }
      } catch {
        // Ignore foreground client broadcast failures; OS notification already shown
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/inbox';
  const targetUrl = new URL(targetPath, self.location.origin).href;
  const conversationId = data.conversationId ? Number(data.conversationId) : null;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const sameOriginClients = windowClients.filter((c) => c.url.startsWith(self.location.origin));
      const preferredClient =
        sameOriginClients.find((c) => {
          try {
            return new URL(c.url).pathname.startsWith('/inbox');
          } catch {
            return false;
          }
        }) ||
        sameOriginClients.find((c) => c.focused) ||
        sameOriginClients[0];

      if (preferredClient && 'focus' in preferredClient) {
        try {
          await preferredClient.focus();
        } catch {
          // Focus may fail in restricted mobile webview states
        }

        let isInboxClient = false;
        try {
          isInboxClient = new URL(preferredClient.url).pathname.startsWith('/inbox');
        } catch {
          isInboxClient = false;
        }

        if (!isInboxClient && 'navigate' in preferredClient) {
          await preferredClient.navigate(targetUrl).catch(() => {});
        }

        preferredClient.postMessage({
          type: 'PUSH_NOTIFICATION_CLICK',
          url: targetPath,
          conversationId,
        });
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

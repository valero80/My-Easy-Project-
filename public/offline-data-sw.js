// Service Worker for Offline Essential Data Caching, System Color-Scheme Auto-Detection & Background Push Notifications
const CACHE_NAME = 'mep-essential-data-v4';
const SYSTEM_THEME_CACHE_URL = '/offline-cache/system-theme-preference.json';
const BRAND_ICONS_TO_PRECACHE = [
  '/manifest.webmanifest?v=3',
  '/pwa-192x192.png?v=3',
  '/pwa-512x512.png?v=3',
  '/pwa-maskable-512x512.png?v=3',
  '/apple-touch-icon.png?v=3',
  '/icon.svg?v=3',
  '/favicon.ico?v=3',
  '/assets/aistudio/1793739153965_ba98c3b0.jpg',
];

let swThemeAutoState = {
  systemScheme: null, // 'dark' | 'light' | null
  effectiveTheme: null, // 'dark' | 'light' | null
  autoSyncEnabled: true,
  detectedVia: 'pending',
  updatedAt: null,
};

async function persistSystemThemeState(nextState) {
  swThemeAutoState = { ...swThemeAutoState, ...nextState };
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      new Request(SYSTEM_THEME_CACHE_URL),
      new Response(JSON.stringify(swThemeAutoState), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      })
    );
  } catch {
    // Ignore CacheStorage write errors in restricted contexts
  }
  return swThemeAutoState;
}

async function readCachedSystemThemeState() {
  if (swThemeAutoState.systemScheme) return swThemeAutoState;
  try {
    const cache = await caches.open(CACHE_NAME);
    const matched = await cache.match(SYSTEM_THEME_CACHE_URL);
    if (matched) {
      const parsed = await matched.json();
      if (parsed && (parsed.systemScheme === 'dark' || parsed.systemScheme === 'light')) {
        swThemeAutoState = { ...swThemeAutoState, ...parsed };
      }
    }
  } catch {
    // Ignore parse errors
  }
  return swThemeAutoState;
}

async function broadcastSystemThemeToClients(state, excludeClientId) {
  try {
    const clientList = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of clientList) {
      if (excludeClientId && client.id === excludeClientId) continue;
      client.postMessage({
        type: 'SW_SYSTEM_THEME_SYNC',
        payload: state,
      });
    }
  } catch {
    // Ignore client broadcast errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(BRAND_ICONS_TO_PRECACHE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('mep-essential-data-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        );
        await readCachedSystemThemeState();
      } catch {
        // Ignore cleanup errors
      }
      await self.clients.claim();
    })()
  );
});

// Listen for messages from the main thread to cache data, synchronize system theme, OR trigger background push notifications
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SYSTEM_THEME_PREFERENCE_REPORT') {
    const payload = event.data.payload || {};
    const scheme =
      payload.systemScheme === 'dark' || payload.systemScheme === 'light'
        ? payload.systemScheme
        : payload.prefersDark
          ? 'dark'
          : 'light';
    const autoSyncEnabled =
      payload.autoSyncEnabled !== undefined
        ? Boolean(payload.autoSyncEnabled)
        : swThemeAutoState.autoSyncEnabled;

    const senderId = event.source && 'id' in event.source ? event.source.id : undefined;

    event.waitUntil(
      (async () => {
        const nextState = await persistSystemThemeState({
          systemScheme: scheme,
          effectiveTheme: scheme,
          autoSyncEnabled,
          detectedVia: payload.source || 'matchMedia',
          updatedAt: new Date().toISOString(),
        });
        await broadcastSystemThemeToClients(nextState, payload.broadcastAll ? undefined : senderId);
      })()
    );
    return;
  }

  if (event.data.type === 'THEME_AUTO_MODE_SET') {
    const autoSyncEnabled = Boolean(event.data.payload?.autoSyncEnabled);
    const scheme =
      event.data.payload?.systemScheme === 'dark' || event.data.payload?.systemScheme === 'light'
        ? event.data.payload.systemScheme
        : swThemeAutoState.systemScheme;

    event.waitUntil(
      (async () => {
        const nextState = await persistSystemThemeState({
          autoSyncEnabled,
          ...(scheme ? { systemScheme: scheme, effectiveTheme: scheme } : {}),
          updatedAt: new Date().toISOString(),
        });
        await broadcastSystemThemeToClients(nextState);
      })()
    );
    return;
  }

  if (event.data.type === 'QUERY_SYSTEM_THEME_PREFERENCE') {
    const hintScheme =
      event.data.payload?.fallbackScheme === 'dark' || event.data.payload?.fallbackScheme === 'light'
        ? event.data.payload.fallbackScheme
        : null;

    event.waitUntil(
      (async () => {
        const current = await readCachedSystemThemeState();
        const resolved =
          current.systemScheme || hintScheme
            ? {
                ...current,
                systemScheme: current.systemScheme || hintScheme,
                effectiveTheme: current.effectiveTheme || current.systemScheme || hintScheme,
              }
            : current;
        if (event.source && 'postMessage' in event.source) {
          event.source.postMessage({
            type: 'SW_SYSTEM_THEME_SYNC',
            payload: resolved,
          });
        } else {
          await broadcastSystemThemeToClients(resolved);
        }
      })()
    );
    return;
  }

  if (event.data.type === 'CACHE_ESSENTIAL_DATA') {
    const { key, payload } = event.data;
    const targetKey = key || 'essential-state.json';
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => {
        const response = new Response(
          JSON.stringify({
            cachedAt: new Date().toISOString(),
            data: payload,
          }),
          {
            headers: { 'Content-Type': 'application/json' },
          }
        );
        return cache.put(new Request(`/offline-cache/${targetKey}`), response);
      })
    );
    return;
  }

  // Trigger a native OS / Browser Service Worker notification (works even when tab is in background)
  if (
    event.data.type === 'DISPATCH_SW_PUSH_NOTIFICATION' ||
    event.data.type === 'SHOW_URGENT_NOTIFICATION'
  ) {
    const payload = event.data.payload || {};
    const title = payload.title || 'My Easy Project — Alerte Critique';
    const options = {
      body: payload.body || 'Nouvelle notification urgente reçue dans votre espace.',
      icon: payload.icon || '/pwa-192x192.png',
      badge: payload.badge || '/pwa-192x192.png',
      tag: payload.tag || `mep-push-${Date.now()}`,
      renotify: true,
      requireInteraction:
        payload.requireInteraction !== undefined ? payload.requireInteraction : true,
      vibrate: [200, 100, 200, 100, 300],
      data: {
        url: payload.url || '/',
        targetTab: payload.targetTab || 'alerts',
        category: payload.category || 'critical_alert',
        docId: payload.docId || null,
        alertId: payload.alertId || null,
        timestamp: new Date().toISOString(),
      },
      actions: [
        { action: 'open_app', title: 'Ouvrir dans My Easy Project' },
        { action: 'acknowledge', title: 'Marquer comme lu' },
      ],
    };

    event.waitUntil(self.registration.showNotification(title, options));
  }
});

// Listen for Web Push API events from push servers
self.addEventListener('push', (event) => {
  let payload = {
    title: 'My Easy Project — Alerte Prioritaire',
    body: 'Une nouvelle facture urgente ou alerte critique requiert votre attention immédiate.',
    targetTab: 'alerts',
    category: 'urgent_push',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || `mep-webpush-${Date.now()}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [250, 100, 250, 100, 400],
    data: {
      url: payload.url || '/',
      targetTab: payload.targetTab || 'alerts',
      category: payload.category || 'urgent_push',
      docId: payload.docId || null,
      alertId: payload.alertId || null,
      timestamp: new Date().toISOString(),
    },
    actions: [
      { action: 'open_app', title: 'Consulter maintenant' },
      { action: 'acknowledge', title: 'Acquitter' },
    ],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

// Handle user clicks on the Service Worker push notification
self.addEventListener('notificationclick', (event) => {
  const notificationData = event.notification.data || {};
  const action = event.action || 'open_app';
  event.notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'SW_NOTIFICATION_CLICKED',
            action,
            payload: notificationData,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(notificationData.url || '/');
      }
    })
  );
});

// Optimized fetch handler:
// 1. Detects Sec-CH-Prefers-Color-Scheme Client Hint on navigation/fetch requests & broadcasts light/dark changes.
// 2. Serves /offline-cache/* (including live system theme preference) cleanly offline.
// 3. Uses fast cache-first + background refresh for static brand/PWA icons.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  const url = new URL(req.url);

  // Detect OS Color-Scheme Client Hint whenever provided by the browser
  const chSchemeRaw = (req.headers.get('Sec-CH-Prefers-Color-Scheme') || '')
    .replace(/"/g, '')
    .trim()
    .toLowerCase();
  if (chSchemeRaw === 'dark' || chSchemeRaw === 'light') {
    if (
      swThemeAutoState.systemScheme !== chSchemeRaw ||
      swThemeAutoState.detectedVia !== 'sec-ch-prefers-color-scheme'
    ) {
      event.waitUntil(
        persistSystemThemeState({
          systemScheme: chSchemeRaw,
          effectiveTheme: chSchemeRaw,
          detectedVia: 'sec-ch-prefers-color-scheme',
          updatedAt: new Date().toISOString(),
        }).then((updated) => broadcastSystemThemeToClients(updated))
      );
    }
  }

  if (url.pathname === SYSTEM_THEME_CACHE_URL) {
    event.respondWith(
      readCachedSystemThemeState().then(
        (state) =>
          new Response(JSON.stringify(state), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
          })
      )
    );
    return;
  }

  if (url.pathname.startsWith('/offline-cache/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(req).then((response) => {
          if (response) return response;
          return new Response(JSON.stringify({ error: 'Not found in offline cache' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        });
      })
    );
    return;
  }

  // Fast cache-first with background revalidation for static PWA icons/manifest
  if (
    url.origin === self.location.origin &&
    (url.pathname === '/manifest.webmanifest' ||
      url.pathname.startsWith('/pwa-') ||
      url.pathname === '/apple-touch-icon.png' ||
      url.pathname === '/icon.svg' ||
      url.pathname === '/favicon.ico')
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((netRes) => {
            if (netRes && netRes.ok) {
              cache.put(req, netRes.clone()).catch(() => {});
            }
            return netRes;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const fresh = await networkPromise;
        return fresh || new Response('', { status: 504 });
      })
    );
  }
});

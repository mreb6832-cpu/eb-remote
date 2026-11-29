/**
 * EB-REMOTE — Progressive Web App Service Worker
 * Manages caching, offline UI availability, and network routing.
 * Ensures local bridge and TV command traffic always bypasses cache.
 */

const CACHE_NAME = 'eb-remote-v1.0.0';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './remote.html',
  './css/style.css',
  './js/app.js',
  './js/discovery.js',
  './js/connection.js',
  './js/remote.js',
  './manifest.json',
  './icons/icon.svg'
];

// Install Event: Pre-cache core application shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[EB-REMOTE SW] Pre-caching offline application shell');
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate Event: Clean up legacy caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[EB-REMOTE SW] Deleting obsolete cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Fetch Event: Cache-First for static assets; Live Network for API/TV commands
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 1. Always bypass cache for Bridge API calls and TV LAN endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.port === '3000' ||
    url.port === '8060' ||
    url.port === '8001' ||
    url.port === '8002' ||
    request.method !== 'GET'
  ) {
    event.respondWith(fetch(request));
    return;
  }

  // 2. Cache-first strategy with network fallback for app shell assets
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Return cached asset, fetch update in background
        fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
          }
        }).catch(() => {});
        return cachedResponse;
      }

      // If not in cache, fetch from network
      return fetch(request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        // Offline fallback for navigation requests
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});

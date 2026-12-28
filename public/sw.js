const CACHE_NAME = "brikzo-pwa-v1";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/logo.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
];

// External hosts and paths that must always hit the network directly
const BYPASS_HOSTS = [
  "firestore.googleapis.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "firebase.googleapis.com",
  "firebaseinstallations.googleapis.com",
  "firebasestorage.googleapis.com",
  "onesignal.com",
  "api.onesignal.com",
  "cdn.onesignal.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((url) =>
            fetch(url, { cache: "no-cache" }).then((response) => {
              if (response && response.ok) {
                return cache.put(url, response);
              }
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST/PUT/DELETE API or Firebase writes)
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // Only handle http(s) requests
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Always bypass Firebase, OneSignal, and other live cross-origin APIs
  if (
    BYPASS_HOSTS.some(
      (host) => url.hostname === host || url.hostname.endsWith("." + host)
    )
  ) {
    return;
  }

  // Only cache same-origin requests; let external CDNs/APIs pass straight through
  if (url.origin !== self.location.origin) return;

  // Always bypass backend API routes and service worker scripts
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/sw.js" ||
    url.pathname === "/OneSignalSDKWorker.js" ||
    url.pathname.toLowerCase().endsWith(".apk")
  ) {
    return;
  }

  // Network-first for HTML navigations so deployments update immediately
  if (
    request.mode === "navigate" ||
    (request.headers.get("accept") || "").includes("text/html")
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match("/index.html") || caches.match("/"))
        )
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

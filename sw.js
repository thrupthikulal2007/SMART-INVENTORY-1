// ============================================================
//  StoreWise – Service Worker (Offline App Shell + Notifications)
// ============================================================

const CACHE_NAME = "storewise-offline-v1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/inventory.html",
  "/reorder.html",
  "/sales.html",
  "/login.html",
  "/manifest.json",
  "/assets/icon.svg",
  "/css/style.css",
  "/js/config.js",
  "/js/supabase.js",
  "/js/i18n.js",
  "/js/offline-backup.js",
  "/js/notifications.js",
  "/js/standard-units.js",
  "/js/dashboard.js",
  "/js/inventory.js",
  "/js/reorder.js",
  "/js/sales.js",
  "/js/pos.js",
  "/js/bulk-import.js",
  "/js/bill-import.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // Cache each file individually so one missing asset doesn't fail install
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Network-first with offline cache fallback for local pages & assets
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Only cache same-origin app shell files; skip API endpoints & cross-origin requests
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        // Match exact URL (ignoring query strings like ?filter=low_stock)
        const cached =
          (await caches.match(req, { ignoreSearch: true })) ||
          (await caches.match(url.pathname, { ignoreSearch: true }));
        if (cached) return cached;
        if (req.mode === "navigate") {
          return caches.match("/index.html");
        }
        return new Response("Offline — resource not cached yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain" }
        });
      })
  );
});

// Listen for notification requests from any open tab
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SHOW_NOTIFICATION" && data.title) {
    const options = {
      body: data.body || "",
      icon: "/assets/icon.svg",
      badge: "/assets/icon.svg",
      tag: data.tag || "storewise-alert",
      renotify: Boolean(data.renotify),
      requireInteraction: Boolean(data.requireInteraction),
      data: {
        url: data.url || "/index.html"
      }
    };
    event.waitUntil(self.registration.showNotification(data.title, options));
  }
});

// Periodic Background Sync (when supported by Chrome/Edge PWA)
self.addEventListener("periodicsync", (event) => {
  if (event.tag === "storewise-stock-check") {
    event.waitUntil(
      fetch("/api/notifications/check-now", { method: "POST" }).catch(() => null)
    );
  }
});

// Clicking a notification focuses StoreWise or opens the target filtered page
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/index.html";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const fullTarget = new URL(targetUrl, self.location.origin).href;
      for (const client of clientList) {
        if ("focus" in client) {
          if ("navigate" in client && client.url !== fullTarget) {
            return client.navigate(fullTarget).then((c) => (c ? c.focus() : client.focus()));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTarget);
      }
      return null;
    })
  );
});

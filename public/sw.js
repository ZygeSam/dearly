/* Cache only deliberately generic assets. Never cache page/RSC/API responses or user content. */
const CACHE = "dearly-static-v2";
const OFFLINE = "/offline.html";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([OFFLINE, "/icons/icon-192.png", "/icons/icon-512.png"]),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("dearly-static-") && key !== CACHE)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === OFFLINE
  ) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok && (res.type === "basic" || res.type === "default")) {
          const cache = await caches.open(CACHE);
          await cache.put(req, res.clone());
        }
        return res;
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  // Only the queue's delivery UUID is allowed into the notification tag.
  let id, test;
  try {
    const payload = event.data?.json();
    id = payload?.id;
    test = payload?.kind === "test";
  } catch {
    return;
  }
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return;
  event.waitUntil(
    self.registration.showNotification("Dearly", {
      body: test
        ? "This is your requested notification test. No action needed."
        : "A new private response is waiting in My letters.",
      icon: "/icons/icon-192.png",
      tag: "dearly-response-" + id,
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/dashboard#responses"));
});

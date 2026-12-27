// ============================================================
//  StoreWise – Service Worker (Desktop & Background Notifications)
// ============================================================

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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

/* SuaraUbat service worker: background web push + notification taps. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "SuaraUbat", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || "suaraubat-reminder",
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url: data.url || "/today", slot: data.slot },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data || {};
  const slot = target.slot;
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url && new URL(client.url).origin === self.location.origin) {
          await client.focus();
          if (slot) client.postMessage({ type: "SUARAUBAT_OPEN_REMINDER", slot });
          return;
        }
      }
      await self.clients.openWindow(target.url || "/today");
    })(),
  );
});

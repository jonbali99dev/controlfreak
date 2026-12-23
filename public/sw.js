// Notification-only service worker: private pages and API responses are never cached.
self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (!message || typeof message.body !== "string") return;
  const title =
    typeof message.title === "string" && message.title.trim()
      ? message.title.trim().slice(0, 80)
      : "controlfreak";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: message.body.slice(0, 180),
      icon: "/icons/app-192.png",
      badge: "/icons/app-192.png",
      tag: typeof message.tag === "string" ? message.tag : "controlfreak",
      data: { url: "/" },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const existing = windows.find(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      if (existing) {
        await existing.navigate("/");
        await existing.focus();
      } else await self.clients.openWindow("/");
    })(),
  );
});

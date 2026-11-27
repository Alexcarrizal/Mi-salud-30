// Custom Web Push notification handler imported by Workbox Service Worker
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Mi Salud 360',
    body: 'Tienes un recordatorio de bienestar pendiente.',
    tag: 'mi-salud-360-reminder',
    url: '/',
    type: 'hydration',
    hideSensitive: true,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text();
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'mi-salud-360',
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: payload.url || '/',
      type: payload.type || 'hydration',
      amountMl: payload.amountMl || 250,
    },
    actions:
      payload.type === 'hydration'
        ? [
            { action: 'drank', title: 'Ya tomé agua' },
            { action: 'snooze10', title: 'Recordar en 10 min' },
          ]
        : [{ action: 'open', title: 'Abrir Mi Salud 360' }],
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action;

  let targetUrl = data.url || '/';
  if (action === 'drank') {
    targetUrl = `/?tab=hidratacion&quickAdd=${encodeURIComponent(String(data.amountMl || 250))}`;
  } else if (action === 'snooze10') {
    targetUrl = '/?tab=hidratacion&snooze=10';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'NOTIFICATION_ACTION',
            action: action || 'open',
            amountMl: data.amountMl || 250,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

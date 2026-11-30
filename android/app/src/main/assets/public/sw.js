self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || payload.type !== 'SHOW_NOTIFICATION') return;

  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'Altılı';
  const body = typeof payload.body === 'string' ? payload.body : 'Yeni mesajınız var';
  const tag = typeof payload.tag === 'string' && payload.tag ? payload.tag : 'altili-msg';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      data: {
        roomCode: payload.roomCode || '',
        channelId: payload.channelId || '',
      },
    }),
  );
});

self.addEventListener('push', (event) => {
  let title = 'Altılı';
  let body = 'Yeni mesajınız var';
  let roomCode = '';
  let channelId = '';

  try {
    if (event.data) {
      const json = event.data.json();
      if (json.title) title = String(json.title);
      if (json.body) body = String(json.body);
      if (json.roomCode) roomCode = String(json.roomCode);
      if (json.channelId) channelId = String(json.channelId);
    }
  } catch {
    const txt = event.data ? event.data.text() : '';
    if (txt) body = txt;
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: channelId ? `altili-${channelId}` : 'altili-push',
      renotify: true,
      data: { roomCode, channelId },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const roomCode = typeof data.roomCode === 'string' ? data.roomCode : '';
  const channelId = typeof data.channelId === 'string' ? data.channelId : '';

  const targetParams = new URLSearchParams();
  if (roomCode) targetParams.set('room', roomCode);
  if (channelId) targetParams.set('channel', channelId);
  const query = targetParams.toString();
  const targetUrl = query ? `/?${query}` : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'ALTILI_OPEN_CHANNEL',
            roomCode,
            channelId,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const action = event.action || '';
  const replyText = typeof event.reply === 'string' ? event.reply.trim() : '';

  notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const targetClient = clients.find((c) => 'focus' in c) || clients[0];

      if (action.startsWith('react:') && targetClient && data.messageId) {
        const emoji = action.slice('react:'.length);
        targetClient.postMessage({
          type: 'NOTIFICATION_REACT',
          roomId: data.roomId,
          messageId: data.messageId,
          emoji,
        });
        return;
      }

      if (replyText && targetClient) {
        targetClient.postMessage({
          type: 'NOTIFICATION_REPLY',
          roomId: data.roomId,
          messageId: data.messageId,
          text: replyText,
        });
        return;
      }

      if (targetClient) {
        targetClient.postMessage({
          type: 'NOTIFICATION_FOCUS_ROOM',
          roomId: data.roomId,
          messageId: data.messageId,
        });
        return targetClient.focus();
      }

      return self.clients.openWindow('/');
    })
  );
});

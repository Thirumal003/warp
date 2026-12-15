export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator)
  ) {
    return null;
  }

  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js');
    return swRegistration;
  } catch {
    return null;
  }
}

export async function requestDesktopNotificationPermission(): Promise<NotificationPermission> {
  if (!isNotificationSupported()) return 'denied';
  if (Notification.permission === 'granted') {
    await registerNotificationServiceWorker();
    return 'granted';
  }
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    await registerNotificationServiceWorker();
  }
  return result;
}

export async function showDesktopNotification(params: {
  title: string;
  body: string;
  roomId: string;
  messageId: string;
  onFallbackClick?: () => void;
}): Promise<void> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;

  try {
    const reg =
      swRegistration ||
      (window.isSecureContext && 'serviceWorker' in navigator
        ? await navigator.serviceWorker.ready.catch(() => null)
        : null);

    if (reg && typeof reg.showNotification === 'function') {
      const options: NotificationOptions & {
        renotify?: boolean;
        actions?: Array<{ action: string; title: string; type?: string; placeholder?: string }>;
      } = {
        body: params.body,
        tag: `pulsechat-${params.roomId}`,
        renotify: true,
        data: { roomId: params.roomId, messageId: params.messageId },
        actions: [
          {
            action: 'reply',
            type: 'text',
            title: 'Reply',
            placeholder: 'Type a reply...',
          },
          {
            action: 'react:👍',
            title: '👍',
          },
          {
            action: 'react:❤️',
            title: '❤️',
          },
        ],
      };

      try {
        await reg.showNotification(params.title, options);
        return;
      } catch {
        // Fallback without actions if platform rejects action options
        await reg.showNotification(params.title, {
          body: params.body,
          tag: `pulsechat-${params.roomId}`,
          data: { roomId: params.roomId, messageId: params.messageId },
        });
        return;
      }
    }
  } catch {
    // Fall through to standard Notification
  }

  try {
    const n = new Notification(params.title, {
      body: params.body,
      tag: `pulsechat-${params.roomId}`,
    });
    n.onclick = () => {
      window.focus();
      params.onFallbackClick?.();
      n.close();
    };
  } catch {
    // Ignore notification errors
  }
}

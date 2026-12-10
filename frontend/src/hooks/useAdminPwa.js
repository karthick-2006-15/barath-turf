import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API } from '@/lib/api';

function ensureAdminHeadTags() {
  if (typeof document === 'undefined') return;
  const head = document.head;
  const tags = [
    { selector: 'link[rel="manifest"]', tag: 'link', attrs: { rel: 'manifest', href: '/admin-manifest.webmanifest' } },
    { selector: 'link[rel="apple-touch-icon"]', tag: 'link', attrs: { rel: 'apple-touch-icon', sizes: '180x180', href: '/admin-icons/apple-touch-icon-180.png' } },
    { selector: 'meta[name="apple-mobile-web-app-capable"]', tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
    { selector: 'meta[name="apple-mobile-web-app-status-bar-style"]', tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' } },
    { selector: 'meta[name="apple-mobile-web-app-title"]', tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Apex Admin' } },
  ];

  tags.forEach(({ selector, tag, attrs }) => {
    let el = head.querySelector(selector);
    if (!el) {
      el = document.createElement(tag);
      head.appendChild(el);
    }
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  });
  document.title = 'Apex Admin | Apex Sports Arena';
}

export function useAdminPwa() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true
    );
  });
  const [swReg, setSwReg] = useState(null);
  const [updateWaiting, setUpdateWaiting] = useState(null);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isAndroid = /android/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/chrome|crios|fxios|edgios|android/i.test(ua);

  useEffect(() => {
    ensureAdminHeadTags();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    let registrationRef = null;
    if ('serviceWorker' in navigator && typeof window !== 'undefined') {
      navigator.serviceWorker
        .register('/admin/sw.js', { scope: '/admin/' })
        .then((reg) => {
          registrationRef = reg;
          setSwReg(reg);
          if (reg.waiting) {
            setUpdateWaiting(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateWaiting(installing);
              }
            });
          });
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      void registrationRef;
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!deferredPrompt) return { outcome: 'unavailable' };
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsInstalled(true);
    }
    return choice;
  }, [deferredPrompt]);

  const applySwUpdate = useCallback(() => {
    if (updateWaiting) {
      updateWaiting.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    }
  }, [updateWaiting]);

  const requestPushPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      return { status: 'unsupported' };
    }
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);

    if (perm === 'granted' && swReg && swReg.pushManager) {
      try {
        const existingSub = await swReg.pushManager.getSubscription();
        if (existingSub) {
          const raw = existingSub.toJSON();
          await axios.post(
            `${API}/admin/push/subscribe`,
            {
              endpoint: raw.endpoint,
              keys: raw.keys || {},
              platform: isIOS ? 'ios-pwa' : isAndroid ? 'android-pwa' : 'desktop',
            },
            { withCredentials: true }
          );
        }
      } catch {
        // Subscription persistence is best-effort when VAPID is not active
      }
    }
    return { status: perm };
  }, [swReg, isIOS, isAndroid]);

  const showDeviceNotification = useCallback(
    async ({ title, body, url = '/admin/bookings', tag = 'apex-admin-alert' }) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      try {
        if (swReg && swReg.showNotification) {
          await swReg.showNotification(title, {
            body,
            icon: '/admin-icons/admin-icon-192.png',
            badge: '/admin-icons/admin-icon-192.png',
            tag,
            data: { url },
          });
          return;
        }
        new Notification(title, { body, icon: '/admin-icons/admin-icon-192.png', tag });
      } catch {
        // Ignore platform restriction errors
      }
    },
    [swReg]
  );

  return useMemo(
    () => ({
      isOnline,
      isInstalled,
      canInstallPrompt: Boolean(deferredPrompt),
      triggerInstall,
      updateWaiting: Boolean(updateWaiting),
      applySwUpdate,
      isIOS,
      isAndroid,
      isSafari,
      notificationPermission,
      requestPushPermission,
      showDeviceNotification,
    }),
    [
      isOnline,
      isInstalled,
      deferredPrompt,
      triggerInstall,
      updateWaiting,
      applySwUpdate,
      isIOS,
      isAndroid,
      isSafari,
      notificationPermission,
      requestPushPermission,
      showDeviceNotification,
    ]
  );
}

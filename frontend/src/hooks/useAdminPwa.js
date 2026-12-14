import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { API } from '@/lib/api';

const SW_URL = '/admin-sw.js';
const SW_SCOPE = '/admin/';
const VERSION_ENDPOINT = '/admin-version.json';
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

// Shared active-operation registry so in-flight bookings/payments never get interrupted.
const activeOperations = new Set();
const operationListeners = new Set();

function notifyOperationListeners() {
  const busy = activeOperations.size > 0;
  operationListeners.forEach((cb) => cb(busy));
}

export function useAdminOperationLock(isActive) {
  const opId = useId();
  useEffect(() => {
    if (isActive) {
      activeOperations.add(opId);
      notifyOperationListeners();
    } else {
      activeOperations.delete(opId);
      notifyOperationListeners();
    }
    return () => {
      if (activeOperations.has(opId)) {
        activeOperations.delete(opId);
        notifyOperationListeners();
      }
    };
  }, [opId, isActive]);
}

function getCurrentBuildId() {
  if (typeof document === 'undefined') return '';
  const meta = document.querySelector('meta[name="apex-admin-build"]');
  const content = (meta?.getAttribute('content') || '').trim();
  if (!content || content.includes('__APEX_ADMIN_BUILD_ID__')) return '';
  return content;
}

async function purgeObsoleteStaticCaches(keepCacheVersion) {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('apex-admin-') && (!keepCacheVersion || k !== keepCacheVersion))
        .map((k) => window.caches.delete(k))
    );
  } catch {
    // Best-effort cache cleanup
  }
}

function ensureAdminHeadTags() {
  if (typeof document === 'undefined') return;
  const head = document.head;
  const tags = [
    {
      selector: 'link[rel="manifest"]',
      tag: 'link',
      attrs: { rel: 'manifest', href: '/admin-manifest.webmanifest' },
    },
    {
      selector: 'link[rel="apple-touch-icon"]',
      tag: 'link',
      attrs: { rel: 'apple-touch-icon', sizes: '180x180', href: '/admin-icons/apple-touch-icon-180.png' },
    },
    {
      selector: 'meta[name="apple-mobile-web-app-capable"]',
      tag: 'meta',
      attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' },
    },
    {
      selector: 'meta[name="apple-mobile-web-app-status-bar-style"]',
      tag: 'meta',
      attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
    },
    {
      selector: 'meta[name="apple-mobile-web-app-title"]',
      tag: 'meta',
      attrs: { name: 'apple-mobile-web-app-title', content: 'Apex Admin' },
    },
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
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [versionUpdateDetected, setVersionUpdateDetected] = useState(false);
  const [latestCacheVersion, setLatestCacheVersion] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [hasActiveOperation, setHasActiveOperation] = useState(() => activeOperations.size > 0);
  const [updateDeferredNotice, setUpdateDeferredNotice] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const isApplyingUpdateRef = useRef(false);
  const reloadedRef = useRef(false);
  const regRef = useRef(null);
  const checkInFlightRef = useRef(false);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isAndroid = /android/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/chrome|crios|fxios|edgios|android/i.test(ua);

  useEffect(() => {
    operationListeners.add(setHasActiveOperation);
    return () => {
      operationListeners.delete(setHasActiveOperation);
    };
  }, []);

  useEffect(() => {
    if (!hasActiveOperation) {
      setUpdateDeferredNotice(false);
    }
  }, [hasActiveOperation]);

  const checkForUpdates = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.onLine || checkInFlightRef.current) return;
    checkInFlightRef.current = true;
    try {
      const reg = regRef.current;
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
      }

      const currentBuildId = getCurrentBuildId();
      if (currentBuildId) {
        const res = await fetch(`${VERSION_ENDPOINT}?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
        }).catch(() => null);
        if (res && res.ok) {
          const data = await res.json().catch(() => null);
          if (data?.buildId && data.buildId !== currentBuildId) {
            setVersionUpdateDetected(true);
            if (data.cacheVersion) {
              setLatestCacheVersion(data.cacheVersion);
            }
            if (reg) {
              await reg.update().catch(() => {});
              if (reg.waiting) {
                setWaitingWorker(reg.waiting);
              }
            }
          }
        }
      }
    } finally {
      checkInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    ensureAdminHeadTags();

    const handleOnline = () => {
      setIsOnline(true);
      checkForUpdates();
    };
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

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };
    const handleFocus = () => {
      checkForUpdates();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    }, UPDATE_CHECK_INTERVAL_MS);

    let cleanupControllerListener = null;

    if ('serviceWorker' in navigator && typeof window !== 'undefined') {
      const watchInstalling = (installing) => {
        if (!installing) return;
        const onStateChange = () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(installing);
          }
        };
        installing.addEventListener('statechange', onStateChange);
      };

      const onControllerChange = () => {
        if (!isApplyingUpdateRef.current || reloadedRef.current) return;
        reloadedRef.current = true;
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      cleanupControllerListener = () =>
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);

      navigator.serviceWorker
        .register(SW_URL, { scope: SW_SCOPE, updateViaCache: 'none' })
        .then((reg) => {
          regRef.current = reg;
          setSwReg(reg);

          // Remove any stray/conflicting service worker registrations outside /admin/ scope
          if (navigator.serviceWorker.getRegistrations) {
            navigator.serviceWorker
              .getRegistrations()
              .then((regs) =>
                Promise.all(
                  regs
                    .filter((item) => item !== reg && item.scope !== reg.scope)
                    .map((item) => item.unregister())
                )
              )
              .catch(() => {});
          }

          if (reg.waiting) {
            setWaitingWorker(reg.waiting);
          }
          if (reg.installing) {
            watchInstalling(reg.installing);
          }

          reg.addEventListener('updatefound', () => {
            watchInstalling(reg.installing);
          });

          // Immediately probe server for newer SW / build version on open
          checkForUpdates();
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(intervalId);
      if (cleanupControllerListener) cleanupControllerListener();
    };
  }, [checkForUpdates]);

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

  const applySwUpdate = useCallback(async () => {
    if (activeOperations.size > 0) {
      setUpdateDeferredNotice(true);
      return false;
    }
    if (isUpdating) return false;

    setIsUpdating(true);
    setUpdateDeferredNotice(false);
    isApplyingUpdateRef.current = true;

    const reg = regRef.current;
    const worker = waitingWorker || reg?.waiting || null;

    if (worker && 'serviceWorker' in navigator) {
      // Wait for controllerchange (triggered cleanly when worker activates) with safe fallback.
      const fallbackTimer = window.setTimeout(async () => {
        if (!reloadedRef.current) {
          reloadedRef.current = true;
          await purgeObsoleteStaticCaches(latestCacheVersion);
          window.location.reload();
        }
      }, 2500);

      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        window.clearTimeout(fallbackTimer);
        await purgeObsoleteStaticCaches(latestCacheVersion);
        if (!reloadedRef.current) {
          reloadedRef.current = true;
          window.location.reload();
        }
      }
      return true;
    }

    // Fallback when update was detected via /admin/version.json before waiting worker settled
    if (reg) {
      await reg.update().catch(() => {});
      if (reg.waiting) {
        try {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(async () => {
            if (!reloadedRef.current) {
              reloadedRef.current = true;
              await purgeObsoleteStaticCaches(latestCacheVersion);
              window.location.reload();
            }
          }, 2500);
          return true;
        } catch {
          // fall through to clean cache purge & reload
        }
      }
    }

    await purgeObsoleteStaticCaches(latestCacheVersion);
    if (!reloadedRef.current) {
      reloadedRef.current = true;
      window.location.reload();
    }
    return true;
  }, [waitingWorker, isUpdating, latestCacheVersion]);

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

  const updateAvailable = Boolean(waitingWorker) || versionUpdateDetected;

  return useMemo(
    () => ({
      isOnline,
      isInstalled,
      canInstallPrompt: Boolean(deferredPrompt),
      triggerInstall,
      updateWaiting: updateAvailable,
      updateAvailable,
      isUpdating,
      hasActiveOperation,
      updateDeferredNotice,
      applySwUpdate,
      checkForUpdates,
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
      updateAvailable,
      isUpdating,
      hasActiveOperation,
      updateDeferredNotice,
      applySwUpdate,
      checkForUpdates,
      isIOS,
      isAndroid,
      isSafari,
      notificationPermission,
      requestPushPermission,
      showDeviceNotification,
    ]
  );
}

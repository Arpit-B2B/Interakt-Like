'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/apiClient';
import { APP_CONFIG } from '@/lib/config';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface PwaDeviceInfo {
  isAndroid: boolean;
  isIOS: boolean;
  isSamsungInternet: boolean;
  isEdge: boolean;
  isChrome: boolean;
  isSafari: boolean;
  isMobile: boolean;
  browserLabel: string;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'ios_instructions' | 'unsupported';

interface PwaContextType {
  isMounted: boolean;
  isInstalled: boolean;
  isOnline: boolean;
  justReconnected: boolean;
  device: PwaDeviceInfo;
  appName: string;
  appLogo: string;
  canNativePrompt: boolean;
  shouldShowInstallBanner: boolean;
  showInstallModal: boolean;
  setShowInstallModal: (open: boolean) => void;
  triggerInstall: () => Promise<InstallOutcome>;
  dismissInstallBanner: () => void;
  updateAvailable: boolean;
  isUpdating: boolean;
  applyUpdate: () => void;
  dismissUpdateBanner: () => void;
  isPushSupported: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  isPushSubscribed: boolean;
  subscribedDevices: number;
  isPushBusy: boolean;
  pushStatusMessage: string | null;
  requiresIosStandaloneForPush: boolean;
  enablePushNotifications: () => Promise<boolean>;
  disablePushNotifications: () => Promise<boolean>;
  sendTestPushNotification: () => Promise<{ ok: boolean; message: string }>;
  clearUserPwaState: () => Promise<void>;
}

const DISMISS_STORAGE_KEY = 'pwa_install_dismissed_until';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

const DEFAULT_DEVICE: PwaDeviceInfo = {
  isAndroid: false,
  isIOS: false,
  isSamsungInternet: false,
  isEdge: false,
  isChrome: false,
  isSafari: false,
  isMobile: false,
  browserLabel: 'Browser',
};

const PwaContext = createContext<PwaContextType>({
  isMounted: false,
  isInstalled: false,
  isOnline: true,
  justReconnected: false,
  device: DEFAULT_DEVICE,
  appName: APP_CONFIG.name || 'B Chat',
  appLogo: '/icons/icon-192x192.png',
  canNativePrompt: false,
  shouldShowInstallBanner: false,
  showInstallModal: false,
  setShowInstallModal: () => {},
  triggerInstall: async () => 'unsupported',
  dismissInstallBanner: () => {},
  updateAvailable: false,
  isUpdating: false,
  applyUpdate: () => {},
  dismissUpdateBanner: () => {},
  isPushSupported: false,
  pushPermission: 'unsupported',
  isPushSubscribed: false,
  subscribedDevices: 0,
  isPushBusy: false,
  pushStatusMessage: null,
  requiresIosStandaloneForPush: false,
  enablePushNotifications: async () => false,
  disablePushNotifications: async () => false,
  sendTestPushNotification: async () => ({ ok: false, message: 'Not initialized' }),
  clearUserPwaState: async () => {},
});

function detectDeviceInfo(): PwaDeviceInfo {
  if (typeof navigator === 'undefined') return DEFAULT_DEVICE;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isSamsungInternet = /SamsungBrowser/i.test(ua);
  const isEdge = /Edg(A|iOS)?\//i.test(ua);
  const isChrome = /Chrome|CriOS/i.test(ua) && !isEdge && !isSamsungInternet && !/OPR\//i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|Edg|OPR|SamsungBrowser/i.test(ua);

  let browserLabel = 'Web Browser';
  if (isSamsungInternet) browserLabel = 'Samsung Internet';
  else if (isIOS && isSafari) browserLabel = 'iPhone / iPad Safari';
  else if (isEdge) browserLabel = 'Microsoft Edge';
  else if (isChrome) browserLabel = 'Google Chrome';
  else if (isSafari) browserLabel = 'Safari';
  else if (/Firefox|FxiOS/i.test(ua)) browserLabel = 'Firefox';

  return {
    isAndroid,
    isIOS,
    isSamsungInternet,
    isEdge,
    isChrome,
    isSafari,
    isMobile: isAndroid || isIOS,
    browserLabel,
  };
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    nav.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { user, tenant, token } = useAuth();

  const [isMounted, setIsMounted] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [justReconnected, setJustReconnected] = useState(false);
  const [device, setDevice] = useState<PwaDeviceInfo>(DEFAULT_DEVICE);

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [showInstallModal, setShowInstallModal] = useState(false);

  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const [isPushSupported, setIsPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [subscribedDevices, setSubscribedDevices] = useState(0);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const [pushStatusMessage, setPushStatusMessage] = useState<string | null>(null);

  const userRequestedUpdateRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appName = tenant?.name || APP_CONFIG.name || 'B Chat';
  const tenantSettings = (tenant?.settings || {}) as Record<string, unknown>;
  const appLogo =
    typeof tenantSettings.logo_url === 'string' && tenantSettings.logo_url.trim()
      ? tenantSettings.logo_url
      : '/icons/icon-192x192.png';

  const requiresIosStandaloneForPush = useMemo(() => {
    return isMounted && device.isIOS && !isInstalled;
  }, [isMounted, device.isIOS, isInstalled]);

  // Initial client detection, install prompt listeners, connectivity & SW registration
  useEffect(() => {
    setIsMounted(true);
    setDevice(detectDeviceInfo());
    setIsInstalled(checkIsStandalone());
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    try {
      const dismissedUntil = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || '0');
      setBannerDismissed(dismissedUntil > Date.now());
    } catch {
      setBannerDismissed(false);
    }

    const win = window as Window & { __pwaDeferredPrompt?: BeforeInstallPromptEvent | null };
    if (win.__pwaDeferredPrompt) {
      setDeferredPrompt(win.__pwaDeferredPrompt);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      win.__pwaDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      win.__pwaDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowInstallModal(false);
    };

    const displayMedia = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkIsStandalone());

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.dispatchEvent(new CustomEvent('app:network-reconnected'));
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => setJustReconnected(false), 5000);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    displayMedia.addEventListener('change', handleDisplayChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const pushCapable =
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window;
    setIsPushSupported(pushCapable);
    if ('Notification' in window) {
      setPushPermission(Notification.permission);
    }

    let updateInterval: ReturnType<typeof setInterval> | null = null;
    let handleVisibilityChange: (() => void) | null = null;
    let handleControllerChange: (() => void) | null = null;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          setSwRegistration(reg);

          if (reg.waiting && navigator.serviceWorker.controller) {
            setWaitingWorker(reg.waiting);
            setUpdateAvailable(true);
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(installing);
                setUpdateAvailable(true);
                setUpdateDismissed(false);
              }
            });
          });

          handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          };
          document.addEventListener('visibilitychange', handleVisibilityChange);
          updateInterval = setInterval(() => {
            reg.update().catch(() => {});
          }, 30 * 60 * 1000);
        })
        .catch(() => {
          // Graceful degradation when SW registration fails (e.g., restricted private mode)
        });

      handleControllerChange = () => {
        if (userRequestedUpdateRef.current) {
          userRequestedUpdateRef.current = false;
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      displayMedia.removeEventListener('change', handleDisplayChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (updateInterval) clearInterval(updateInterval);
      if (handleVisibilityChange) document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (handleControllerChange && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    };
  }, []);

  // Sync current user's Web Push subscription state once authenticated
  const refreshPushState = useCallback(async () => {
    if (!token || !user) {
      setIsPushSubscribed(false);
      setSubscribedDevices(0);
      return;
    }

    if ('Notification' in window) {
      setPushPermission(Notification.permission);
    }

    try {
      const serverState = await api.get<{
        supported: boolean;
        publicKey: string | null;
        subscribedDevices: number;
      }>('/push/vapid-key');

      setSubscribedDevices(serverState.subscribedDevices || 0);

      if (swRegistration?.pushManager) {
        const currentSub = await swRegistration.pushManager.getSubscription();
        setIsPushSubscribed(Boolean(currentSub));
      } else if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const currentSub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
        setIsPushSubscribed(Boolean(currentSub));
      }
    } catch {
      // Ignore transient network errors during background sync
    }
  }, [token, user, swRegistration]);

  useEffect(() => {
    if (isMounted) {
      refreshPushState();
    }
  }, [isMounted, refreshPushState]);

  const dismissInstallBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const triggerInstall = useCallback(async (): Promise<InstallOutcome> => {
    if (isInstalled) return 'accepted';

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
          (window as Window & { __pwaDeferredPrompt?: BeforeInstallPromptEvent | null }).__pwaDeferredPrompt = null;
          setIsInstalled(true);
          setShowInstallModal(false);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        setShowInstallModal(true);
        return 'unsupported';
      }
    }

    setShowInstallModal(true);
    return device.isIOS ? 'ios_instructions' : 'unsupported';
  }, [isInstalled, deferredPrompt, device.isIOS]);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    setIsUpdating(true);
    userRequestedUpdateRef.current = true;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  }, [waitingWorker]);

  const dismissUpdateBanner = useCallback(() => {
    setUpdateDismissed(true);
  }, []);

  const enablePushNotifications = useCallback(async (): Promise<boolean> => {
    setPushStatusMessage(null);

    if (requiresIosStandaloneForPush) {
      setPushStatusMessage('On iPhone/iPad, tap "Install App" and add to Home Screen first to enable Push Notifications.');
      setShowInstallModal(true);
      return false;
    }

    if (!isPushSupported || !('serviceWorker' in navigator)) {
      setPushStatusMessage('Push notifications are not supported by this browser.');
      return false;
    }

    setIsPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);

      if (permission !== 'granted') {
        setPushStatusMessage('Notification permission was declined. Enable notifications in your browser site settings.');
        return false;
      }

      const keyInfo = await api.get<{ supported: boolean; publicKey: string | null }>('/push/vapid-key');
      if (!keyInfo.supported || !keyInfo.publicKey) {
        setPushStatusMessage('Web Push is not configured on the server (missing VAPID keys).');
        return false;
      }

      const reg = swRegistration || (await navigator.serviceWorker.ready);
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
        });
      }

      const json = subscription.toJSON();
      await api.post('/push/subscribe', {
        endpoint: json.endpoint,
        keys: json.keys,
      });

      setIsPushSubscribed(true);
      await refreshPushState();
      setPushStatusMessage('Push notifications enabled for this device.');
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to enable push notifications.';
      setPushStatusMessage(message);
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [isPushSupported, requiresIosStandaloneForPush, swRegistration, refreshPushState]);

  const disablePushNotifications = useCallback(async (): Promise<boolean> => {
    setPushStatusMessage(null);
    setIsPushBusy(true);
    try {
      const reg =
        swRegistration ||
        ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : null);
      const subscription = reg?.pushManager ? await reg.pushManager.getSubscription() : null;

      await api.delete('/push/subscribe', {
        endpoint: subscription?.endpoint || null,
      });

      if (subscription) {
        await subscription.unsubscribe().catch(() => {});
      }

      setIsPushSubscribed(false);
      await refreshPushState();
      setPushStatusMessage('Push notifications disabled on this device.');
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to unsubscribe device.';
      setPushStatusMessage(message);
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [swRegistration, refreshPushState]);

  const sendTestPushNotification = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    setPushStatusMessage(null);
    setIsPushBusy(true);
    try {
      const res = await api.post<{ message: string; sent: number }>('/push/test', {});
      const msg = res.message || `Sent test push to ${res.sent} device(s).`;
      setPushStatusMessage(msg);
      return { ok: true, message: msg };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to send test notification.';
      setPushStatusMessage(message);
      return { ok: false, message };
    } finally {
      setIsPushBusy(false);
    }
  }, []);

  const clearUserPwaState = useCallback(async () => {
    try {
      if ('serviceWorker' in navigator) {
        const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
        const activeSub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;

        if (activeSub) {
          await api.delete('/push/subscribe', { endpoint: activeSub.endpoint }).catch(() => {});
          await activeSub.unsubscribe().catch(() => {});
        }

        const worker = navigator.serviceWorker.controller || reg?.active;
        worker?.postMessage({ type: 'CLEAR_USER_DATA' });
      }
    } catch {
      // Continue logout cleanup regardless of SW state
    } finally {
      setIsPushSubscribed(false);
      setSubscribedDevices(0);
    }
  }, [swRegistration]);

  const shouldShowInstallBanner = useMemo(() => {
    if (!isMounted || isInstalled || bannerDismissed) return false;
    return Boolean(deferredPrompt) || device.isMobile;
  }, [isMounted, isInstalled, bannerDismissed, deferredPrompt, device.isMobile]);

  const effectiveUpdateAvailable = updateAvailable && !updateDismissed;

  return (
    <PwaContext.Provider
      value={{
        isMounted,
        isInstalled,
        isOnline,
        justReconnected,
        device,
        appName,
        appLogo,
        canNativePrompt: !isInstalled && Boolean(deferredPrompt),
        shouldShowInstallBanner,
        showInstallModal,
        setShowInstallModal,
        triggerInstall,
        dismissInstallBanner,
        updateAvailable: effectiveUpdateAvailable,
        isUpdating,
        applyUpdate,
        dismissUpdateBanner,
        isPushSupported,
        pushPermission,
        isPushSubscribed,
        subscribedDevices,
        isPushBusy,
        pushStatusMessage,
        requiresIosStandaloneForPush,
        enablePushNotifications,
        disablePushNotifications,
        sendTestPushNotification,
        clearUserPwaState,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}

export const usePwa = () => useContext(PwaContext);

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Bell, X } from 'lucide-react';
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

export interface ForegroundPushNotification {
  title: string;
  body: string;
  url: string;
  conversationId: number | null;
  eventType: string;
  tag: string;
  timestamp: number;
}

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
  pushSupportReason: string | null;
  pushPermission: NotificationPermission | 'unsupported';
  isPushSubscribed: boolean;
  subscribedDevices: number;
  isPushBusy: boolean;
  pushStatusMessage: string | null;
  pushStatusIsError: boolean;
  requiresIosStandaloneForPush: boolean;
  foregroundNotification: ForegroundPushNotification | null;
  dismissForegroundNotification: () => void;
  enablePushNotifications: () => Promise<boolean>;
  disablePushNotifications: () => Promise<boolean>;
  sendTestPushNotification: () => Promise<{ ok: boolean; message: string }>;
  clearUserPwaState: () => Promise<void>;
}

const DISMISS_STORAGE_KEY = 'pwa_install_dismissed_until';
const PUSH_OPTED_IN_USER_KEY = 'pwa_push_opted_in_user_id';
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
  pushSupportReason: null,
  pushPermission: 'unsupported',
  isPushSubscribed: false,
  subscribedDevices: 0,
  isPushBusy: false,
  pushStatusMessage: null,
  pushStatusIsError: false,
  requiresIosStandaloneForPush: false,
  foregroundNotification: null,
  dismissForegroundNotification: () => {},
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

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function subscriptionMatchesVapidKey(
  subscription: PushSubscription,
  serverPublicKey: string | null
): boolean {
  if (!serverPublicKey) return false;
  const existingKeyBuffer = subscription.options?.applicationServerKey;
  if (!existingKeyBuffer) return true;
  try {
    const existingBytes = new Uint8Array(existingKeyBuffer);
    const expectedBytes = urlBase64ToUint8Array(serverPublicKey);
    return uint8ArraysEqual(existingBytes, expectedBytes);
  } catch {
    return false;
  }
}

async function computeEndpointHash(endpoint: string): Promise<string | null> {
  try {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
    const digest = await window.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(endpoint)
    );
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

async function getActiveServiceWorkerRegistration(options?: {
  registerIfMissing?: boolean;
  timeoutMs?: number;
}): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg && options?.registerIfMissing) {
    reg = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
  }
  if (!reg) return null;
  if (reg.active) return reg;

  const timeoutMs = options?.timeoutMs ?? 8000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const readyReg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return readyReg?.active ? readyReg : reg.active ? reg : null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { user, tenant, token } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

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
  const [isSecureOrigin, setIsSecureOrigin] = useState(true);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [subscribedDevices, setSubscribedDevices] = useState(0);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const [pushStatusMessage, setPushStatusMessage] = useState<string | null>(null);
  const [pushStatusIsError, setPushStatusIsError] = useState(false);
  const [foregroundNotification, setForegroundNotification] =
    useState<ForegroundPushNotification | null>(null);

  const userRequestedUpdateRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appName = tenant?.name || APP_CONFIG.name || 'B Chat';
  const tenantSettings = (tenant?.settings || {}) as Record<string, unknown>;
  const appLogo =
    typeof tenantSettings.logo_url === 'string' && tenantSettings.logo_url.trim()
      ? tenantSettings.logo_url
      : '/icons/icon-192x192.png';

  const requiresIosStandaloneForPush = useMemo(() => {
    return isMounted && device.isIOS && !isInstalled;
  }, [isMounted, device.isIOS, isInstalled]);

  const pushSupportReason = useMemo(() => {
    if (!isMounted) return null;
    if (!isSecureOrigin) {
      return 'Web Push requires HTTPS (or localhost). Open this app over an HTTPS link.';
    }
    if (requiresIosStandaloneForPush) {
      return `Install ${appName} to your iPhone/iPad Home Screen via Share -> Add to Home Screen first.`;
    }
    if (!isPushSupported) {
      return `${device.browserLabel} does not support Web Push notifications.`;
    }
    if (pushPermission === 'denied') {
      return `Notifications are blocked in ${device.browserLabel} site settings.`;
    }
    return null;
  }, [
    isMounted,
    isSecureOrigin,
    requiresIosStandaloneForPush,
    appName,
    isPushSupported,
    device.browserLabel,
    pushPermission,
  ]);

  const dismissForegroundNotification = useCallback(() => {
    setForegroundNotification(null);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const openNotificationTarget = useCallback(
    (url: string, conversationId: number | null) => {
      const targetUrl = url && url.startsWith('/') ? url : '/inbox';
      if (conversationId && pathnameRef.current?.startsWith('/inbox')) {
        window.dispatchEvent(
          new CustomEvent('inbox-open-conversation', { detail: { conversationId } })
        );
        return;
      }
      router.push(targetUrl);
    },
    [router]
  );

  // Initial client detection, install prompt listeners, connectivity & SW registration
  useEffect(() => {
    setIsMounted(true);
    setDevice(detectDeviceInfo());
    setIsInstalled(checkIsStandalone());
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    setIsSecureOrigin(typeof window !== 'undefined' ? window.isSecureContext : true);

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
      window.isSecureContext &&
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
    let handleSwMessage: ((event: MessageEvent) => void) | null = null;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          setSwRegistration(reg);
          reg.update().catch(() => {});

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
              if ('Notification' in window) {
                setPushPermission(Notification.permission);
              }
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

      handleSwMessage = (event: MessageEvent) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'PUSH_NOTIFICATION_CLICK') {
          const targetUrl = typeof msg.url === 'string' ? msg.url : '/inbox';
          const convId = msg.conversationId ? Number(msg.conversationId) : null;
          openNotificationTarget(targetUrl, convId);
          return;
        }

        if (msg.type === 'PUSH_RECEIVED' && msg.notification) {
          const n = msg.notification as ForegroundPushNotification;
          setForegroundNotification({
            title: n.title || 'New WhatsApp Activity',
            body: n.body || 'Tap to view conversation',
            url: n.url || '/inbox',
            conversationId: n.conversationId ? Number(n.conversationId) : null,
            eventType: n.eventType || 'message',
            tag: n.tag || `fg-${Date.now()}`,
            timestamp: n.timestamp || Date.now(),
          });
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
          toastTimerRef.current = setTimeout(() => {
            setForegroundNotification(null);
          }, 6000);

          window.dispatchEvent(new CustomEvent('app:push-received', { detail: n }));
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      displayMedia.removeEventListener('change', handleDisplayChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (updateInterval) clearInterval(updateInterval);
      if (handleVisibilityChange) document.removeEventListener('visibilitychange', handleVisibilityChange);
      if ('serviceWorker' in navigator) {
        if (handleControllerChange) {
          navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
        }
        if (handleSwMessage) {
          navigator.serviceWorker.removeEventListener('message', handleSwMessage);
        }
      }
    };
  }, [openNotificationTarget]);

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
      const reg = await getActiveServiceWorkerRegistration({
        registerIfMissing: false,
        timeoutMs: 4000,
      });
      let currentSub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
      const endpointHash = currentSub?.endpoint
        ? await computeEndpointHash(currentSub.endpoint)
        : null;

      const queryPath = endpointHash
        ? `/push/vapid-key?endpoint_hash=${encodeURIComponent(endpointHash)}`
        : '/push/vapid-key';
      const serverState = await api.get<{
        supported: boolean;
        publicKey: string | null;
        subscribedDevices: number;
        currentDeviceRegistered?: boolean | null;
      }>(queryPath);

      setSubscribedDevices(serverState.subscribedDevices || 0);

      if (!currentSub || !serverState.supported || !serverState.publicKey) {
        setIsPushSubscribed(false);
        return;
      }

      if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        setIsPushSubscribed(false);
        return;
      }

      const keyMatches = subscriptionMatchesVapidKey(currentSub, serverState.publicKey);
      const isRegisteredOnServer =
        serverState.currentDeviceRegistered !== undefined &&
        serverState.currentDeviceRegistered !== null
          ? serverState.currentDeviceRegistered
          : serverState.subscribedDevices > 0;

      if (isRegisteredOnServer && keyMatches) {
        setIsPushSubscribed(true);
        return;
      }

      let optedInUserId: string | null = null;
      try {
        optedInUserId = localStorage.getItem(PUSH_OPTED_IN_USER_KEY);
      } catch {
        optedInUserId = null;
      }

      // Auto-heal when this exact logged-in user already opted in on this device
      if (optedInUserId === String(user.id) && reg?.pushManager) {
        try {
          if (!keyMatches) {
            await currentSub.unsubscribe().catch(() => {});
            currentSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(serverState.publicKey),
            });
          }
          const json = currentSub.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await api.post('/push/subscribe', {
              endpoint: json.endpoint,
              keys: json.keys,
            });
            const rechecked = await api.get<{ subscribedDevices: number }>('/push/vapid-key');
            setSubscribedDevices(rechecked.subscribedDevices || 1);
            setIsPushSubscribed(true);
            return;
          }
        } catch {
          // Fall through to mark as unsubscribed if browser/server sync failed
        }
      }

      setIsPushSubscribed(false);
    } catch {
      // Ignore transient network errors during background sync
    }
  }, [token, user]);

  useEffect(() => {
    if (isMounted) {
      refreshPushState();
    }
  }, [isMounted, refreshPushState, swRegistration]);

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
    setPushStatusIsError(false);

    if (requiresIosStandaloneForPush) {
      setPushStatusIsError(true);
      setPushStatusMessage(
        'On iPhone/iPad, tap "Install App" and add to Home Screen first to enable Push Notifications.'
      );
      setShowInstallModal(true);
      return false;
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setPushStatusIsError(true);
      setPushStatusMessage('Web Push requires an HTTPS connection (or localhost).');
      return false;
    }

    if (!isPushSupported || !('serviceWorker' in navigator)) {
      setPushStatusIsError(true);
      setPushStatusMessage('Push notifications are not supported by this browser.');
      return false;
    }

    setIsPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);

      if (permission === 'denied') {
        setPushStatusIsError(true);
        setPushStatusMessage(
          'Notification permission is blocked in your browser site settings. Allow notifications and try again.'
        );
        return false;
      }

      if (permission !== 'granted') {
        setPushStatusIsError(true);
        setPushStatusMessage('Notification prompt was dismissed. Click Enable and select Allow.');
        return false;
      }

      const keyInfo = await api.get<{
        supported: boolean;
        publicKey: string | null;
        error?: string | null;
      }>('/push/vapid-key');
      if (!keyInfo.supported || !keyInfo.publicKey) {
        setPushStatusIsError(true);
        setPushStatusMessage(
          keyInfo.error || 'Web Push is not configured on the server (missing VAPID keys).'
        );
        return false;
      }

      const reg = await getActiveServiceWorkerRegistration({
        registerIfMissing: true,
        timeoutMs: 8000,
      });
      if (!reg?.active) {
        setPushStatusIsError(true);
        setPushStatusMessage(
          'Background notification worker is still starting. Refresh the page and try again.'
        );
        return false;
      }

      let subscription = await reg.pushManager.getSubscription();
      if (subscription) {
        const subJson = subscription.toJSON();
        const hasValidKeys = Boolean(subJson?.endpoint && subJson?.keys?.p256dh && subJson?.keys?.auth);
        const matchesKey = subscriptionMatchesVapidKey(subscription, keyInfo.publicKey);
        if (!hasValidKeys || !matchesKey) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }

      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
        setPushStatusIsError(true);
        setPushStatusMessage(
          'Browser returned an incomplete push subscription. Please disable and re-enable notifications.'
        );
        return false;
      }

      await api.post('/push/subscribe', {
        endpoint: json.endpoint,
        keys: json.keys,
      });

      if (user?.id) {
        try {
          localStorage.setItem(PUSH_OPTED_IN_USER_KEY, String(user.id));
        } catch {
          // Ignore storage quota errors
        }
      }

      setIsPushSubscribed(true);
      await refreshPushState();
      setPushStatusIsError(false);
      setPushStatusMessage('Push notifications enabled for this device.');
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to enable push notifications.';
      setPushStatusIsError(true);
      setPushStatusMessage(message);
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [isPushSupported, requiresIosStandaloneForPush, refreshPushState, user?.id]);

  const disablePushNotifications = useCallback(async (): Promise<boolean> => {
    setPushStatusMessage(null);
    setPushStatusIsError(false);
    setIsPushBusy(true);
    try {
      try {
        localStorage.removeItem(PUSH_OPTED_IN_USER_KEY);
      } catch {
        // Ignore storage errors
      }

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
      setPushStatusIsError(false);
      setPushStatusMessage('Push notifications disabled on this device.');
      return true;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to unsubscribe device.';
      setPushStatusIsError(true);
      setPushStatusMessage(message);
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [swRegistration, refreshPushState]);

  const sendTestPushNotification = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    setPushStatusMessage(null);
    setPushStatusIsError(false);
    setIsPushBusy(true);
    try {
      const res = await api.post<{ message: string; sent: number }>('/push/test', {});
      const msg = res.message || `Sent test push to ${res.sent} device(s).`;
      setPushStatusIsError(false);
      setPushStatusMessage(msg);
      return { ok: true, message: msg };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to send test notification.';
      setPushStatusIsError(true);
      setPushStatusMessage(message);
      return { ok: false, message };
    } finally {
      await refreshPushState().catch(() => {});
      setIsPushBusy(false);
    }
  }, [refreshPushState]);

  const clearUserPwaState = useCallback(async () => {
    try {
      try {
        localStorage.removeItem(PUSH_OPTED_IN_USER_KEY);
      } catch {
        // Ignore storage errors
      }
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
        pushSupportReason,
        pushPermission,
        isPushSubscribed,
        subscribedDevices,
        isPushBusy,
        pushStatusMessage,
        pushStatusIsError,
        requiresIosStandaloneForPush,
        foregroundNotification,
        dismissForegroundNotification,
        enablePushNotifications,
        disablePushNotifications,
        sendTestPushNotification,
        clearUserPwaState,
      }}
    >
      {children}
      {isMounted && foregroundNotification && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[70] bg-slate-900 text-white border border-slate-700/80 rounded-2xl shadow-2xl p-3.5 animate-in fade-in slide-in-from-top-3"
        >
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                foregroundNotification.eventType === 'failed'
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              <Bell className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => {
                const target = foregroundNotification;
                dismissForegroundNotification();
                openNotificationTarget(target.url, target.conversationId);
              }}
              className="flex-1 min-w-0 text-left"
            >
              <p className="text-xs font-bold text-white truncate">{foregroundNotification.title}</p>
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">
                {foregroundNotification.body}
              </p>
            </button>
            <button
              type="button"
              onClick={dismissForegroundNotification}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-white rounded-lg transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

export const usePwa = () => useContext(PwaContext);

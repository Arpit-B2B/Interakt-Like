'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Send,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { usePwa } from '@/context/PwaContext';

export default function HeaderNotificationsButton() {
  const {
    isMounted,
    isInstalled,
    isOnline,
    device,
    appName,
    triggerInstall,
    isPushSupported,
    pushSupportReason,
    pushPermission,
    isPushSubscribed,
    subscribedDevices,
    isPushBusy,
    pushStatusMessage,
    pushStatusIsError,
    requiresIosStandaloneForPush,
    enablePushNotifications,
    disablePushNotifications,
    sendTestPushNotification,
  } = usePwa();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const badgeClass = !isOnline
    ? 'bg-amber-500'
    : isPushSubscribed
      ? 'bg-emerald-500'
      : 'bg-rose-500';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="App status and push notifications"
        aria-expanded={open}
        className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition relative touch-manipulation"
      >
        <Bell className="w-4 h-4" />
        {isMounted && (
          <span className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${badgeClass}`} />
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{appName} App & Alerts</p>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  {isOnline ? (
                    <Wifi className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-amber-600" />
                  )}
                  {isOnline ? 'Online' : 'Offline'}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  {isInstalled ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Installed App
                    </>
                  ) : (
                    <>
                      <Smartphone className="w-3 h-3 text-slate-400" />
                      Web Mode
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Push Notifications</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isPushSubscribed
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {isPushSubscribed
                  ? `Active (${subscribedDevices})`
                  : subscribedDevices > 0
                    ? `Off here (${subscribedDevices} other)`
                    : 'Off'}
              </span>
            </div>

            {requiresIosStandaloneForPush ? (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                Install {appName} to your iPhone/iPad Home Screen first to enable Push Notifications.
              </p>
            ) : !isPushSupported ? (
              <p className="text-[11px] text-slate-500">
                {pushSupportReason || 'Push notifications are not supported on this browser.'}
              </p>
            ) : (
              <>
                {pushPermission === 'denied' && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2">
                    Notifications are blocked in {device.browserLabel} site settings.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  {isPushSubscribed ? (
                    <>
                      <button
                        type="button"
                        disabled={isPushBusy}
                        onClick={() => sendTestPushNotification()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-60 touch-manipulation"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {isPushBusy ? 'Sending...' : 'Test Alert'}
                      </button>
                      <button
                        type="button"
                        disabled={isPushBusy}
                        onClick={() => disablePushNotifications()}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition disabled:opacity-60 touch-manipulation"
                      >
                        <BellOff className="w-3.5 h-3.5" />
                        Off
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isPushBusy}
                      onClick={() => enablePushNotifications()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-60 touch-manipulation"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {isPushBusy ? 'Enabling...' : 'Enable Push Alerts'}
                    </button>
                  )}
                </div>
              </>
            )}

            {pushStatusMessage && (
              <p
                className={`text-[11px] rounded-lg px-2.5 py-1.5 border ${
                  pushStatusIsError
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : 'text-slate-600 bg-slate-50 border-slate-200'
                }`}
              >
                {pushStatusMessage}
              </p>
            )}
          </div>

          {!isInstalled && (
            <div className={`pt-2 border-t border-slate-100 ${device.isMobile ? '' : 'md:hidden'}`}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerInstall();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition touch-manipulation"
              >
                <Download className="w-3.5 h-3.5" />
                Install Mobile App
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import React from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Info,
  Send,
  Smartphone,
} from 'lucide-react';
import { usePwa } from '@/context/PwaContext';

export default function PwaSettingsCard() {
  const {
    isMounted,
    isInstalled,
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

  if (!isMounted) {
    return null;
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Mobile App & Push Notifications</h3>
            <p className="text-xs text-slate-500">
              Install {appName} directly on your device and receive instant alerts when WhatsApp messages are sent or received.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Installed App
            </span>
          ) : (
            <button
              type="button"
              onClick={() => triggerInstall()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-sm touch-manipulation ${
                device.isMobile ? '' : 'md:hidden'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
          )}
        </div>
      </div>

      {requiresIosStandaloneForPush && (
        <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-semibold">iPhone / iPad Safari Requirement</p>
            <p className="mt-0.5">
              Apple enables Web Push notifications only after you install this app to your Home Screen via <strong>Share → Add to Home Screen</strong> and open it from the icon.
            </p>
          </div>
        </div>
      )}

      {pushPermission === 'denied' && (
        <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
          <BellOff className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Notifications are currently blocked in your {device.browserLabel} site settings. Allow notifications for this site in browser preferences and try again.
          </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-900">Real-Time Push Alerts</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                isPushSubscribed
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {isPushSubscribed ? 'Enabled on this device' : 'Not enabled on this device'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {isPushSupported
              ? `Active subscribed devices on your account: ${subscribedDevices} (covers incoming replies, sent messages, delivery failures & campaigns)`
              : pushSupportReason || `${device.browserLabel} does not support Web Push notifications.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPushSupported && !requiresIosStandaloneForPush && (
            <>
              {isPushSubscribed ? (
                <>
                  <button
                    type="button"
                    disabled={isPushBusy}
                    onClick={() => sendTestPushNotification()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60 touch-manipulation"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isPushBusy ? 'Sending...' : 'Test Notification'}
                  </button>
                  <button
                    type="button"
                    disabled={isPushBusy}
                    onClick={() => disablePushNotifications()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition disabled:opacity-60 touch-manipulation"
                  >
                    <BellOff className="w-3.5 h-3.5" />
                    Disable
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isPushBusy}
                  onClick={() => enablePushNotifications()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60 touch-manipulation"
                >
                  <Bell className="w-3.5 h-3.5" />
                  {isPushBusy ? 'Enabling...' : 'Enable Notifications'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {pushStatusMessage && (
        <p
          className={`text-xs rounded-xl px-3.5 py-2.5 border ${
            pushStatusIsError
              ? 'text-rose-700 bg-rose-50 border-rose-200'
              : 'text-slate-600 bg-slate-100/80 border-slate-200'
          }`}
        >
          {pushStatusMessage}
        </p>
      )}
    </div>
  );
}

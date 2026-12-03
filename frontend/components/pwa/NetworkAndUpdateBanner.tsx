'use client';

import React from 'react';
import { RefreshCw, Wifi, WifiOff, X } from 'lucide-react';
import { usePwa } from '@/context/PwaContext';

export default function NetworkAndUpdateBanner() {
  const {
    isMounted,
    isOnline,
    justReconnected,
    appName,
    updateAvailable,
    isUpdating,
    applyUpdate,
    dismissUpdateBanner,
  } = usePwa();

  if (!isMounted) {
    return null;
  }

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-amber-600 text-white px-4 py-2 text-xs shadow-md"
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-2 text-center">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span className="font-bold">You are offline.</span>
            <span className="text-amber-50">
              Sending WhatsApp messages, launching campaigns, and syncing contacts require an active internet connection.
            </span>
          </div>
        </div>
      )}

      {isOnline && justReconnected && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-4 py-2 rounded-full shadow-lg text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2"
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Internet connection restored</span>
        </div>
      )}

      {updateAvailable && (
        <div
          role="dialog"
          aria-label="Application update available"
          className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:w-[370px] z-50 bg-slate-900 text-white border border-emerald-500/40 rounded-2xl shadow-2xl p-3.5 animate-in fade-in slide-in-from-top-3"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 bg-emerald-500/15 text-emerald-400 rounded-xl shrink-0">
              <RefreshCw className={`w-4 h-4 ${isUpdating ? 'animate-spin' : ''}`} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">App Update Available</p>
                <button
                  type="button"
                  onClick={dismissUpdateBanner}
                  aria-label="Dismiss update notification"
                  className="text-slate-400 hover:text-white p-0.5 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                A newer version of {appName} is ready. Finish any unsent message, then tap Update Now.
              </p>

              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={applyUpdate}
                  disabled={isUpdating}
                  className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition touch-manipulation disabled:opacity-60"
                >
                  {isUpdating ? 'Updating...' : 'Update Now'}
                </button>
                <button
                  type="button"
                  onClick={dismissUpdateBanner}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-lg transition touch-manipulation"
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Info,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePwa } from '@/context/PwaContext';

export default function InstallBanner() {
  const {
    isMounted,
    isInstalled,
    appName,
    appLogo,
    device,
    shouldShowInstallBanner,
    showInstallModal,
    setShowInstallModal,
    triggerInstall,
    dismissInstallBanner,
  } = usePwa();

  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [isPrompting, setIsPrompting] = useState(false);

  if (!isMounted || isInstalled) {
    return null;
  }

  const resolvedLogo = logoSrc || appLogo || '/icons/icon-192x192.png';

  const handleInstallClick = async () => {
    setIsPrompting(true);
    try {
      await triggerInstall();
    } finally {
      setIsPrompting(false);
    }
  };

  return (
    <>
      {shouldShowInstallBanner && (
        <div
          role="region"
          aria-label="Mobile app installation banner"
          className={`fixed left-3 right-3 bottom-[4.75rem] z-40 animate-in fade-in slide-in-from-bottom-4 duration-300 ${
            device.isMobile ? 'md:left-auto md:right-5 md:bottom-5 md:w-[390px]' : 'md:hidden'
          }`}
        >
          <div className="bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700/80 p-4 backdrop-blur-md">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                <img
                  src={resolvedLogo}
                  alt={appName}
                  onError={() => setLogoSrc('/icons/icon-192x192.png')}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 truncate">
                    {appName}
                  </span>
                  <button
                    type="button"
                    onClick={dismissInstallBanner}
                    aria-label="Dismiss installation banner"
                    className="p-1 -mr-1 -mt-1 text-slate-400 hover:text-white rounded-lg transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <h2 className="text-sm font-bold text-white leading-snug mt-0.5">
                  Get the Mobile App
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed mt-1">
                  Install our app directly on your device for a faster and better experience.
                </p>

                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    disabled={isPrompting}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-xs rounded-xl transition shadow-sm touch-manipulation disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isPrompting ? 'Opening...' : 'Install App'}
                  </button>

                  <button
                    type="button"
                    onClick={dismissInstallBanner}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl transition touch-manipulation"
                  >
                    Not Now
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showInstallModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowInstallModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-slate-900 p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                  <img
                    src={resolvedLogo}
                    alt={appName}
                    onError={() => setLogoSrc('/icons/icon-192x192.png')}
                    className="w-full h-full object-contain rounded-lg bg-white"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 truncate">
                    {appName}
                  </p>
                  <h3 id="pwa-install-guide-title" className="text-base font-bold text-slate-900">
                    Install {appName}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                aria-label="Close install instructions"
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {device.isIOS ? (
              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                  <Smartphone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p>
                    Follow these steps in <strong>Safari</strong> on iPhone or iPad to install directly onto your Home Screen (no App Store required):
                  </p>
                </div>

                {!device.isSafari && (
                  <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      You appear to be using {device.browserLabel}. Open this exact link in <strong>Safari</strong> to enable Home Screen installation and iOS notifications.
                    </p>
                  </div>
                )}

                <ol className="space-y-2.5 text-xs text-slate-700">
                  <li className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      1
                    </span>
                    <span className="flex-1">
                      Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.
                    </span>
                    <Share className="w-4 h-4 text-sky-600 shrink-0" />
                  </li>

                  <li className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      2
                    </span>
                    <span className="flex-1">
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </span>
                    <PlusSquare className="w-4 h-4 text-slate-700 shrink-0" />
                  </li>

                  <li className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      3
                    </span>
                    <span className="flex-1">
                      Tap <strong>Add</strong> in the top-right corner, then launch the app from your Home Screen.
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  </li>
                </ol>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                  <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    One-click prompt was not triggered yet in <strong>{device.browserLabel}</strong>. You can still install manually in seconds without leaving your browser:
                  </p>
                </div>

                <ol className="space-y-2.5 text-xs text-slate-700">
                  <li className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      1
                    </span>
                    <span className="flex-1">
                      {device.isAndroid
                        ? 'Open Chrome or Samsung Internet menu'
                        : 'Click the Install icon in the address bar or open browser menu'}
                    </span>
                    <MoreVertical className="w-4 h-4 text-slate-600 shrink-0" />
                  </li>

                  <li className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="w-6 h-6 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                      2
                    </span>
                    <span className="flex-1">
                      Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                    <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                  </li>
                </ol>

                {!device.isChrome && !device.isEdge && !device.isSamsungInternet && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                    For the smoothest mobile app experience and Push Notifications, use <strong>Google Chrome</strong>, <strong>Samsung Internet</strong>, or <strong>Microsoft Edge</strong>.
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition touch-manipulation"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

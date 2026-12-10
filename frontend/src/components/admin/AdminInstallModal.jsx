import React from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  Share,
  Smartphone,
  X,
  PlusSquare,
  MoreVertical,
} from 'lucide-react';

export default function AdminInstallModal({ open, onClose, pwa }) {
  if (!open) return null;

  const {
    isInstalled,
    canInstallPrompt,
    triggerInstall,
    isIOS,
    notificationPermission,
    requestPushPermission,
  } = pwa;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Install Apex Admin"
        data-testid="install-pwa-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-white/15 bg-[#0c0c0c] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/admin-icons/admin-icon-192.png"
              alt="Apex Admin icon"
              className="h-11 w-11 rounded-xl border border-[#9EFF00]/40 bg-black shrink-0"
            />
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#9EFF00] font-bold">
                Standalone Admin App
              </div>
              <h2
                className="text-base sm:text-lg font-black text-white"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                Install Apex Admin
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="p-2 rounded-lg text-white/55 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isInstalled ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 px-4 py-3 text-xs text-[#9EFF00]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>Already Installed:</strong> Running in standalone app mode.
            </span>
          </div>
        ) : canInstallPrompt ? (
          <div className="rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 p-4 space-y-3">
            <p className="text-xs text-white/85 leading-relaxed">
              Install Apex Admin directly onto your device home screen for instant standalone
              launch without browser toolbars.
            </p>
            <button
              type="button"
              onClick={triggerInstall}
              data-testid="pwa-install-app-btn"
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black font-black text-xs uppercase tracking-wider hover:bg-[#b5ff47]"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
          </div>
        ) : null}

        {/* Platform Instructions */}
        {!isInstalled && (
          <div className="space-y-3">
            {isIOS ? (
              <div className="rounded-xl border border-white/15 bg-black/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Smartphone className="w-4 h-4 text-[#9EFF00]" />
                  <span>iOS Safari (iPhone &amp; iPad)</span>
                </div>
                <ol className="space-y-2 text-xs text-white/75 list-decimal pl-4">
                  <li>
                    Open this page in <strong>Safari</strong> on iPhone/iPad.
                  </li>
                  <li className="flex items-center gap-1.5 flex-wrap">
                    <span>Tap the</span>
                    <span className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/5 px-1.5 py-0.5 text-white">
                      <Share className="w-3 h-3 text-[#9EFF00]" /> Share
                    </span>
                    <span>button at the bottom bar.</span>
                  </li>
                  <li className="flex items-center gap-1.5 flex-wrap">
                    <span>Scroll and tap</span>
                    <span className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/5 px-1.5 py-0.5 text-white">
                      <PlusSquare className="w-3 h-3 text-[#9EFF00]" /> Add to Home Screen
                    </span>
                    <span>then tap <strong>Add</strong>.</span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-xl border border-white/15 bg-black/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Smartphone className="w-4 h-4 text-[#9EFF00]" />
                  <span>Android Chrome &amp; Desktop Install</span>
                </div>
                <ol className="space-y-1.5 text-xs text-white/75 list-decimal pl-4">
                  <li>
                    If the button above isn&apos;t shown, open the Chrome menu{' '}
                    <MoreVertical className="inline w-3.5 h-3.5 text-white/80" /> (top-right).
                  </li>
                  <li>
                    Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
                  </li>
                  <li>
                    Launch <strong>Apex Admin</strong> directly from your home screen icon.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}

        {/* Notifications Opt-In (Supports iOS 16.4+ Standalone Home Screen Push) */}
        <div className="rounded-xl border border-white/10 bg-black/60 p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Bell className="w-3.5 h-3.5 text-[#9EFF00]" />
              <span>Booking &amp; Payment Alerts</span>
            </div>
            <p className="text-[11px] text-white/55 mt-0.5">
              {notificationPermission === 'granted'
                ? 'Alerts enabled (sanitized summaries, zero customer PII).'
                : notificationPermission === 'denied'
                ? 'Blocked in browser/OS settings.'
                : notificationPermission === 'unsupported'
                ? isIOS && !isInstalled
                  ? 'On iOS 16.4+, add to Home Screen first to enable alerts.'
                  : 'Push notifications unavailable in this browser context.'
                : 'Enable alerts for confirmed bookings, online pay, cancellations & collections.'}
            </p>
          </div>
          {notificationPermission === 'default' && (
            <button
              type="button"
              onClick={requestPushPermission}
              data-testid="enable-alerts-btn"
              className="shrink-0 min-h-[38px] rounded-xl border border-[#9EFF00]/50 bg-[#9EFF00]/15 px-3 py-1.5 text-[11px] font-bold text-[#9EFF00] hover:bg-[#9EFF00] hover:text-black transition-colors"
            >
              Enable
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

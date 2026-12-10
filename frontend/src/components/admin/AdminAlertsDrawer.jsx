import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, X } from 'lucide-react';

export default function AdminAlertsDrawer({
  open,
  onClose,
  alerts,
  unreadCount,
  onMarkAllRead,
}) {
  const navigate = useNavigate();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Operational Notifications"
        className="relative z-10 w-full max-w-sm bg-[#0b0b0b] border-l border-white/15 h-full flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#9EFF00]" />
            <span
              className="text-xs font-black uppercase tracking-wider text-white"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              Alerts ({unreadCount})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#9EFF00] hover:bg-white/5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts"
              className="p-1.5 rounded-lg text-white/60 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {alerts.length === 0 ? (
            <div className="py-12 text-center text-xs text-white/45">
              No recent booking or payment alerts yet.
            </div>
          ) : (
            alerts.map((a) => (
              <button
                key={a.notif_id}
                type="button"
                onClick={() => {
                  onClose();
                  if (a.target_route) navigate(a.target_route);
                }}
                className={`w-full text-left rounded-xl border p-3 transition-colors ${
                  a.is_read
                    ? 'border-white/10 bg-black/50 text-white/75'
                    : 'border-[#9EFF00]/35 bg-[#9EFF00]/10 text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#9EFF00] truncate">{a.title}</span>
                  <span className="text-[10px] text-white/40 shrink-0">
                    {a.created_at
                      ? new Date(a.created_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
                <p className="text-xs text-white/75 mt-1 leading-snug">{a.body}</p>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-white/10 text-[10px] text-white/40">
          Security: Customer phone numbers &amp; personal details are omitted from push alerts.
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { Eye, EyeOff, Loader, LogOut, MessageCircle, RefreshCw, Send, ShieldCheck } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const api = axios.create({ baseURL: API, withCredentials: true });

export default function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(location.state?.user || null);
  const [checking, setChecking] = useState(user ? false : true);
  const [tab, setTab] = useState('confirmed');
  const [bookings, setBookings] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [stats, setStats] = useState(null);
  const [notifConfig, setNotifConfig] = useState(null);
  const [sandboxPhone, setSandboxPhone] = useState('');
  const [sandboxSending, setSandboxSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);

  const showFlash = (type, msg) => {
    setFlash({ type, msg });
    setTimeout(() => setFlash(null), 4000);
  };

  useEffect(() => {
    if (user) return;
    (async () => {
      try {
        const r = await api.get('/auth/me');
        setUser(r.data);
      } catch {
        navigate('/admin/login', { replace: true });
      } finally {
        setChecking(false);
      }
    })();
  }, [user, navigate]);

  const loadAll = async () => {
    setBusy(true);
    try {
      const [b, c, s, nc] = await Promise.all([
        api.get('/admin/bookings'),
        api.get('/admin/contacts'),
        api.get('/admin/stats'),
        api.get('/admin/notifications/config-status').catch(() => ({ data: null })),
      ]);
      setBookings(b.data);
      setContacts(c.data);
      setStats(s.data);
      setNotifConfig(nc.data);
    } catch (err) {
      if (err.response?.status === 401) navigate('/admin/login', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (user) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch {}
    navigate('/admin/login', { replace: true });
  };

  const reconcileWithRazorpay = async (bid) => {
    const paymentId = window.prompt('Enter Razorpay Payment ID (pay_...) to verify with Razorpay API:');
    if (!paymentId || !paymentId.trim()) return;
    try {
      await api.post(`/admin/bookings/${bid}/reconcile`, {
        razorpay_payment_id: paymentId.trim(),
      });
      showFlash('ok', 'Payment verified via Razorpay API & booking confirmed');
      loadAll();
    } catch (err) {
      showFlash('err', err.response?.data?.detail || 'Razorpay verification failed');
    }
  };

  const retryNotification = async (bid) => {
    try {
      const res = await api.post(`/admin/bookings/${bid}/retry-notification`);
      if (res.data?.sent) {
        showFlash('ok', 'Confirmation message sent to customer');
      } else {
        showFlash('err', res.data?.error || `Notification status: ${res.data?.status}`);
      }
      loadAll();
    } catch (err) {
      showFlash('err', err.response?.data?.detail || 'Notification retry failed');
    }
  };

  const sendSandboxTest = async (e) => {
    e.preventDefault();
    if (!sandboxPhone.trim()) return;
    setSandboxSending(true);
    try {
      const res = await api.post('/admin/notifications/sandbox-test', {
        phone: sandboxPhone.trim(),
      });
      if (res.data?.status === 'SENT') {
        showFlash('ok', `Sandbox WhatsApp sent (${res.data.message_id || 'queued'})`);
        setSandboxPhone('');
      } else {
        showFlash('err', res.data?.error || `Status: ${res.data?.status}`);
      }
    } catch (err) {
      showFlash('err', err.response?.data?.detail || 'Sandbox test failed');
    } finally {
      setSandboxSending(false);
    }
  };

  const cancelBooking = async (bid) => {
    if (!window.confirm('Cancel this booking? Slots will be freed.')) return;
    try {
      await api.patch(`/admin/bookings/${bid}/cancel`);
      showFlash('ok', 'Booking cancelled — slots free');
      loadAll();
    } catch (err) {
      showFlash('err', err.response?.data?.detail || 'Cancel failed');
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <Loader className="animate-spin text-[#9EFF00]" size={28} />
      </div>
    );
  }
  if (!user) return null;

  const getBookingStatus = (b) => (b.booking_status || b.status || '').toUpperCase();
  const getPaymentStatus = (b) => (b.payment_status || '').toUpperCase();

  const confirmedBookings = bookings.filter(
    (b) => getBookingStatus(b) === 'CONFIRMED' && ['PAID', 'VERIFIED', 'COMPLETED'].includes(getPaymentStatus(b))
  );
  const pendingBookings = bookings.filter(
    (b) => getBookingStatus(b) === 'PENDING_PAYMENT' || getPaymentStatus(b) === 'PENDING' || getPaymentStatus(b) === 'PENDING_VERIFICATION'
  );
  const failedBookings = bookings.filter(
    (b) => getBookingStatus(b) === 'FAILED' || getPaymentStatus(b) === 'FAILED'
  );
  const expiredBookings = bookings.filter(
    (b) => getBookingStatus(b) === 'EXPIRED' || getPaymentStatus(b) === 'EXPIRED'
  );
  const otherBookings = bookings.filter(
    (b) => ['CANCELLED', 'CONFLICT_REFUND_REQUIRED'].includes(getBookingStatus(b)) || getPaymentStatus(b) === 'REJECTED'
  );

  const currentList =
    tab === 'confirmed' ? confirmedBookings :
    tab === 'pending' ? pendingBookings :
    tab === 'failed' ? failedBookings :
    tab === 'expired' ? expiredBookings :
    tab === 'other' ? otherBookings :
    bookings;

  return (
    <div className="min-h-screen bg-black text-white pt-6 pb-10">
      {/* Toast */}
      <AnimatePresence>
        {flash && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed left-1/2 top-20 z-[80] -translate-x-1/2 border px-4 py-2.5 text-xs sm:text-sm ${
              flash.type === 'ok' ? 'border-[#9EFF00]/60 bg-black text-[#9EFF00]' : 'border-red-500/60 bg-black text-red-400'
            }`}
            style={{ fontFamily: 'Orbitron, sans-serif' }}
          >
            {flash.type === 'ok' ? '✓ ' : '✕ '}{flash.msg}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="apex-container">
        {/* Top */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 border-b border-white/10 pb-4 md:pb-5">
          <div>
            <div className="text-[10px] uppercase tracking-[0.35em] text-white/40" style={{ fontFamily: 'Orbitron, sans-serif' }}>§ Control Room</div>
            <h1 className="mt-1.5 font-black leading-[1] tracking-tight text-white" style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 'clamp(1.5rem, 3.2vw, 2.4rem)' }}>
              Welcome, <span className="text-[#9EFF00]">{user.name?.split(' ')[0] || 'staff'}</span>.
            </h1>
            <div className="mt-0.5 text-xs sm:text-sm text-white/50">{user.email}</div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={loadAll} disabled={busy} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-xs uppercase tracking-[0.2em] hover:border-[#9EFF00] hover:text-[#9EFF00] transition-colors" style={{ fontFamily: 'Orbitron, sans-serif' }}>
              <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Refresh
            </button>
            <button onClick={handleLogout} data-testid="logout-btn" className="inline-flex items-center gap-2 rounded-full bg-white/5 border border-white/20 px-4 py-2 text-xs uppercase tracking-[0.2em] hover:border-red-500/60 hover:text-red-400 transition-colors" style={{ fontFamily: 'Orbitron, sans-serif' }}>
              <LogOut size={12} /> Log out
            </button>
          </div>
        </div>

        {/* Stats */}
        {stats && (
          <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
            <StatCard k={stats.total_bookings} v="Confirmed bookings" />
            <StatCard k={stats.today_bookings} v="Today confirmed" />
            <StatCard k={`₹${stats.today_revenue}`} v="Today's verified revenue" accent />
            <StatCard k={stats.pending_payments} v="Pending checkout" alert={stats.pending_payments > 0} />
          </div>
        )}

        {/* WhatsApp Notification Status Banner */}
        {notifConfig && (
          <div
            data-testid="admin-notif-config"
            className={`mt-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-xl border p-3.5 md:p-4 text-xs ${
              notifConfig.valid && notifConfig.provider === 'twilio_whatsapp'
                ? 'border-[#9EFF00]/40 bg-[#9EFF00]/5 text-white/85'
                : 'border-amber-400/40 bg-amber-400/5 text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <MessageCircle size={16} className="text-[#9EFF00] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-bold uppercase tracking-[0.2em]" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                  WhatsApp Provider: {notifConfig.provider}
                </div>
                <div className="mt-1 text-white/70">{notifConfig.message}</div>
              </div>
            </div>

            {notifConfig.sandbox_test_enabled && (
              <form onSubmit={sendSandboxTest} className="flex flex-wrap items-center gap-2">
                <input
                  type="tel"
                  value={sandboxPhone}
                  onChange={(e) => setSandboxPhone(e.target.value)}
                  placeholder="Sandbox +91 number"
                  className="h-9 rounded-full border border-white/20 bg-black px-3.5 text-xs text-white placeholder:text-white/40 focus:border-[#9EFF00] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sandboxSending || !sandboxPhone.trim()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#9EFF00] px-4 text-[10px] font-bold uppercase tracking-[0.15em] text-black disabled:opacity-50"
                  style={{ fontFamily: 'Orbitron, sans-serif' }}
                >
                  <Send size={12} aria-hidden="true" />
                  <span>{sandboxSending ? 'Sending…' : 'Sandbox Test'}</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="mt-6 flex items-center gap-5 border-b border-white/10 overflow-x-auto">
          {[
            { id: 'confirmed', l: `Confirmed (${confirmedBookings.length})` },
            { id: 'pending', l: `Pending (${pendingBookings.length})`, highlight: pendingBookings.length > 0 },
            { id: 'failed', l: `Failed (${failedBookings.length})` },
            { id: 'expired', l: `Expired (${expiredBookings.length})` },
            { id: 'other', l: `Cancelled / Other (${otherBookings.length})` },
            { id: 'contacts', l: `Messages (${contacts.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              data-testid={`tab-${t.id}`}
              className={`relative whitespace-nowrap pb-3 text-[11px] uppercase tracking-[0.22em] transition-colors ${
                tab === t.id ? 'text-white' : t.highlight ? 'text-yellow-400 hover:text-yellow-300' : 'text-white/40 hover:text-white/70'
              }`}
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              {t.l}
              {tab === t.id && <span className="absolute inset-x-0 -bottom-px h-0.5 bg-[#9EFF00]" />}
            </button>
          ))}
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {tab !== 'contacts' && (
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="mt-5 space-y-3"
            >
              {currentList.length === 0 && (
                <div className="rounded-xl border border-white/10 py-10 text-center text-white/40 italic">
                  {busy ? 'Loading…' : 'No bookings in this view.'}
                </div>
              )}
              {currentList.map((b) => (
                <BookingCard
                  key={b.booking_id}
                  b={b}
                  onReconcile={() => reconcileWithRazorpay(b.booking_id)}
                  onRetryNotification={() => retryNotification(b.booking_id)}
                  onCancel={() => cancelBooking(b.booking_id)}
                />
              ))}
            </motion.div>
          )}

          {tab === 'contacts' && (
            <motion.div
              key="contacts"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="mt-8 space-y-4"
            >
              {contacts.length === 0 && (
                <p className="text-white/40 italic p-10 text-center border border-white/10">No messages yet.</p>
              )}
              {contacts.map((c) => (
                <div key={c.id} className="border border-white/10 bg-white/[0.02] p-6">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-white" style={{ fontFamily: 'Orbitron, sans-serif' }}>{c.name}</div>
                      <div className="text-xs text-white/50">{c.phone} · {c.subject || 'no subject'}</div>
                    </div>
                    <div className="text-xs text-white/40">{c.created_at?.split('T')[0]}</div>
                  </div>
                  <p className="mt-3 text-white/80 text-sm leading-relaxed">{c.message}</p>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-8 border-t border-white/10 pt-4 text-xs text-white/40" style={{ fontFamily: 'Orbitron, sans-serif' }}>
          <Link to="/" className="hover:text-[#9EFF00] transition-colors">← BACK TO SITE</Link>
        </div>
      </div>
    </div>
  );
}

function maskPhoneDisplay(phone) {
  const raw = (phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  const tail = digits.slice(-4);
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ******${tail}`;
  return `******${tail}`;
}

function BookingCard({ b, onReconcile, onRetryNotification, onCancel }) {
  const [revealPhone, setRevealPhone] = useState(false);
  const bStatus = (b.booking_status || b.status || 'UNKNOWN').toUpperCase();
  const pStatus = (b.payment_status || 'PENDING').toUpperCase();
  const nStatus = (b.notification_status || 'PENDING').toUpperCase();
  const slots = (b.slots || []).map((s) => s.time).join(', ');

  const bookingBadgeCls =
    bStatus === 'CONFIRMED'
      ? 'border-[#9EFF00]/60 bg-[#9EFF00]/10 text-[#9EFF00]'
      : bStatus === 'PENDING_PAYMENT'
      ? 'border-yellow-400/50 bg-yellow-400/5 text-yellow-400'
      : 'border-red-500/50 bg-red-500/5 text-red-400';

  const notifBadgeCls =
    nStatus === 'SENT'
      ? 'border-[#9EFF00]/50 bg-[#9EFF00]/10 text-[#9EFF00]'
      : nStatus === 'FAILED'
      ? 'border-red-500/50 bg-red-500/5 text-red-400'
      : 'border-white/20 text-white/50';

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 md:p-5" data-testid={`booking-card-${b.booking_id}`}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs text-[#9EFF00]" style={{ fontFamily: 'Orbitron, sans-serif' }}>{b.booking_id}</span>
            <span className={`inline-block px-2.5 py-1 border text-[9px] uppercase tracking-[0.25em] ${bookingBadgeCls}`} style={{ fontFamily: 'Orbitron, sans-serif' }}>
              BOOKING: {bStatus}
            </span>
            <span className="inline-block px-2.5 py-1 border border-white/20 text-white/75 text-[9px] uppercase tracking-[0.25em]" style={{ fontFamily: 'Orbitron, sans-serif' }}>
              PAYMENT: {pStatus}
            </span>
            <span className={`inline-block px-2.5 py-1 border text-[9px] uppercase tracking-[0.25em] ${notifBadgeCls}`} style={{ fontFamily: 'Orbitron, sans-serif' }}>
              NOTIFY: {nStatus}
            </span>
          </div>

          <div className="mt-3 text-lg font-black text-white" style={{ fontFamily: 'Orbitron, sans-serif' }}>
            {b.customer_name}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-sm text-white/70">
            <span data-testid={`admin-phone-${b.booking_id}`}>
              {revealPhone ? b.customer_phone : maskPhoneDisplay(b.customer_phone)}
            </span>
            <button
              type="button"
              onClick={() => setRevealPhone((v) => !v)}
              aria-label={revealPhone ? 'Mask phone number' : 'Reveal phone number'}
              className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-white/60 hover:border-[#9EFF00] hover:text-[#9EFF00]"
            >
              {revealPhone ? <EyeOff size={11} aria-hidden="true" /> : <Eye size={11} aria-hidden="true" />}
              <span>{revealPhone ? 'Mask' : 'Show'}</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <Field k="DATE" v={b.booking_date} />
            <Field k="SLOTS" v={slots} />
            <Field k="TOTAL" v={`₹${b.total_amount}`} />
            <Field k="ADVANCE / BALANCE" v={`₹${b.advance_paid} / ₹${b.remaining_amount}`} />
          </div>

          <div className="mt-4 border-t border-white/10 pt-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-white/60">
            <div>
              <span className="text-white/40 uppercase tracking-[0.15em] mr-2">Razorpay Order:</span>
              <span className="font-mono text-white/90">{b.payment_order_id || 'N/A'}</span>
            </div>
            <div>
              <span className="text-white/40 uppercase tracking-[0.15em] mr-2">Razorpay Payment:</span>
              <span className="font-mono text-[#9EFF00]">{b.payment_id || 'N/A'}</span>
            </div>
            <div>
              <span className="text-white/40 uppercase tracking-[0.15em] mr-2">WhatsApp SID:</span>
              <span className="font-mono text-white/90">{b.notification_message_id || 'N/A'}</span>
            </div>
            <div>
              <span className="text-white/40 uppercase tracking-[0.15em] mr-2">Delivery Info:</span>
              <span className="text-white/85">
                {b.notification_provider || 'N/A'} · {b.notification_attempts || 0} attempt(s)
                {b.notification_sent_at ? ` · Sent ${b.notification_sent_at.split('T')[0]}` : ''}
              </span>
            </div>
          </div>

          {b.special_notes && (
            <div className="mt-3 text-xs text-white/50 italic">"{b.special_notes}"</div>
          )}
          {b.payment_failure_reason && (
            <div className="mt-2 text-xs text-red-400">Gateway note: {b.payment_failure_reason}</div>
          )}
          {b.notification_error && nStatus !== 'SENT' && (
            <div className="mt-2 text-xs text-yellow-400/90" data-testid={`notify-error-${b.booking_id}`}>
              WhatsApp failure reason: {b.notification_error}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 md:items-end">
          {bStatus === 'CONFIRMED' && pStatus === 'PAID' && nStatus !== 'SENT' && (
            <button
              onClick={onRetryNotification}
              data-testid={`retry-notify-${b.booking_id}`}
              className="inline-flex items-center gap-2 rounded-full bg-[#9EFF00] px-4 py-2 text-black text-[10px] font-bold uppercase tracking-[0.2em] hover:scale-[1.03] transition-transform"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              <Send size={13} /> Retry Notification
            </button>
          )}

          {['PENDING_PAYMENT', 'FAILED', 'EXPIRED'].includes(bStatus) && b.payment_order_id && (
            <button
              onClick={onReconcile}
              data-testid={`reconcile-${b.booking_id}`}
              className="inline-flex items-center gap-2 rounded-full border border-[#9EFF00]/60 px-4 py-2 text-[#9EFF00] text-[10px] font-bold uppercase tracking-[0.15em] hover:bg-[#9EFF00]/10 transition-colors"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              <ShieldCheck size={13} /> Reconcile Razorpay ID
            </button>
          )}

          {bStatus !== 'CANCELLED' && (
            <button
              onClick={onCancel}
              className="text-[10px] uppercase tracking-[0.3em] text-white/50 hover:text-red-400 mt-1"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              cancel booking
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ k, v }) {
  return (
    <div>
      <div className="text-[9px] uppercase tracking-[0.25em] text-white/40 mb-1" style={{ fontFamily: 'Orbitron, sans-serif' }}>{k}</div>
      <div className="text-white/90 break-words">{v}</div>
    </div>
  );
}

function StatCard({ k, v, accent, alert }) {
  const cls = alert
    ? 'border-yellow-400/50 bg-yellow-400/5'
    : accent
    ? 'border-[#9EFF00]/40 bg-[#9EFF00]/5'
    : 'border-white/10 bg-white/[0.02]';
  const kCls = alert ? 'text-yellow-400' : accent ? 'text-[#9EFF00]' : 'text-white';
  return (
    <div className={`rounded-xl border p-4 md:p-5 ${cls}`}>
      <div className={`text-2xl sm:text-3xl font-black leading-none ${kCls}`} style={{ fontFamily: 'Orbitron, sans-serif' }}>{k}</div>
      <div className="mt-1.5 text-[10px] uppercase tracking-[0.22em] text-white/40" style={{ fontFamily: 'Orbitron, sans-serif' }}>{v}</div>
    </div>
  );
}

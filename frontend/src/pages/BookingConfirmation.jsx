import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import axios from 'axios';
import { format, parseISO } from 'date-fns';
import {
  AlertTriangle,
  Check,
  CheckCircle,
  Clock,
  Copy,
  Download,
  Home,
  Loader,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function formatBookingDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return format(parseISO(dateStr), 'EEE, dd MMM yyyy');
  } catch {
    return dateStr;
  }
}

export default function BookingConfirmation() {
  const { bookingId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const verifyPayloadFromNav = location.state?.verifyPayload || null;

  const [statusData, setStatusData] = useState(null);
  const [phase, setPhase] = useState(verifyPayloadFromNav ? 'VERIFYING' : 'PENDING'); // PENDING | VERIFYING | CONFIRMED | FAILED | EXPIRED | CANCELLED | CONFLICT | ERROR
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const verifyAttempted = useRef(false);

  const applyServerState = useCallback(
    (data) => {
      setStatusData(data);
      const bs = (data?.booking_status || '').toUpperCase();
      const ps = (data?.payment_status || '').toUpperCase();

      if (bs === 'CONFIRMED' && ps === 'PAID') {
        sessionStorage.removeItem('apex_pending_booking_id');
        sessionStorage.removeItem('apex_booking_draft');
        setPhase('CONFIRMED');
        return true;
      }
      if (bs === 'CONFLICT_REFUND_REQUIRED' || ps === 'PAID_CONFLICT') {
        sessionStorage.removeItem('apex_pending_booking_id');
        setPhase('CONFLICT');
        return true;
      }
      if (bs === 'FAILED' || ps === 'FAILED') {
        sessionStorage.removeItem('apex_pending_booking_id');
        setPhase('FAILED');
        return true;
      }
      if (bs === 'EXPIRED' || ps === 'EXPIRED') {
        sessionStorage.removeItem('apex_pending_booking_id');
        setPhase('EXPIRED');
        return true;
      }
      if (bs === 'CANCELLED' || ps === 'CANCELLED') {
        sessionStorage.removeItem('apex_pending_booking_id');
        setPhase('CANCELLED');
        return true;
      }
      setPhase(verifyPayloadFromNav ? 'VERIFYING' : 'PENDING');
      return false;
    },
    [verifyPayloadFromNav]
  );

  const pollStatus = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await axios.get(`${API}/payments/razorpay/status/${bookingId}`);
      return applyServerState(r.data);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Unable to fetch booking status.');
      setPhase('ERROR');
      return true;
    } finally {
      setRefreshing(false);
    }
  }, [bookingId, applyServerState]);

  useEffect(() => {
    let active = true;
    let timer = null;

    const run = async () => {
      if (verifyPayloadFromNav && !verifyAttempted.current) {
        verifyAttempted.current = true;
        setPhase('VERIFYING');
        try {
          const res = await axios.post(`${API}/payments/razorpay/verify`, {
            booking_id: bookingId,
            razorpay_order_id: verifyPayloadFromNav.razorpay_order_id,
            razorpay_payment_id: verifyPayloadFromNav.razorpay_payment_id,
            razorpay_signature: verifyPayloadFromNav.razorpay_signature,
          });
          if (!active) return;
          if (applyServerState(res.data)) return;
        } catch (err) {
          if (!active) return;
          const msg = err.response?.data?.detail;
          if (msg && msg.toLowerCase().includes('signature')) {
            setErrorMsg(msg);
            setPhase('FAILED');
            return;
          }
        }
      }

      const terminal = await pollStatus();
      if (!active || terminal) return;

      timer = setInterval(async () => {
        const done = await pollStatus();
        if (done && timer) clearInterval(timer);
      }, 3000);
    };

    run();
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const bookings = statusData?.bookings || [];
  const primary = bookings[0] || {};
  const totalAmount = bookings.reduce((s, b) => s + (b.total_amount || 0), 0);
  const onlinePaid = bookings.reduce((s, b) => s + (b.online_amount_paid || b.advance_paid || 0), 0);
  const venuePaid = bookings.reduce((s, b) => s + (b.venue_amount_collected || 0), 0);
  const totalPaid = onlinePaid + venuePaid;
  const balanceAmount = Math.max(0, totalAmount - totalPaid);
  const isFullPaid = (primary.payment_option || '').toUpperCase() === 'FULL' || balanceAmount === 0;
  const slotLabels = (primary.slots || []).map((s) => s.time).join(', ');
  const resolvedBookingId = primary.booking_id || bookingId;
  const paymentStatusLabel = (statusData?.settlement_status || primary.settlement_status || statusData?.payment_status || primary.payment_status || 'PENDING').toUpperCase();
  const bookingStatusLabel = (statusData?.booking_status || primary.booking_status || 'PENDING_PAYMENT').toUpperCase();

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(resolvedBookingId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleDownloadReceipt = () => {
    const lines = [
      'APEX SPORTS ARENA — BOOKING RECEIPT',
      '====================================',
      `Booking ID      : ${resolvedBookingId}`,
      `Payment Status  : ${paymentStatusLabel}`,
      `Booking Status  : ${bookingStatusLabel}`,
      `Customer Name   : ${primary.customer_name || '-'}`,
      `Mobile          : ${primary.customer_phone || '-'}`,
      `Date(s)         : ${bookings.map((b) => formatBookingDate(b.booking_date)).join(' | ')}`,
      `Selected Slots  : ${slotLabels || '-'}`,
      `Total Amount    : ₹${totalAmount}`,
      `${isFullPaid ? 'Full Amount Paid' : 'Advance Paid'}    : ₹${totalPaid}`,
      `Pay at Venue    : ₹${balanceAmount}`,
      primary.payment_id ? `Razorpay Pay ID : ${primary.payment_id}` : '',
      primary.payment_order_id ? `Razorpay Order  : ${primary.payment_order_id}` : '',
      '------------------------------------',
      'Venue: Apex Sports Arena, Chennai (Open 24/7)',
      'Support / WhatsApp: +91 93619 32501',
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Apex-Receipt-${resolvedBookingId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleWhatsAppShare = () => {
    const datesText = bookings.map((b) => formatBookingDate(b.booking_date)).join(', ');
    const text = [
      `Apex Sports Arena — Confirmed Booking`,
      `Booking ID: ${resolvedBookingId}`,
      `Name: ${primary.customer_name || '-'}`,
      `Date: ${datesText}`,
      `Slots: ${slotLabels || '-'}`,
      `Total: ₹${totalAmount} | Paid: ₹${totalPaid} | Balance at Venue: ₹${balanceAmount}`,
    ].join('\n');
    window.open(
      `https://wa.me/919361932501?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <SiteLayout>
      <section className="py-7 md:py-10 px-4 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="print-receipt rounded-2xl border border-[#9EFF00]/40 bg-[#080808] p-4 md:p-6"
            data-testid="booking-confirmation-card"
          >
            {(phase === 'PENDING' || phase === 'VERIFYING') && (
              <div className="text-center py-3" data-testid="verifying-state">
                <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#9EFF00] bg-[#9EFF00]/10">
                  <Loader size={30} className="text-[#9EFF00] animate-spin" aria-hidden="true" />
                </div>
                <div className="font-display text-[11px] uppercase tracking-[0.28em] text-[#9EFF00]">
                  {phase === 'VERIFYING' ? 'VERIFYING PAYMENT' : 'PAYMENT PENDING'}
                </div>
                <h1 className="mt-2 font-display text-2xl sm:text-3xl font-black text-white">
                  {phase === 'VERIFYING' ? 'Verifying Payment…' : 'Awaiting Payment Confirmation'}
                </h1>
                <p className="mt-3 text-sm text-white/65 max-w-md mx-auto leading-relaxed">
                  We confirm every transaction directly with Razorpay before marking your booking confirmed.
                  This page polls automatically every 3 seconds.
                </p>

                {bookings.length > 0 && (
                  <div className="mt-6 text-left rounded-xl border border-white/10 bg-black p-4 space-y-1 text-xs sm:text-sm">
                    <DetailRow label="Booking ID" value={resolvedBookingId} highlight />
                    <DetailRow label="Payment Status" value={paymentStatusLabel} />
                    <DetailRow label="Booking Status" value={bookingStatusLabel} />
                    <DetailRow label="Customer Name" value={primary.customer_name || '-'} />
                    <DetailRow label="Booking Date" value={formatBookingDate(primary.booking_date)} />
                    <DetailRow label="Selected Slot" value={slotLabels || '-'} />
                    <DetailRow label="Total Amount" value={`₹${totalAmount}`} />
                    <DetailRow label="Online Amount" value={`₹${onlinePaid}`} />
                    <DetailRow label="Remaining Balance" value={`₹${balanceAmount}`} />
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={pollStatus}
                    disabled={refreshing}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-white hover:border-[#9EFF00] hover:text-[#9EFF00] disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                    <span>{refreshing ? 'Checking…' : 'Refresh Status'}</span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'CONFIRMED' && (
              <div data-testid="confirmed-state">
                <div className="text-center border-b border-white/10 pb-4">
                  <motion.div
                    initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.35 }}
                    className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#9EFF00] bg-[#9EFF00]/15"
                  >
                    <CheckCircle size={28} className="text-[#9EFF00]" aria-hidden="true" />
                  </motion.div>
                  <div className="font-display text-[11px] uppercase tracking-[0.26em] text-[#9EFF00]">
                    PAYMENT SUCCESSFUL
                  </div>
                  <h1 className="mt-1.5 font-display text-xl sm:text-2xl font-black text-white">
                    BOOKING CONFIRMED
                  </h1>

                  <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black px-3.5 py-1">
                    <span className="text-[11px] text-white/55">ID</span>
                    <span
                      data-testid="confirmed-booking-id"
                      className="font-mono text-xs sm:text-sm font-bold text-[#9EFF00]"
                    >
                      {resolvedBookingId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      aria-label="Copy Booking ID"
                      className="no-print inline-flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-[#9EFF00]"
                    >
                      {copied ? <Check size={14} className="text-[#9EFF00]" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-0.5 text-sm">
                  <DetailRow label="Payment Status" value={paymentStatusLabel} highlight />
                  <DetailRow label="Booking Status" value={bookingStatusLabel} highlight />
                  <DetailRow label="Customer Name" value={primary.customer_name || '-'} />
                  <DetailRow label="Mobile" value={primary.customer_phone || '-'} />
                  <DetailRow
                    label={bookings.length > 1 ? 'Booking Dates' : 'Booking Date'}
                    value={
                      bookings.length > 1
                        ? bookings.map((b) => formatBookingDate(b.booking_date)).join(' · ')
                        : formatBookingDate(primary.booking_date)
                    }
                  />
                  <DetailRow label="Selected Slot" value={slotLabels || '-'} />
                </div>

                <div className="mt-4 rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/[0.06] p-3.5 md:p-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-white/70">Total Amount</span>
                    <span className="font-display font-bold text-white">₹{totalAmount}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/85 font-medium">
                      {primary.payment_option === 'FULL' ? 'Full Amount Paid (100%)' : 'Paid Online (30% Advance)'}
                    </span>
                    <span className="font-display text-base font-black text-[#9EFF00]">
                      ₹{onlinePaid}
                    </span>
                  </div>
                  {venuePaid > 0 && (
                    <div className="flex justify-between gap-4">
                      <span className="text-white/80">Collected at Venue</span>
                      <span className="font-display font-bold text-[#9EFF00]">₹{venuePaid}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 border-t border-white/10 pt-2">
                    <span className="text-white/70">Remaining Balance at Venue</span>
                    <span className="font-display font-bold text-white">₹{balanceAmount}</span>
                  </div>
                </div>

                {(primary.payment_id || primary.payment_order_id) && (
                  <div className="mt-4 space-y-1 text-xs">
                    {primary.payment_id && (
                      <DetailRow label="Razorpay Payment ID" value={primary.payment_id} mono />
                    )}
                    {primary.payment_order_id && (
                      <DetailRow label="Razorpay Order ID" value={primary.payment_order_id} mono />
                    )}
                  </div>
                )}

                <div className="mt-5 rounded-xl border border-white/15 bg-black p-4 text-xs sm:text-sm text-white/75">
                  <div className="flex items-start gap-2.5">
                    <MessageCircle size={16} className="text-[#9EFF00] mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-white">WhatsApp Notification</div>
                      {primary.notification_status === 'SENT' ? (
                        <p className="mt-1 text-[#9EFF00]">
                          ✓ WhatsApp confirmation sent to {primary.customer_phone}.
                        </p>
                      ) : primary.notification_status === 'NOT_CONFIGURED' ? (
                        <p className="mt-1 text-white/65">
                          Your slot is confirmed! Automated WhatsApp dispatch is not configured on this server;
                          keep Booking ID <span className="font-mono text-white">{resolvedBookingId}</span> or share below.
                        </p>
                      ) : (
                        <p className="mt-1 text-white/65">
                          Dispatch status: {primary.notification_status || 'PENDING'}. Keep Booking ID{' '}
                          <span className="font-mono text-white">{resolvedBookingId}</span> handy.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="no-print mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handlePrintReceipt}
                    data-testid="print-receipt-btn"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-white/25 bg-white/[0.03] px-5 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    <Printer size={15} aria-hidden="true" />
                    <span>Print / Save PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadReceipt}
                    data-testid="download-receipt-btn"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-white/25 bg-white/[0.03] px-5 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>Download Receipt</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#9EFF00]/50 bg-[#9EFF00]/10 px-5 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-[#9EFF00] hover:bg-[#9EFF00]/20"
                  >
                    <MessageCircle size={15} aria-hidden="true" />
                    <span>Send via WhatsApp</span>
                  </button>

                  <Link
                    to="/"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    <Home size={15} aria-hidden="true" />
                    <span>Return to Home</span>
                  </Link>
                </div>
              </div>
            )}

            {phase === 'FAILED' && (
              <div className="text-center py-6" data-testid="failed-state">
                <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-red-500/60 bg-red-500/10">
                  <XCircle size={32} className="text-red-400" aria-hidden="true" />
                </div>
                <div className="font-display text-[11px] uppercase tracking-[0.28em] text-red-400">
                  PAYMENT FAILED
                </div>
                <h1 className="mt-2 font-display text-2xl font-black text-white">
                  Booking Not Confirmed
                </h1>
                <p className="mt-3 text-sm text-white/70 max-w-md mx-auto leading-relaxed">
                  {errorMsg ||
                    statusData?.payment_failure_reason ||
                    'Your payment could not be verified or failed. Reserved slots were released and no duplicate booking was created.'}
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    data-testid="retry-booking-btn"
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    Try Booking Again
                  </button>
                  <button
                    type="button"
                    onClick={pollStatus}
                    disabled={refreshing}
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-white/25 px-6 py-3 font-display text-xs uppercase tracking-[0.14em] text-white hover:border-[#9EFF00]"
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                    <span>Re-check Status</span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'EXPIRED' && (
              <div className="text-center py-6" data-testid="expired-state">
                <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-400/60 bg-amber-400/10">
                  <Clock size={32} className="text-amber-400" aria-hidden="true" />
                </div>
                <div className="font-display text-[11px] uppercase tracking-[0.28em] text-amber-400">
                  PAYMENT EXPIRED
                </div>
                <h1 className="mt-2 font-display text-2xl font-black text-white">
                  Reservation Timed Out
                </h1>
                <p className="mt-3 text-sm text-white/70 max-w-md mx-auto leading-relaxed">
                  Payment was not completed before the reservation hold expired. The slot has been released.
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    Select Slots Again
                  </button>
                  <Link
                    to="/"
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-white/25 px-6 py-3 font-display text-xs uppercase tracking-[0.14em] text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}

            {phase === 'CANCELLED' && (
              <div className="text-center py-6" data-testid="cancelled-state">
                <XCircle size={32} className="mx-auto text-white/55 mb-4" aria-hidden="true" />
                <h1 className="font-display text-2xl font-black text-white">Booking Cancelled</h1>
                <p className="mt-3 text-sm text-white/65 max-w-md mx-auto">
                  This reservation was cancelled and its slots were released.
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    Book a Slot
                  </button>
                  <Link
                    to="/"
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-white/25 px-6 py-3 font-display text-xs uppercase tracking-[0.14em] text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}

            {phase === 'CONFLICT' && (
              <div className="text-center py-6" data-testid="conflict-state">
                <AlertTriangle size={36} className="mx-auto text-amber-400 mb-4" aria-hidden="true" />
                <h1 className="font-display text-2xl font-black text-white">
                  Slot Taken After Expiry
                </h1>
                <p className="mt-3 text-sm text-white/75 max-w-md mx-auto leading-relaxed">
                  Your payment ({primary.payment_id}) settled after the hold expired and another customer
                  booked this slot. Contact +91 93619 32501 with Booking ID{' '}
                  <span className="font-mono text-[#9EFF00]">{resolvedBookingId}</span> for an immediate refund or reschedule.
                </p>
                <div className="mt-6 flex justify-center">
                  <a
                    href="tel:+919361932501"
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-full bg-[#9EFF00] px-6 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    <Phone size={14} aria-hidden="true" />
                    <span>Call Support</span>
                  </a>
                </div>
              </div>
            )}

            {phase === 'ERROR' && (
              <div className="text-center py-6" data-testid="error-state">
                <AlertTriangle size={32} className="mx-auto text-red-400 mb-4" aria-hidden="true" />
                <h1 className="font-display text-xl font-black text-white">
                  Unable to Load Booking
                </h1>
                <p className="mt-3 text-sm text-red-300">{errorMsg}</p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={pollStatus}
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-full bg-[#9EFF00] px-6 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                  <Link
                    to="/"
                    className="min-h-[46px] inline-flex items-center rounded-full border border-white/25 px-6 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}
          </motion.div>

          {/* Venue Helpdesk */}
          <div className="no-print mt-4 rounded-2xl border border-white/10 bg-[#080808] p-4">
            <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00] mb-2">
              Arena Helpdesk &amp; Directions
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
              <a
                href="tel:+919361932501"
                className="flex items-center gap-2.5 min-h-[44px] text-white/80 hover:text-[#9EFF00]"
              >
                <Phone size={16} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                <span>+91 93619 32501</span>
              </a>
              <a
                href="https://wa.me/919361932501"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 min-h-[44px] text-white/80 hover:text-[#9EFF00]"
              >
                <MessageCircle size={16} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>
              <div className="flex items-center gap-2.5 min-h-[44px] text-white/70">
                <MapPin size={16} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                <span>Chennai · Open 24/7</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

function DetailRow({ label, value, highlight, mono, testId }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-white/10 py-2">
      <span className="font-display text-[10px] sm:text-xs uppercase tracking-[0.18em] text-white/55">
        {label}
      </span>
      <span
        data-testid={testId}
        className={`text-right break-all ${mono ? 'font-mono text-xs' : 'font-semibold'} ${
          highlight ? 'text-[#9EFF00]' : 'text-white'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

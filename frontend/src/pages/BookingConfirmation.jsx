import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import axios from 'axios';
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
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';
import { API } from '../lib/api';
import {
  downloadBookingReceiptPdf,
  formatConfirmationDate,
  formatPaymentMethodLabel,
} from '../lib/bookingReceiptPdf';

export default function BookingConfirmation() {
  const { bookingId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const verifyPayloadFromNav = location.state?.verifyPayload || null;

  const [statusData, setStatusData] = useState(null);
  const [phase, setPhase] = useState(verifyPayloadFromNav ? 'VERIFYING' : 'PENDING');
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const verifyAttempted = useRef(false);

  const applyServerState = useCallback(
    (data) => {
      setStatusData(data);
      const first = data?.bookings?.[0] || {};
      const bs = (data?.booking_status || first.booking_status || '').toUpperCase();
      const ps = (data?.payment_status || first.payment_status || '').toUpperCase();
      const provider = (data?.payment_provider || first.payment_provider || '').toUpperCase();
      const source = (data?.booking_source || first.booking_source || '').toUpperCase();
      const isManualBooking =
        provider === 'MANUAL' ||
        ['ADMIN_MANUAL', 'WALK_IN', 'PHONE'].includes(source);

      // Only show BOOKING CONFIRMED when backend genuinely confirms the booking:
      // - Online Razorpay bookings require both CONFIRMED and PAID
      // - Desk/Manual Cash/UPI bookings require CONFIRMED (preserving partial/pay-at-venue records)
      if (bs === 'CONFIRMED' && (ps === 'PAID' || isManualBooking)) {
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
  const totalAmount = bookings.reduce((s, b) => s + Number(b.total_amount || 0), 0);
  const onlinePaid = bookings.reduce(
    (s, b) => s + Number(b.online_amount_paid ?? b.advance_paid ?? 0),
    0
  );
  const venuePaid = bookings.reduce((s, b) => s + Number(b.venue_amount_collected || 0), 0);
  const totalPaid = bookings.reduce(
    (s, b) =>
      s +
      Number(
        b.amount_paid_total ??
          Number(b.online_amount_paid ?? b.advance_paid ?? 0) + Number(b.venue_amount_collected || 0)
      ),
    0
  );
  const balanceAmount = Math.max(0, totalAmount - totalPaid);
  const slotLabels = (primary.slots || []).map((s) => s.time).filter(Boolean).join(', ');
  const resolvedBookingId = primary.booking_id || statusData?.booking_id || bookingId;
  const bookingDatesText =
    bookings.length > 1
      ? bookings.map((b) => formatConfirmationDate(b.booking_date)).join(' · ')
      : formatConfirmationDate(primary.booking_date);
  const paymentMethodLabel = formatPaymentMethodLabel(
    primary,
    totalPaid,
    onlinePaid,
    venuePaid
  );
  const paymentStatusLabel = (
    statusData?.settlement_status ||
    primary.settlement_status ||
    statusData?.payment_status ||
    primary.payment_status ||
    'PENDING'
  ).toUpperCase();
  const bookingStatusLabel = (
    statusData?.booking_status ||
    primary.booking_status ||
    'PENDING_PAYMENT'
  ).toUpperCase();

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

  const handleDownloadPdfReceipt = () => {
    if (phase !== 'CONFIRMED') return;
    const filename = downloadBookingReceiptPdf({
      bookingId: resolvedBookingId,
      customerName: primary.customer_name || '-',
      customerPhone: primary.customer_phone || '-',
      bookingDatesText,
      timeSlotsText: slotLabels || '-',
      totalAmount,
      amountPaid: totalPaid,
      remainingBalance: balanceAmount,
      paymentMethod: paymentMethodLabel,
      paymentStatusLabel,
      paymentId: primary.payment_id || '',
      paymentOrderId: primary.payment_order_id || '',
      utrNumber: primary.utr_number || '',
    });
    setPdfNotice(`Saved ${filename}`);
    setTimeout(() => setPdfNotice(''), 3500);
  };

  const handleShareWhatsApp = () => {
    if (phase !== 'CONFIRMED') return;
    const lines = [
      'APEX SPORTS ARENA — BOOKING CONFIRMED',
      `Booking ID: ${resolvedBookingId}`,
      `Customer Name: ${primary.customer_name || '-'}`,
      `Date: ${bookingDatesText}`,
      `Time Slot: ${slotLabels || '-'}`,
      `Total Amount: ₹${totalAmount}`,
      `Amount Paid: ₹${totalPaid}`,
      `Remaining Balance: ₹${balanceAmount}`,
      `Payment Method: ${paymentMethodLabel}`,
    ];
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <SiteLayout>
      <section className="py-7 md:py-10 px-4 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="print-receipt rounded-2xl border border-[#9EFF00]/40 bg-[#080808] p-4 sm:p-6"
            data-testid="booking-confirmation-card"
          >
            {(phase === 'PENDING' || phase === 'VERIFYING') && (
              <div className="text-center py-4" data-testid="verifying-state">
                <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#9EFF00] bg-[#9EFF00]/10">
                  <Loader size={30} className="text-[#9EFF00] animate-spin" aria-hidden="true" />
                </div>
                <div className="font-sans text-xs font-semibold tracking-wide text-[#9EFF00]">
                  {phase === 'VERIFYING' ? 'Verifying Payment' : 'Payment Pending'}
                </div>
                <h1 className="mt-2 font-heading text-2xl sm:text-3xl font-bold text-white">
                  {phase === 'VERIFYING' ? 'Verifying Your Payment…' : 'Awaiting Payment Verification'}
                </h1>
                <p className="mt-3 text-sm sm:text-base text-white/70 max-w-md mx-auto leading-relaxed">
                  Booking confirmation is only unlocked after server-side payment verification.
                  This page refreshes automatically every 3 seconds.
                </p>

                {bookings.length > 0 && (
                  <div className="mt-6 text-left rounded-xl border border-white/10 bg-black p-4 space-y-1 text-sm">
                    <DetailRow label="Booking ID" value={resolvedBookingId} highlight figure />
                    <DetailRow label="Booking Status" value={bookingStatusLabel} />
                    <DetailRow label="Payment Status" value={paymentStatusLabel} />
                    <DetailRow label="Customer Name" value={primary.customer_name || '-'} />
                    <DetailRow label="Booking Date" value={bookingDatesText} figure />
                    <DetailRow label="Selected Time Slot" value={slotLabels || '-'} figure />
                    <DetailRow label="Total Amount" value={`₹${totalAmount}`} figure />
                    <DetailRow label="Amount Paid" value={`₹${totalPaid}`} figure />
                    <DetailRow label="Remaining Balance" value={`₹${balanceAmount}`} figure />
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={pollStatus}
                    disabled={refreshing}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 font-heading text-xs sm:text-sm font-semibold text-white hover:border-[#9EFF00] hover:text-[#9EFF00] disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                    <span>{refreshing ? 'Checking…' : 'Refresh Status'}</span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'CONFIRMED' && (
              <div data-testid="confirmed-state">
                {/* Header */}
                <div className="text-center border-b border-white/10 pb-5">
                  <motion.div
                    initial={prefersReducedMotion ? false : { scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.35 }}
                    className="mb-3 inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#9EFF00] bg-[#9EFF00]/15 shadow-[0_0_24px_rgba(158,255,0,0.2)]"
                  >
                    <CheckCircle size={28} className="text-[#9EFF00]" aria-hidden="true" />
                  </motion.div>

                  <div className="font-sans text-xs font-semibold tracking-wide text-[#9EFF00]">
                    Verified Reservation
                  </div>
                  <h1 className="mt-1.5 font-heading text-xl sm:text-2xl font-bold tracking-tight text-white">
                    BOOKING CONFIRMED
                  </h1>

                  <div className="mt-3 inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-black px-3.5 py-2">
                    <span className="font-sans text-xs font-medium text-white/60">
                      Booking ID
                    </span>
                    <span
                      data-testid="confirmed-booking-id"
                      className="font-heading text-sm sm:text-base font-bold tabular-nums tracking-wide text-[#9EFF00] break-all"
                    >
                      {resolvedBookingId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      aria-label="Copy Booking ID"
                      className="no-print inline-flex h-7 w-7 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-[#9EFF00]"
                    >
                      {copied ? <Check size={14} className="text-[#9EFF00]" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>

                {/* Core Booking Details */}
                <div className="mt-4 rounded-xl border border-white/10 bg-black/70 px-4 py-1 text-sm">
                  <DetailRow
                    label="Booking ID"
                    value={resolvedBookingId}
                    highlight
                    figure
                    testId="detail-booking-id"
                  />
                  <DetailRow
                    label="Customer Name"
                    value={primary.customer_name || '-'}
                    testId="detail-customer-name"
                  />
                  <DetailRow
                    label={bookings.length > 1 ? 'Booking Dates' : 'Booking Date'}
                    value={bookingDatesText}
                    figure
                    testId="detail-booking-date"
                  />
                  <DetailRow
                    label="Selected Time Slot"
                    value={slotLabels || '-'}
                    figure
                    testId="detail-time-slot"
                  />
                  <DetailRow
                    label="Payment Method"
                    value={paymentMethodLabel}
                    testId="detail-payment-method"
                  />
                </div>

                {/* Financial Summary */}
                <div className="mt-4 rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/[0.06] p-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-white/75 font-medium">Total Amount</span>
                    <span
                      data-testid="detail-total-amount"
                      className="font-heading text-base font-bold tabular-nums text-white"
                    >
                      ₹{totalAmount}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="text-white/95 font-medium block">Amount Paid</span>
                      {onlinePaid > 0 && venuePaid > 0 && (
                        <span className="text-xs text-white/60 tabular-nums">
                          Online ₹{onlinePaid} + Venue ₹{venuePaid}
                        </span>
                      )}
                    </div>
                    <span
                      data-testid="detail-amount-paid"
                      className="font-heading text-xl font-bold tabular-nums text-[#9EFF00]"
                    >
                      ₹{totalPaid}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-2.5">
                    <span className="text-white/80 font-medium">
                      Remaining Balance{balanceAmount > 0 ? ' (At Venue)' : ''}
                    </span>
                    <span
                      data-testid="detail-remaining-balance"
                      className="font-heading text-base font-bold tabular-nums text-white"
                    >
                      ₹{balanceAmount}
                    </span>
                  </div>
                </div>

                {/* Payment Gateway / Ledger References when available */}
                {(primary.payment_id || primary.payment_order_id || primary.utr_number) && (
                  <div className="mt-4 rounded-xl border border-white/10 bg-black/50 px-4 py-1 text-xs sm:text-sm">
                    {primary.payment_id && (
                      <DetailRow label="Razorpay Payment ID" value={primary.payment_id} mono />
                    )}
                    {primary.payment_order_id && (
                      <DetailRow label="Razorpay Order ID" value={primary.payment_order_id} mono />
                    )}
                    {primary.utr_number && (
                      <DetailRow label="Transaction / UTR Ref" value={primary.utr_number} mono />
                    )}
                  </div>
                )}

                {/* Primary Receipt Actions */}
                <div className="no-print mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleDownloadPdfReceipt}
                    data-testid="download-receipt-btn"
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-3 font-heading text-xs sm:text-sm font-semibold text-black shadow-[0_0_20px_rgba(158,255,0,0.22)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>Download Booking Receipt</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    data-testid="share-whatsapp-btn"
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[#9EFF00]/60 bg-[#9EFF00]/10 px-5 py-3 font-heading text-xs sm:text-sm font-semibold text-[#9EFF00] transition-colors hover:bg-[#9EFF00]/20"
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    <span>Share Receipt on WhatsApp</span>
                  </button>
                </div>

                {pdfNotice && (
                  <p
                    role="status"
                    data-testid="pdf-download-status"
                    className="no-print mt-2.5 text-center text-xs sm:text-sm font-medium text-[#9EFF00]"
                  >
                    {pdfNotice}
                  </p>
                )}

                <p className="no-print mt-3 text-xs text-white/60 text-center leading-relaxed">
                  PDF receipt downloads directly to your device. WhatsApp sharing opens with your booking
                  summary prefilled so you can review and send manually.
                </p>

                <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                  <button
                    type="button"
                    onClick={handlePrintReceipt}
                    data-testid="print-receipt-btn"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 font-heading text-xs font-semibold text-white/80 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    <Printer size={13} aria-hidden="true" />
                    <span>Print View</span>
                  </button>

                  <Link
                    to="/"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 font-heading text-xs font-semibold text-white/85 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    <Home size={13} aria-hidden="true" />
                    <span>Return to Home</span>
                  </Link>
                </div>

                <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-white/50 font-sans">
                  <ShieldCheck size={13} className="text-[#9EFF00]" aria-hidden="true" />
                  <span>Verified by Apex Sports Arena</span>
                </div>
              </div>
            )}

            {phase === 'FAILED' && (
              <div className="text-center py-6" data-testid="failed-state">
                <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-red-500/60 bg-red-500/10">
                  <XCircle size={32} className="text-red-400" aria-hidden="true" />
                </div>
                <div className="font-sans text-xs font-semibold tracking-wide text-red-400">
                  Payment Failed
                </div>
                <h1 className="mt-2 font-heading text-2xl font-bold text-white">
                  Booking Not Confirmed
                </h1>
                <p className="mt-3 text-sm sm:text-base text-white/75 max-w-md mx-auto leading-relaxed">
                  {errorMsg ||
                    statusData?.payment_failure_reason ||
                    'Your payment could not be verified or failed. Reserved slots were released and no duplicate booking was created.'}
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    data-testid="retry-booking-btn"
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-heading text-sm font-semibold text-black"
                  >
                    Try Booking Again
                  </button>
                  <button
                    type="button"
                    onClick={pollStatus}
                    disabled={refreshing}
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full border border-white/25 px-6 py-3 font-heading text-sm font-semibold text-white hover:border-[#9EFF00]"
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
                <div className="font-sans text-xs font-semibold tracking-wide text-amber-400">
                  Payment Expired
                </div>
                <h1 className="mt-2 font-heading text-2xl font-bold text-white">
                  Reservation Timed Out
                </h1>
                <p className="mt-3 text-sm sm:text-base text-white/75 max-w-md mx-auto leading-relaxed">
                  Payment was not completed before the reservation hold expired. The slot has been released.
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-heading text-sm font-semibold text-black"
                  >
                    Select Slots Again
                  </button>
                  <Link
                    to="/"
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-white/25 px-6 py-3 font-heading text-sm font-semibold text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}

            {phase === 'CANCELLED' && (
              <div className="text-center py-6" data-testid="cancelled-state">
                <XCircle size={32} className="mx-auto text-white/55 mb-4" aria-hidden="true" />
                <h1 className="font-heading text-2xl font-bold text-white">Booking Cancelled</h1>
                <p className="mt-3 text-sm sm:text-base text-white/70 max-w-md mx-auto leading-relaxed">
                  This reservation was cancelled and its slots were released.
                </p>
                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/book')}
                    className="min-h-[48px] w-full sm:w-auto rounded-full bg-[#9EFF00] px-7 py-3 font-heading text-sm font-semibold text-black"
                  >
                    Book a Slot
                  </button>
                  <Link
                    to="/"
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-white/25 px-6 py-3 font-heading text-sm font-semibold text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}

            {phase === 'CONFLICT' && (
              <div className="text-center py-6" data-testid="conflict-state">
                <AlertTriangle size={36} className="mx-auto text-amber-400 mb-4" aria-hidden="true" />
                <h1 className="font-heading text-2xl font-bold text-white">
                  Slot Taken After Expiry
                </h1>
                <p className="mt-3 text-sm sm:text-base text-white/75 max-w-md mx-auto leading-relaxed">
                  Your payment ({primary.payment_id}) settled after the hold expired and another customer
                  booked this slot. Contact +91 93619 32501 with Booking ID{' '}
                  <span className="font-heading font-semibold text-[#9EFF00]">{resolvedBookingId}</span> for an immediate refund or reschedule.
                </p>
                <div className="mt-6 flex justify-center">
                  <a
                    href="tel:+919361932501"
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-full bg-[#9EFF00] px-6 py-2.5 font-heading text-sm font-semibold text-black"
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
                <h1 className="font-heading text-xl font-bold text-white">
                  Unable to Load Booking
                </h1>
                <p className="mt-3 text-sm text-red-300">{errorMsg}</p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={pollStatus}
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-full bg-[#9EFF00] px-6 py-2.5 font-heading text-sm font-semibold text-black"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                  <Link
                    to="/"
                    className="min-h-[46px] inline-flex items-center rounded-full border border-white/25 px-6 py-2.5 font-heading text-sm font-semibold text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>
            )}
          </motion.div>

          {/* Venue Helpdesk */}
          <div className="no-print mt-4 rounded-2xl border border-white/10 bg-[#080808] p-4">
            <div className="font-heading text-xs font-semibold text-[#9EFF00] mb-2">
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
              <a
                href="https://maps.app.goo.gl/XNDL1EtN2WNawEwu5"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="confirmation-directions-link"
                className="flex items-center gap-2.5 min-h-[44px] text-white/80 hover:text-[#9EFF00]"
              >
                <MapPin size={16} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                <span>Maragatham St, Guduvancheri · Directions</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

function DetailRow({ label, value, highlight, mono, figure, testId }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-white/10 last:border-b-0 py-2.5">
      <span className="font-sans text-xs sm:text-sm font-medium text-white/60">
        {label}
      </span>
      <span
        data-testid={testId}
        className={`text-right break-words ${
          mono
            ? 'font-mono text-xs sm:text-sm'
            : figure
            ? 'font-heading text-sm sm:text-base font-bold tabular-nums'
            : 'font-sans text-sm font-semibold'
        } ${highlight ? 'text-[#9EFF00]' : 'text-white'}`}
      >
        {value}
      </span>
    </div>
  );
}

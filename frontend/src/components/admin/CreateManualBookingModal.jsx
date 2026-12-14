import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  X,
  PlusCircle,
  Calendar,
  User,
  Phone,
  Banknote,
  Smartphone,
  CreditCard,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Printer,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { API } from '@/lib/api';
import { useAdminOperationLock } from '@/hooks/useAdminPwa';
import { formatINR } from './AdminLayout';

function todayIST() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const SOURCES = [
  { id: 'WALK_IN', label: 'Walk-In' },
  { id: 'PHONE', label: 'Phone Call' },
  { id: 'ADMIN_MANUAL', label: 'Admin Desk' },
];

const METHODS = [
  { id: 'CASH', label: 'Cash', icon: Banknote },
  { id: 'UPI', label: 'UPI', icon: Smartphone },
  { id: 'CARD', label: 'Card', icon: CreditCard },
  { id: 'OTHER', label: 'Other', icon: Wallet },
];

export default function CreateManualBookingModal({ defaultDate, onClose, onCreated }) {
  const minDate = todayIST();
  const [date, setDate] = useState(defaultDate && defaultDate >= minDate ? defaultDate : minDate);
  const [availability, setAvailability] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [slotFilter, setSlotFilter] = useState('all');
  const [selectedSlotIds, setSelectedSlotIds] = useState([]);

  const [bookingSource, setBookingSource] = useState('WALK_IN');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [paymentMode, setPaymentMode] = useState('FULL'); // FULL | PARTIAL | PENDING
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [transactionRef, setTransactionRef] = useState('');

  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  useAdminOperationLock(submitting);
  const [receipt, setReceipt] = useState(null);

  const idempotencyKey = useMemo(
    () => `mb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, selectedSlotIds.join(','), paymentAmount, paymentMethod]
  );

  const fetchAvailability = useCallback(async (targetDate) => {
    setLoadingSlots(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/manual-bookings/availability`, {
        params: { date: targetDate },
        withCredentials: true,
      });
      setAvailability(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load slot availability.');
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    setSelectedSlotIds([]);
    fetchAvailability(date);
  }, [date, fetchAvailability]);

  const slots = useMemo(() => availability?.slots || [], [availability]);
  const selectedSlots = useMemo(
    () => slots.filter((s) => selectedSlotIds.includes(s.slot_id)),
    [slots, selectedSlotIds]
  );
  const totalAmount = useMemo(
    () => selectedSlots.reduce((sum, s) => sum + Number(s.price || 0), 0),
    [selectedSlots]
  );

  useEffect(() => {
    if (paymentMode === 'FULL') {
      setPaymentAmount(totalAmount > 0 ? String(totalAmount) : '0');
    } else if (paymentMode === 'PENDING') {
      setPaymentAmount('0');
    } else if (paymentMode === 'PARTIAL') {
      const suggested = Math.round((totalAmount * 30) / 100);
      setPaymentAmount(totalAmount > 0 ? String(suggested) : '0');
    }
  }, [paymentMode, totalAmount]);

  const toggleSlot = (slot) => {
    if (slot.status !== 'AVAILABLE') return;
    setSelectedSlotIds((prev) =>
      prev.includes(slot.slot_id)
        ? prev.filter((id) => id !== slot.slot_id)
        : [...prev, slot.slot_id]
    );
  };

  const numericPaid = Number(paymentAmount || 0);
  const remainingAmount = Math.max(0, totalAmount - (Number.isFinite(numericPaid) ? numericPaid : 0));
  const derivedStatus =
    totalAmount === 0
      ? 'PENDING'
      : numericPaid >= totalAmount
      ? 'PAID'
      : numericPaid > 0
      ? 'PARTIALLY_PAID'
      : 'PENDING';

  const visibleSlots = slots.filter((s) => slotFilter === 'all' || s.type === slotFilter);

  const validateDraft = () => {
    if (!navigator.onLine) {
      setError('You are offline. Live connection required to create bookings and collect payments.');
      return false;
    }
    if (!selectedSlotIds.length) {
      setError('Select at least one available slot.');
      return false;
    }
    if (customerName.trim().length < 2) {
      setError('Enter customer name (at least 2 characters).');
      return false;
    }
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Enter a valid 10-digit customer mobile number.');
      return false;
    }
    if (!Number.isFinite(numericPaid) || numericPaid < 0 || !Number.isInteger(numericPaid)) {
      setError('Enter a valid non-negative whole rupee payment amount.');
      return false;
    }
    if (numericPaid > totalAmount) {
      setError(`Payment amount cannot exceed total booking amount (${formatINR(totalAmount)}).`);
      return false;
    }
    return true;
  };

  const handleReviewClick = (e) => {
    e.preventDefault();
    setError('');
    if (!validateDraft()) return;
    setConfirmStep(true);
  };

  const handleCommitBooking = async () => {
    setError('');
    if (!validateDraft()) return;
    setSubmitting(true);
    try {
      const res = await axios.post(
        `${API}/admin/manual-bookings`,
        {
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          booking_date: date,
          slot_ids: selectedSlotIds,
          booking_source: bookingSource,
          payment_method: paymentMethod,
          payment_amount: numericPaid,
          transaction_ref: transactionRef.trim(),
          notes: notes.trim(),
          idempotency_key: idempotencyKey,
        },
        { withCredentials: true }
      );
      setReceipt(res.data);
      if (onCreated) onCreated(res.data);
    } catch (err) {
      setConfirmStep(false);
      setError(err.response?.data?.detail || 'Failed to create manual booking.');
      fetchAvailability(date);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = () => {
    if (!receipt?.booking) return;
    const b = receipt.booking;
    const p = receipt.payment_record;
    const lines = [
      'APEX SPORTS ARENA — MANUAL BOOKING RECEIPT',
      '==========================================',
      `Booking ID       : ${b.booking_id}`,
      `Source           : ${b.booking_source}`,
      `Customer         : ${b.customer_name}`,
      `Mobile           : ${b.customer_phone}`,
      `Date             : ${b.booking_date}`,
      `Slots            : ${(b.slots || []).map((s) => s.time).join(', ')}`,
      `Total Amount     : ₹${b.total_amount}`,
      `Amount Collected : ₹${b.venue_amount_collected || 0}`,
      `Payment Method   : ${p?.method || b.last_collection_method || 'NONE (PENDING)'}`,
      p?.transaction_ref ? `Transaction Ref  : ${p.transaction_ref}` : '',
      `Remaining Balance: ₹${b.remaining_balance ?? b.remaining_amount ?? 0}`,
      `Payment Status   : ${b.settlement_status}`,
      `Collected By     : ${b.created_by_name || b.last_collected_by_name || 'Staff'} (${b.created_by_role || ''})`,
      `Timestamp        : ${new Date(b.created_at).toLocaleString('en-IN')}`,
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Apex-Manual-Receipt-${b.booking_id}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-sm overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Manual Booking"
        className="w-full sm:max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/15 bg-[#0b0b0b] p-4 sm:p-6 shadow-2xl"
        data-testid="create-manual-booking-modal"
      >
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-white/10">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#9EFF00] font-semibold">
              <PlusCircle className="w-3.5 h-3.5" />
              Admin Walk-In / Offline Booking
            </div>
            <h2
              className="text-lg font-black text-white mt-0.5"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              {receipt ? 'Booking Receipt' : 'Create Manual Booking'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt?.booking ? (
          <div className="space-y-4" data-testid="manual-booking-receipt">
            <div className="rounded-2xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#9EFF00] shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-black text-white">
                  Booking Confirmed · {receipt.booking.booking_id}
                </div>
                <p className="text-xs text-white/75 mt-0.5">
                  Slot(s) locked immediately in live availability. Customer cannot be double-booked.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/70 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Customer</span>
                <span className="font-semibold text-white">{receipt.booking.customer_name}</span>
                <span className="block text-white/60">{receipt.booking.customer_phone}</span>
              </div>
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Date & Source</span>
                <span className="font-semibold text-white">{receipt.booking.booking_date}</span>
                <span className="block text-[#9EFF00] text-[11px]">{receipt.booking.booking_source}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-white/45 block text-[10px] uppercase">Slot Timings</span>
                <span className="font-semibold text-white">
                  {(receipt.booking.slots || []).map((s) => s.time).join(', ')}
                </span>
              </div>
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Total Amount</span>
                <span className="font-bold text-white">{formatINR(receipt.booking.total_amount)}</span>
              </div>
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Collected Now</span>
                <span className="font-bold text-emerald-400">
                  {formatINR(receipt.booking.venue_amount_collected || 0)}
                  {receipt.payment_record?.method ? ` (${receipt.payment_record.method})` : ''}
                </span>
              </div>
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Remaining Balance</span>
                <span className="font-black text-[#9EFF00]">
                  {formatINR(receipt.booking.remaining_balance ?? 0)}
                </span>
              </div>
              <div>
                <span className="text-white/45 block text-[10px] uppercase">Handled / Collected By</span>
                <span className="font-semibold text-white">
                  {receipt.booking.created_by_name || 'Admin'} ({receipt.booking.created_by_role || 'STAFF'})
                </span>
              </div>
              {receipt.payment_record?.transaction_ref && (
                <div className="sm:col-span-2">
                  <span className="text-white/45 block text-[10px] uppercase">Transaction Ref / UTR</span>
                  <span className="font-mono text-white">{receipt.payment_record.transaction_ref}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white hover:border-[#9EFF00]"
              >
                <Printer className="w-4 h-4" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold text-white hover:border-[#9EFF00]"
              >
                <Download className="w-4 h-4" />
                Download Receipt
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto min-h-[44px] rounded-xl bg-[#9EFF00] text-black px-6 text-xs font-black uppercase tracking-wider"
              >
                Done
              </button>
            </div>
          </div>
        ) : confirmStep ? (
          <div className="space-y-4" data-testid="manual-booking-confirm-step">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="rounded-2xl border border-[#9EFF00]/30 bg-black/70 p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-[#9EFF00] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                Confirm Manual Booking Details
              </div>
              <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3">
                <div>
                  <span className="text-white/45 block text-[10px]">Customer</span>
                  <span className="font-semibold text-white">{customerName.trim()}</span>
                  <span className="block text-white/60">{customerPhone.trim()}</span>
                </div>
                <div>
                  <span className="text-white/45 block text-[10px]">Date & Source</span>
                  <span className="font-semibold text-white">{date}</span>
                  <span className="block text-white/60">{bookingSource}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-white/45 block text-[10px]">Slots ({selectedSlots.length})</span>
                  <span className="font-semibold text-white">
                    {selectedSlots.map((s) => s.time).join(', ')}
                  </span>
                </div>
                <div>
                  <span className="text-white/45 block text-[10px]">Total Amount</span>
                  <span className="text-sm font-bold text-white">{formatINR(totalAmount)}</span>
                </div>
                <div>
                  <span className="text-white/45 block text-[10px]">Collecting Now</span>
                  <span className="text-sm font-black text-emerald-400">
                    {formatINR(numericPaid)}{numericPaid > 0 ? ` (${paymentMethod})` : ' (None)'}
                  </span>
                </div>
                <div>
                  <span className="text-white/45 block text-[10px]">Remaining Balance</span>
                  <span className="text-sm font-bold text-[#9EFF00]">{formatINR(remainingAmount)}</span>
                </div>
                <div>
                  <span className="text-white/45 block text-[10px]">Payment Status</span>
                  <span className="font-bold text-white">{derivedStatus}</span>
                </div>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmStep(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/75 hover:text-white"
              >
                Edit Details
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCommitBooking}
                data-testid="confirm-manual-booking-submit-btn"
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black px-4 text-xs font-black uppercase tracking-wider hover:bg-[#b8ff47] disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {submitting ? 'Booking...' : `Confirm Booking (${formatINR(numericPaid)})`}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReviewClick} className="space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Date & Source Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#9EFF00]" />
                  Booking Date
                </label>
                <input
                  type="date"
                  min={minDate}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  data-testid="manual-booking-date"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white focus:outline-none focus:border-[#9EFF00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  Booking Channel
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {SOURCES.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setBookingSource(src.id)}
                      className={`min-h-[44px] rounded-xl border text-[11px] font-semibold transition-colors ${
                        bookingSource === src.id
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                          : 'border-white/15 bg-black text-white/70 hover:border-white/30'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Available Slots */}
            <div className="rounded-2xl border border-white/10 bg-black/50 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Select Slots ({availability?.available_count ?? 0} available
                  {availability?.is_weekend ? ' · Weekend Rates' : ' · Weekday Rates'})
                </span>
                <div className="flex gap-1.5">
                  {['all', 'morning', 'night'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSlotFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] capitalize ${
                        slotFilter === f
                          ? 'bg-[#9EFF00] text-black font-bold'
                          : 'bg-white/5 text-white/65 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {loadingSlots ? (
                <div className="py-6 text-center text-xs text-white/45">Loading live slots...</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                  {visibleSlots.map((slot) => {
                    const isAvail = slot.status === 'AVAILABLE';
                    const selected = selectedSlotIds.includes(slot.slot_id);
                    return (
                      <button
                        key={slot.slot_id}
                        type="button"
                        disabled={!isAvail}
                        onClick={() => toggleSlot(slot)}
                        data-testid={`manual-slot-${slot.slot_id}`}
                        className={`text-left rounded-xl border p-2.5 min-h-[54px] transition-all ${
                          selected
                            ? 'border-[#9EFF00] bg-[#9EFF00]/15 ring-1 ring-[#9EFF00]'
                            : isAvail
                            ? 'border-emerald-500/30 bg-emerald-500/[0.06] hover:border-[#9EFF00]/60'
                            : 'border-white/10 bg-white/[0.03] opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-white leading-tight">{slot.time}</span>
                          <span className="text-[11px] font-black text-[#9EFF00]">₹{slot.price}</span>
                        </div>
                        <div className="text-[10px] uppercase tracking-wider mt-1 text-white/55">
                          {selected ? 'SELECTED' : slot.status.replace('_', ' ')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customer Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#9EFF00]" />
                  Customer Name
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Player full name"
                  data-testid="manual-customer-name"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#9EFF00]" />
                  Customer Mobile
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit WhatsApp / mobile"
                  data-testid="manual-customer-phone"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
                />
              </div>
            </div>

            {/* Offline Payment Section */}
            <div className="rounded-2xl border border-white/10 bg-black/50 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-white/45 block">
                    Server Booking Total
                  </span>
                  <span className="text-lg font-black text-[#9EFF00]" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                    {formatINR(totalAmount)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'FULL', label: 'Full Payment' },
                    { id: 'PARTIAL', label: 'Partial Advance' },
                    { id: 'PENDING', label: 'Pay Later (₹0)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMode(opt.id)}
                      data-testid={`manual-pay-mode-${opt.id}`}
                      className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-semibold ${
                        paymentMode === opt.id
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                          : 'border-white/15 bg-black text-white/70 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1">
                    Amount Received Now (₹)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={totalAmount}
                    step="1"
                    value={paymentAmount}
                    onChange={(e) => {
                      setPaymentMode('CUSTOM');
                      setPaymentAmount(e.target.value);
                    }}
                    data-testid="manual-payment-amount"
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3 text-sm font-bold text-white focus:outline-none focus:border-[#9EFF00]"
                  />
                </div>
                <div className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase text-white/45 block">Remaining Balance</span>
                    <span className="text-sm font-black text-white">{formatINR(remainingAmount)}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-white/15 bg-white/5 text-[#9EFF00]">
                    {derivedStatus}
                  </span>
                </div>
              </div>

              {numericPaid > 0 && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-white/75 mb-1.5">
                      Offline Collection Method
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {METHODS.map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id)}
                            data-testid={`manual-method-${m.id}`}
                            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold ${
                              paymentMethod === m.id
                                ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                                : 'border-white/15 bg-black text-white/70 hover:text-white'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {paymentMethod !== 'CASH' && (
                    <div>
                      <label className="block text-xs font-medium text-white/75 mb-1">
                        {paymentMethod === 'UPI' ? 'UPI Transaction Ref / UTR (Optional)' : 'Transaction Reference (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={transactionRef}
                        onChange={(e) => setTransactionRef(e.target.value)}
                        placeholder={paymentMethod === 'UPI' ? 'e.g., 432189001234' : 'POS slip / reference'}
                        data-testid="manual-tx-ref"
                        className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-white/75 mb-1">
                Internal Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Corporate team booking / pay cash on arrival"
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[44px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/70 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedSlotIds.length || !navigator.onLine}
                data-testid="review-manual-booking-btn"
                className="flex-1 min-h-[44px] rounded-xl bg-[#9EFF00] text-black px-4 text-xs font-black uppercase tracking-wider hover:bg-[#b8ff47] disabled:opacity-45"
              >
                Review &amp; Confirm Booking
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  X,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  Banknote,
  Smartphone,
  CreditCard,
} from 'lucide-react';
import { API } from '@/lib/api';
import { useAdminOperationLock } from '@/hooks/useAdminPwa';
import { formatINR } from './AdminLayout';

const PRIMARY_METHODS = [
  { id: 'CASH', label: 'Cash', icon: Banknote },
  { id: 'UPI', label: 'UPI', icon: Smartphone },
];

const SECONDARY_METHODS = [
  { id: 'CARD', label: 'Card / POS', icon: CreditCard },
  { id: 'OTHER', label: 'Other', icon: Wallet },
];

export default function CollectBalanceModal({ booking, onClose, onSuccess }) {
  const [liveBooking, setLiveBooking] = useState(booking);
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const remaining = Number(
    liveBooking?.remaining_balance ??
      liveBooking?.remaining_amount ??
      Math.max(
        0,
        Number(liveBooking?.total_amount || 0) - Number(liveBooking?.amount_paid_total || 0)
      )
  );

  const [amount, setAmount] = useState(remaining > 0 ? String(remaining) : '');
  const [method, setMethod] = useState('CASH');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [collectionSeq, setCollectionSeq] = useState(0);
  const [receiptResult, setReceiptResult] = useState(null);
  useAdminOperationLock(submitting);

  const idempotencyKey = useMemo(
    () =>
      `col_${booking?.booking_id || 'x'}_${collectionSeq}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}`,
    [booking?.booking_id, collectionSeq]
  );

  const loadBookingDetails = useCallback(async () => {
    if (!booking?.booking_id) return;
    setLoadingHistory(true);
    try {
      const res = await axios.get(`${API}/admin/bookings/${booking.booking_id}/details`, {
        withCredentials: true,
      });
      if (res.data?.booking) {
        setLiveBooking(res.data.booking);
        const rem = Number(res.data.booking.remaining_balance ?? 0);
        setAmount(rem > 0 ? String(rem) : '');
      }
      if (Array.isArray(res.data?.payment_history)) {
        setHistory(res.data.payment_history);
      }
    } catch {
      // Fall back silently to passed booking prop if details request fails
    } finally {
      setLoadingHistory(false);
    }
  }, [booking?.booking_id]);

  useEffect(() => {
    setLiveBooking(booking);
    setReceiptResult(null);
    loadBookingDetails();
  }, [booking, loadBookingDetails]);

  if (!booking) return null;

  const slotLabel =
    (liveBooking?.slots || []).map((s) => s.time).filter(Boolean).join(', ') ||
    (liveBooking?.slot_names || []).filter(Boolean).join(', ') ||
    'Slot assigned';

  const numericAmount = Number(amount);
  const isValidAmount =
    Number.isInteger(numericAmount) && numericAmount > 0 && numericAmount <= remaining;
  const newRemaining = Math.max(
    0,
    remaining - (Number.isFinite(numericAmount) ? numericAmount : 0)
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!navigator.onLine) {
      setError('You are offline. A live connection is required to record venue payments.');
      return;
    }
    if (!Number.isInteger(numericAmount) || numericAmount <= 0 || numericAmount > remaining) {
      setError(`Enter a valid whole rupee amount between ₹1 and ${formatINR(remaining)}.`);
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await axios.post(
        `${API}/admin/bookings/${liveBooking.booking_id}/collect-balance`,
        {
          amount: numericAmount,
          method,
          transaction_ref: method === 'CASH' ? '' : transactionRef.trim(),
          notes: notes.trim(),
          idempotency_key: idempotencyKey,
        },
        { withCredentials: true }
      );
      const updatedBooking = res.data?.booking || liveBooking;
      const recordedTx = res.data?.payment_record;
      setLiveBooking(updatedBooking);
      setReceiptResult({
        amount: recordedTx?.amount ?? numericAmount,
        method: recordedTx?.method ?? method,
        transactionRef: recordedTx?.transaction_ref || '',
        onlinePaid: updatedBooking.online_amount_paid ?? 0,
        venuePaid: updatedBooking.venue_amount_collected ?? 0,
        totalPaid: updatedBooking.amount_paid_total ?? updatedBooking.total_amount,
        remaining: updatedBooking.remaining_balance ?? 0,
        settlementStatus: updatedBooking.settlement_status || 'PAID',
        duplicateIgnored: Boolean(res.data?.duplicate_ignored),
      });
      await loadBookingDetails();
      if (onSuccess) onSuccess(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to record balance collection.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartAnotherPartial = () => {
    setReceiptResult(null);
    setTransactionRef('');
    setNotes('');
    setError('');
    setCollectionSeq((s) => s + 1);
    const rem = Number(liveBooking?.remaining_balance ?? 0);
    setAmount(rem > 0 ? String(rem) : '');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Collect Remaining Balance"
        data-testid="collect-balance-modal"
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/15 bg-[#0d0d0d] p-4 sm:p-6 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 mb-4 border-b border-white/10">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9EFF00]">
              <Wallet className="w-3.5 h-3.5" />
              Collect Remaining Balance
            </div>
            <h2 className="font-heading text-xl font-bold tabular-nums text-white mt-1 truncate">
              {liveBooking.booking_id}
            </h2>
            <p className="text-sm text-white/80 mt-0.5 truncate font-medium">
              {liveBooking.customer_name}
            </p>
            <p className="text-xs text-white/60 mt-0.5">
              {liveBooking.booking_date} · {slotLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close collect modal"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-white/60 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial Breakdown Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-black/65 border border-white/10 p-3 mb-4 text-center">
          <div>
            <div className="text-[11px] font-medium text-white/55">Total</div>
            <div className="font-heading text-sm sm:text-base font-bold tabular-nums text-white">
              {formatINR(liveBooking.total_amount)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-white/55">Online Advance</div>
            <div className="font-heading text-sm sm:text-base font-bold tabular-nums text-emerald-400">
              {formatINR(liveBooking.online_amount_paid ?? 0)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-white/55">Venue Paid</div>
            <div className="font-heading text-sm sm:text-base font-bold tabular-nums text-sky-400">
              {formatINR(liveBooking.venue_amount_collected ?? 0)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[#9EFF00]/85">Remaining Due</div>
            <div
              data-testid="modal-remaining-balance"
              className="font-heading text-sm sm:text-base font-bold tabular-nums text-[#9EFF00]"
            >
              {formatINR(remaining)}
            </div>
          </div>
        </div>

        {/* Success Receipt State */}
        {receiptResult ? (
          <div className="space-y-4" data-testid="collect-success-view">
            <div className="rounded-2xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-4 space-y-3">
              <div className="flex items-center gap-2 text-[#9EFF00] font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>
                  {receiptResult.duplicateIgnored
                    ? 'Collection Already Recorded (Idempotent)'
                    : `Collected ${formatINR(receiptResult.amount)} via ${receiptResult.method}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-black/50 rounded-xl p-3 border border-white/10">
                <div className="text-white/60">Online payment:</div>
                <div className="text-right font-semibold text-emerald-400">
                  {formatINR(receiptResult.onlinePaid)}
                </div>
                <div className="text-white/60">Venue collection:</div>
                <div className="text-right font-semibold text-sky-400">
                  {formatINR(receiptResult.venuePaid)}
                </div>
                <div className="text-white/60">Total paid:</div>
                <div className="text-right font-bold text-white">
                  {formatINR(receiptResult.totalPaid)}
                </div>
                <div className="text-white/60">Remaining:</div>
                <div className="text-right font-black text-[#9EFF00]">
                  {formatINR(receiptResult.remaining)}
                </div>
                <div className="text-white/60">Payment status:</div>
                <div className="text-right font-bold text-white">
                  {receiptResult.settlementStatus}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              {receiptResult.remaining > 0 && (
                <button
                  type="button"
                  onClick={handleStartAnotherPartial}
                  data-testid="collect-another-btn"
                  className="flex-1 min-h-[44px] rounded-xl border border-[#9EFF00]/50 bg-[#9EFF00]/10 px-4 text-xs font-bold text-[#9EFF00] hover:bg-[#9EFF00]/20"
                >
                  Collect Remaining ({formatINR(receiptResult.remaining)})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                data-testid="collect-done-btn"
                className="flex-1 min-h-[44px] rounded-xl bg-[#9EFF00] text-black px-4 text-sm font-semibold hover:bg-[#b6ff47]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                data-testid="collect-error-alert"
                className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {remaining <= 0 ? (
              <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 p-3.5 text-xs text-[#9EFF00] text-center font-semibold">
                This booking is already fully paid (Remaining balance: ₹0).
              </div>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="collect-amount-input"
                      className="text-xs font-medium text-white/80"
                    >
                      Amount Being Collected (₹)
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmount(String(remaining))}
                      className="text-[11px] font-semibold text-[#9EFF00] hover:underline"
                    >
                      Fill Full Balance ({formatINR(remaining)})
                    </button>
                  </div>
                  <input
                    id="collect-amount-input"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max={remaining}
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    data-testid="collect-amount-input"
                    className="w-full min-h-[46px] rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-base font-bold text-white focus:outline-none focus:border-[#9EFF00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-white/80 mb-1.5">
                    Payment Method (Venue Collection)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {PRIMARY_METHODS.map((pm) => {
                      const Icon = pm.icon;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setMethod(pm.id)}
                          data-testid={`collect-method-${pm.id}`}
                          className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold transition-colors ${
                            method === pm.id
                              ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                              : 'border-white/15 bg-black text-white/75 hover:border-white/30'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    {SECONDARY_METHODS.map((pm) => {
                      const Icon = pm.icon;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setMethod(pm.id)}
                          data-testid={`collect-method-${pm.id}`}
                          className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                            method === pm.id
                              ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                              : 'border-white/10 bg-black/70 text-white/60 hover:border-white/25'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {method !== 'CASH' && (
                  <div>
                    <label
                      htmlFor="collect-tx-ref-input"
                      className="block text-xs font-medium text-white/80 mb-1.5"
                    >
                      {method === 'UPI'
                        ? 'UPI Transaction / UTR Reference (Optional)'
                        : 'Transaction Reference (Optional)'}
                    </label>
                    <input
                      id="collect-tx-ref-input"
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder={method === 'UPI' ? 'e.g., 432189001234' : 'POS slip / reference'}
                      data-testid="collect-tx-ref-input"
                      className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3.5 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="collect-notes-input"
                    className="block text-xs font-medium text-white/80 mb-1.5"
                  >
                    Collection Notes (Optional)
                  </label>
                  <input
                    id="collect-notes-input"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Paid at turf counter"
                    data-testid="collect-notes-input"
                    className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3.5 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
                  />
                </div>

                {isValidAmount && (
                  <div className="rounded-xl border border-[#9EFF00]/25 bg-[#9EFF00]/5 px-3.5 py-2.5 text-[11px] text-white/85 flex items-center justify-between">
                    <span>
                      Collecting {formatINR(numericAmount)} via <strong>{method}</strong>
                    </span>
                    <span className="font-bold text-[#9EFF00]">
                      New Remaining: {formatINR(newRemaining)} ({newRemaining === 0 ? 'PAID' : 'PARTIALLY_PAID'})
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="flex-1 min-h-[44px] rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/75 hover:text-white disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !isValidAmount || !navigator.onLine}
                    data-testid="confirm-collect-btn"
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black px-4 py-2.5 text-sm font-semibold hover:bg-[#b6ff47] disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    {submitting ? 'Recording...' : 'Confirm Collection'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Previous Collections History */}
        <div className="mt-5 pt-4 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-white/60">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#9EFF00]" />
              Previous Collections ({history.length})
            </span>
            {loadingHistory && <span className="text-[10px] text-white/40">Refreshing...</span>}
          </div>
          {history.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-black/45 p-3 text-[11px] text-white/45">
              No payment transactions loaded yet.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {history.map((tx) => (
                <div
                  key={tx.payment_record_id || tx.idempotency_key}
                  className="rounded-xl border border-white/10 bg-black/55 px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {tx.method} · {tx.payment_type}
                    </div>
                    <div className="text-[10px] text-white/50 truncate">
                      {tx.collected_by_name || 'System'}
                      {tx.transaction_ref || tx.razorpay_payment_id
                        ? ` · Ref: ${tx.transaction_ref || tx.razorpay_payment_id}`
                        : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-black text-[#9EFF00]">
                    {formatINR(tx.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

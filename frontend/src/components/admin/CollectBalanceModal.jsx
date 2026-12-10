import React, { useMemo, useState } from 'react';
import axios from 'axios';
import { X, Wallet, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { API } from '@/lib/api';
import { formatINR } from './AdminLayout';

const PAYMENT_METHODS = [
  { id: 'CASH', label: 'Cash' },
  { id: 'UPI', label: 'UPI (GPay / PhonePe)' },
  { id: 'CARD', label: 'Card / POS' },
  { id: 'OTHER', label: 'Other' },
];

export default function CollectBalanceModal({ booking, onClose, onSuccess }) {
  const remaining = Number(
    booking?.remaining_balance ??
      booking?.remaining_amount ??
      Math.max(0, Number(booking?.total_amount || 0) - Number(booking?.amount_paid_total || 0))
  );

  const [amount, setAmount] = useState(remaining > 0 ? String(remaining) : '');
  const [method, setMethod] = useState('CASH');
  const [notes, setNotes] = useState('');
  const [sendWhatsappReceipt, setSendWhatsappReceipt] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const idempotencyKey = useMemo(
    () => `col_${booking?.booking_id || 'x'}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    [booking?.booking_id]
  );

  if (!booking) return null;

  const numericAmount = Number(amount);
  const isValidAmount = Number.isFinite(numericAmount) && numericAmount > 0 && numericAmount <= remaining;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!navigator.onLine) {
      setError('You are offline. A live connection is required to record venue payments.');
      return;
    }
    if (!isValidAmount) {
      setError(`Enter a valid amount between ₹1 and ${formatINR(remaining)}.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await axios.post(
        `${API}/admin/bookings/${booking.booking_id}/collect-balance`,
        {
          amount: numericAmount,
          method,
          notes: notes.trim(),
          send_whatsapp_receipt: sendWhatsappReceipt,
          idempotency_key: idempotencyKey,
        },
        { withCredentials: true }
      );
      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to record balance collection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Collect Remaining Balance"
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d0d0d] p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-white/10">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#9EFF00] font-semibold">
              <Wallet className="w-3.5 h-3.5" />
              Venue Payment Collection
            </div>
            <h2
              className="text-lg font-black text-white mt-1"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              {booking.booking_id}
            </h2>
            <p className="text-xs text-white/60 mt-0.5">
              {booking.customer_name} · {booking.booking_date}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/60 border border-white/10 p-3 mb-4 text-center">
          <div>
            <div className="text-[10px] uppercase text-white/45">Total</div>
            <div className="text-sm font-bold text-white">{formatINR(booking.total_amount)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-white/45">Paid Online</div>
            <div className="text-sm font-bold text-emerald-400">
              {formatINR(booking.online_amount_paid ?? booking.advance_amount)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-white/45">Outstanding</div>
            <div className="text-sm font-black text-[#9EFF00]">{formatINR(remaining)}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-white/75">Amount Received (₹)</label>
              <button
                type="button"
                onClick={() => setAmount(String(remaining))}
                className="text-[11px] text-[#9EFF00] hover:underline"
              >
                Fill Full Balance ({formatINR(remaining)})
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max={remaining}
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="collect-amount-input"
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-base font-bold text-white focus:outline-none focus:border-[#9EFF00]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-white/75 mb-1.5">
              Collection Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setMethod(pm.id)}
                  data-testid={`collect-method-${pm.id}`}
                  className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    method === pm.id
                      ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                      : 'border-white/15 bg-black text-white/70 hover:border-white/30'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-white/75 mb-1.5">
              Notes / Reference (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., UPI Ref #8932 or cash counter"
              className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black px-3.5 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-white/75 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sendWhatsappReceipt}
              onChange={(e) => setSendWhatsappReceipt(e.target.checked)}
              className="h-4 w-4 accent-[#9EFF00]"
            />
            <span>Send WhatsApp payment receipt to customer (when configured)</span>
          </label>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/70 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isValidAmount || !navigator.onLine}
              data-testid="confirm-collect-btn"
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black px-4 py-2.5 text-xs font-black uppercase tracking-wider hover:bg-[#b6ff47] disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {submitting ? 'Recording...' : 'Confirm Collection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

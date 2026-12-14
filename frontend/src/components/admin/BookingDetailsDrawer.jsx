import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  X,
  Wallet,
  Clock,
  Receipt,
  Printer,
  Download,
  User,
  Phone,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { API } from '@/lib/api';
import { formatINR } from './AdminLayout';
import CollectBalanceModal from './CollectBalanceModal';

export default function BookingDetailsDrawer({ bookingId, onClose, onUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collectOpen, setCollectOpen] = useState(false);

  const fetchDetails = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/bookings/${bookingId}/details`, {
        withCredentials: true,
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  if (!bookingId) return null;

  const b = data?.booking;
  const history = data?.payment_history || [];

  const downloadReceipt = () => {
    if (!b) return;
    const lines = [
      'APEX SPORTS ARENA — BOOKING & PAYMENT RECEIPT',
      '=============================================',
      `Booking ID         : ${b.booking_id}`,
      `Source             : ${b.booking_source || 'ONLINE_RAZORPAY'}`,
      `Status             : ${b.booking_status} / ${b.settlement_status}`,
      `Customer           : ${b.customer_name}`,
      `Phone              : ${b.customer_phone}`,
      `Date               : ${b.booking_date}`,
      `Slots              : ${(b.slots || []).map((s) => s.time).join(', ')}`,
      `Total Amount       : ₹${b.total_amount}`,
      `Paid Online        : ₹${b.online_amount_paid || 0}`,
      `Collected at Venue : ₹${b.venue_amount_collected || 0}`,
      `Remaining Balance  : ₹${b.remaining_balance ?? 0}`,
      '---------------------------------------------',
      'PAYMENT HISTORY:',
      ...history.map(
        (tx) =>
          `- ${tx.created_at || ''} | ${tx.payment_type} | ${tx.method} | ₹${tx.amount} | Ref: ${
            tx.transaction_ref || tx.razorpay_payment_id || '-'
          } | By: ${tx.collected_by_name || '-'}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Apex-Details-${b.booking_id}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Booking Details and Payment History"
        className="w-full max-w-lg h-full overflow-y-auto bg-[#0a0a0a] border-l border-white/15 p-5 sm:p-6 space-y-5"
        data-testid="booking-details-drawer"
      >
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#9EFF00] font-semibold">
              <Receipt className="w-3.5 h-3.5" />
              Booking Details &amp; Ledger
            </div>
            <h2
              className="text-lg font-black text-white mt-1"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              {bookingId}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10"
            aria-label="Close booking details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading && !b && (
          <div className="py-12 text-center text-xs text-white/50">Loading booking details...</div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {b && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2.5 py-1 rounded-full border border-white/15 bg-white/5 font-bold text-white">
                {b.booking_status}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full border font-bold ${
                  b.settlement_status === 'PAID'
                    ? 'border-[#9EFF00]/40 bg-[#9EFF00]/15 text-[#9EFF00]'
                    : b.settlement_status === 'PARTIALLY_PAID'
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                    : 'border-white/20 bg-white/10 text-white/75'
                }`}
              >
                {b.settlement_status}
              </span>
              <span className="px-2.5 py-1 rounded-full border border-sky-400/30 bg-sky-500/10 font-semibold text-sky-300">
                {b.booking_source || 'ONLINE_RAZORPAY'}
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-white font-semibold">
                <User className="w-3.5 h-3.5 text-[#9EFF00]" />
                <span>{b.customer_name}</span>
              </div>
              <div className="flex items-center gap-2 text-white/70">
                <Phone className="w-3.5 h-3.5 text-[#9EFF00]" />
                <span>{b.customer_phone}</span>
              </div>
              <div className="flex items-center gap-2 text-white/70">
                <Calendar className="w-3.5 h-3.5 text-[#9EFF00]" />
                <span>
                  {b.booking_date} · {(b.slots || []).map((s) => s.time).join(', ')}
                </span>
              </div>
              {(b.created_by_name || b.handled_by_name) && (
                <div className="text-[11px] text-white/50 pt-1 border-t border-white/10">
                  Handled by: {b.created_by_name || b.handled_by_name}
                  {b.manual_notes || b.special_notes ? ` · Note: ${b.manual_notes || b.special_notes}` : ''}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-black/60 p-3">
                <div className="text-[10px] uppercase text-white/45">Total</div>
                <div className="text-sm font-black text-white mt-0.5">{formatINR(b.total_amount)}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/60 p-3">
                <div className="text-[10px] uppercase text-white/45">Online</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5">
                  {formatINR(b.online_amount_paid || 0)}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/60 p-3">
                <div className="text-[10px] uppercase text-white/45">Venue</div>
                <div className="text-sm font-bold text-sky-400 mt-0.5">
                  {formatINR(b.venue_amount_collected || 0)}
                </div>
              </div>
              <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 p-3">
                <div className="text-[10px] uppercase text-[#9EFF00]">Balance</div>
                <div className="text-sm font-black text-[#9EFF00] mt-0.5">
                  {formatINR(b.remaining_balance ?? 0)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {Number(b.remaining_balance || 0) > 0 && b.booking_status === 'CONFIRMED' && (
                <button
                  type="button"
                  onClick={() => setCollectOpen(true)}
                  data-testid="drawer-collect-payment-btn"
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black px-4 text-xs font-black uppercase tracking-wider hover:bg-[#b8ff47]"
                >
                  <Wallet className="w-4 h-4" />
                  Collect Payment / Add Collection
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs text-white hover:border-[#9EFF00]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={downloadReceipt}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs text-white hover:border-[#9EFF00]"
              >
                <Download className="w-3.5 h-3.5" />
                Receipt
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#9EFF00]" />
                Immutable Payment History ({history.length})
              </div>
              {history.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-black/50 p-4 text-xs text-white/45">
                  No payments recorded yet (remaining balance due at venue).
                </div>
              ) : (
                <div className="space-y-2">
                  {history.map((tx) => (
                    <div
                      key={tx.payment_record_id}
                      className="rounded-xl border border-white/10 bg-black/60 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">
                          {tx.method} · {tx.payment_type}
                        </span>
                        <span className="font-black text-[#9EFF00]">{formatINR(tx.amount)}</span>
                      </div>
                      <div className="text-[11px] text-white/55 flex flex-wrap justify-between gap-1">
                        <span>By: {tx.collected_by_name || 'System'}</span>
                        <span>{tx.created_at ? new Date(tx.created_at).toLocaleString('en-IN') : ''}</span>
                      </div>
                      {(tx.transaction_ref || tx.razorpay_payment_id || tx.notes) && (
                        <div className="text-[11px] text-white/45 font-mono">
                          {tx.transaction_ref || tx.razorpay_payment_id
                            ? `Ref: ${tx.transaction_ref || tx.razorpay_payment_id}`
                            : ''}
                          {tx.notes ? ` · ${tx.notes}` : ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {collectOpen && b && (
        <CollectBalanceModal
          booking={b}
          onClose={() => setCollectOpen(false)}
          onSuccess={() => {
            fetchDetails();
            if (onUpdated) onUpdated();
          }}
        />
      )}
    </div>
  );
}

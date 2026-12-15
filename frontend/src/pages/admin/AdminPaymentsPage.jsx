import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Wallet, RefreshCw, CheckCircle2, Clock, Banknote, History } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import CollectBalanceModal from '@/components/admin/CollectBalanceModal';
import BookingDetailsDrawer from '@/components/admin/BookingDetailsDrawer';
import { API } from '@/lib/api';

const TABS = [
  { id: 'balance_pending', label: 'Balance Pending', icon: Clock },
  { id: 'advance_paid', label: 'Advance Paid', icon: Wallet },
  { id: 'fully_paid', label: 'Fully Paid', icon: CheckCircle2 },
  { id: 'venue_collections', label: 'Venue Collections', icon: Banknote },
  { id: 'transactions', label: 'Ledger History', icon: History },
];

export default function AdminPaymentsPage() {
  const [activeTab, setActiveTab] = useState('balance_pending');
  const [dateFilter, setDateFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [collectTarget, setCollectTarget] = useState(null);
  const [detailBookingId, setDetailBookingId] = useState(null);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/payments`, {
        params: {
          date: dateFilter || undefined,
          method: methodFilter || undefined,
          limit: 100,
        },
        withCredentials: true,
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [dateFilter, methodFilter]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const counts = {
    balance_pending: data?.balance_pending?.length || 0,
    advance_paid: data?.advance_paid?.length || 0,
    fully_paid: data?.fully_paid?.length || 0,
    venue_collections: data?.venue_collections?.length || 0,
    transactions: data?.transactions?.length || 0,
  };

  return (
    <AdminLayout
      title="Payment Management & Collections"
      subtitle="Track 30% advance vs 100% full bookings, collect pending venue balances, and audit immutable transactions"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="min-h-[40px] rounded-xl border border-white/15 px-3 text-xs font-medium text-white/75 hover:text-white"
            >
              All Dates
            </button>
          )}
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-white/15 bg-[#0a0a0a] px-3 py-2 leading-normal text-sm text-white"
          >
            <option value="">All Methods</option>
            <option value="RAZORPAY">Razorpay</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="OTHER">Other</option>
          </select>
          <button
            type="button"
            onClick={fetchPayments}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Method Breakdown Strip */}
        {data?.method_totals && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: 'Razorpay Online', key: 'RAZORPAY', tone: 'text-emerald-400' },
              { label: 'Cash', key: 'CASH', tone: 'text-[#9EFF00]' },
              { label: 'UPI', key: 'UPI', tone: 'text-cyan-300' },
              { label: 'Card', key: 'CARD', tone: 'text-sky-300' },
              { label: 'Other', key: 'OTHER', tone: 'text-white/80' },
            ].map((m) => (
              <div
                key={m.key}
                className="rounded-xl border border-white/10 bg-[#0a0a0a] px-3.5 py-2.5"
              >
                <div className="text-xs font-medium text-white/55">{m.label}</div>
                <div
                  className={`font-heading text-base sm:text-lg font-bold tabular-nums mt-0.5 ${m.tone}`}
                >
                  {formatINR(data.method_totals[m.key] || 0)}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-testid={`payments-tab-${tab.id}`}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#9EFF00] text-black border-[#9EFF00]'
                    : 'bg-[#0a0a0a] text-white/70 border-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    activeTab === tab.id ? 'bg-black/20 text-black' : 'bg-white/10 text-white/80'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {actionMsg && (
          <div
            role="status"
            data-testid="payments-success-banner"
            className="rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 px-4 py-3 text-xs text-[#9EFF00] flex items-center justify-between gap-2"
          >
            <span>{actionMsg}</span>
            <button
              type="button"
              onClick={() => setActionMsg('')}
              className="text-[11px] font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Active Panel */}
        <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-hidden">
          {activeTab === 'balance_pending' && (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-white/[0.08]">
                {(data?.balance_pending || []).map((b) => (
                  <div key={b.booking_id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.booking_id)}
                          className="font-bold text-sm text-[#9EFF00] hover:underline"
                        >
                          {b.booking_id}
                        </button>
                        <div className="text-xs font-semibold text-white">{b.customer_name}</div>
                        <div className="text-[11px] text-white/50">{b.customer_phone}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full border border-amber-400/35 bg-amber-500/10 text-[10px] font-bold text-amber-300">
                        {b.payment_option === 'ADVANCE' ? '30% Razorpay Advance' : b.settlement_status}
                      </span>
                    </div>
                    <div className="text-xs text-white/80">
                      {b.booking_date} · {(b.slots || []).map((s) => s.time).join(', ')}
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/50 border border-white/10 p-2.5 text-center text-xs">
                      <div>
                        <div className="text-white/55 text-[11px] font-medium">Total</div>
                        <div className="font-semibold text-white tabular-nums">{formatINR(b.total_amount)}</div>
                      </div>
                      <div>
                        <div className="text-white/55 text-[11px] font-medium">Paid</div>
                        <div className="font-semibold text-emerald-400 tabular-nums">
                          {formatINR(b.amount_paid_total ?? b.online_amount_paid)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#9EFF00]/85 text-[11px] font-medium">Balance Due</div>
                        <div className="font-bold text-[#9EFF00] tabular-nums">{formatINR(b.remaining_balance)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setDetailBookingId(b.booking_id)}
                        className="min-h-[42px] rounded-xl border border-white/15 px-3 text-xs font-semibold text-white/80"
                      >
                        Details
                      </button>
                      {Number(b.remaining_balance || 0) > 0 && b.booking_status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => setCollectTarget(b)}
                          data-testid={`collect-btn-${b.booking_id}`}
                          className="flex-1 min-h-[42px] rounded-xl bg-[#9EFF00] text-black px-3 text-xs font-black hover:bg-[#b8ff47]"
                        >
                          Collect Remaining Balance
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {(data?.balance_pending || []).length === 0 && (
                  <div className="py-8 text-center text-xs text-white/40">
                    No pending balances found.
                  </div>
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left min-w-[740px]">
                  <thead>
                    <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                      <th className="py-2.5 px-4">Booking ID</th>
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Date &amp; Slot</th>
                      <th className="py-2.5 px-4">Plan / Status</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">Paid</th>
                      <th className="py-2.5 px-4 text-right">Amount Due</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs">
                    {(data?.balance_pending || []).map((b) => (
                      <tr key={b.booking_id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-bold text-[#9EFF00]">
                          <button
                            type="button"
                            onClick={() => setDetailBookingId(b.booking_id)}
                            className="hover:underline"
                          >
                            {b.booking_id}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{b.customer_name}</div>
                          <div className="text-[11px] text-white/50">{b.customer_phone}</div>
                        </td>
                        <td className="py-3 px-4 text-white/80">
                          <div>{b.booking_date}</div>
                          <div className="text-[11px] text-white/45">
                            {(b.slots || []).map((s) => s.time).join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-full border border-amber-400/35 bg-amber-500/10 text-[10px] font-bold text-amber-300">
                            {b.payment_option === 'ADVANCE' ? '30% Razorpay Advance' : b.settlement_status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">{formatINR(b.total_amount)}</td>
                        <td className="py-3 px-4 text-right text-emerald-400">
                          {formatINR(b.amount_paid_total ?? b.online_amount_paid)}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-amber-300">
                          {formatINR(b.remaining_balance)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {Number(b.remaining_balance || 0) > 0 && b.booking_status === 'CONFIRMED' && (
                            <button
                              type="button"
                              onClick={() => setCollectTarget(b)}
                              data-testid={`collect-desktop-btn-${b.booking_id}`}
                              className="rounded-lg bg-[#9EFF00] text-black px-3 py-1.5 text-[11px] font-bold hover:bg-[#b8ff47]"
                            >
                              Collect Remaining Balance
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {(data?.balance_pending || []).length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-xs text-white/40">
                          No pending balances found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'advance_paid' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[680px]">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                    <th className="py-2.5 px-4">Booking ID</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Date &amp; Slot</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Advance Received</th>
                    <th className="py-2.5 px-4 text-right">Remaining</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {(data?.advance_paid || []).map((b) => (
                    <tr key={b.booking_id}>
                      <td className="py-3 px-4 font-bold text-[#9EFF00]">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.booking_id)}
                          className="hover:underline"
                        >
                          {b.booking_id}
                        </button>
                      </td>
                      <td className="py-3 px-4">{b.customer_name}</td>
                      <td className="py-3 px-4 text-white/75">
                        {b.booking_date} · {(b.slots || []).map((s) => s.time).join(', ')}
                      </td>
                      <td className="py-3 px-4 text-right">{formatINR(b.total_amount)}</td>
                      <td className="py-3 px-4 text-right text-emerald-400">
                        {formatINR(b.online_amount_paid ?? b.advance_amount)}
                      </td>
                      <td className="py-3 px-4 text-right text-[#9EFF00] font-bold">
                        {formatINR(b.remaining_balance)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {Number(b.remaining_balance || 0) > 0 && b.booking_status === 'CONFIRMED' ? (
                          <button
                            type="button"
                            onClick={() => setCollectTarget(b)}
                            className="rounded-lg border border-[#9EFF00]/40 text-[#9EFF00] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#9EFF00]/10"
                          >
                            Collect Remaining Balance
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-400 font-semibold">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(data?.advance_paid || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-white/40">
                        No advance bookings found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'fully_paid' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[680px]">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                    <th className="py-2.5 px-4">Booking ID</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Option</th>
                    <th className="py-2.5 px-4 text-right">Total Amount</th>
                    <th className="py-2.5 px-4 text-right">Paid Online</th>
                    <th className="py-2.5 px-4 text-right">Paid at Venue</th>
                    <th className="py-2.5 px-4">Transaction ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {(data?.fully_paid || []).map((b) => (
                    <tr key={b.booking_id}>
                      <td className="py-3 px-4 font-bold text-[#9EFF00]">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.booking_id)}
                          className="hover:underline"
                        >
                          {b.booking_id}
                        </button>
                      </td>
                      <td className="py-3 px-4">{b.customer_name}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px]">
                          {b.payment_option || 'ADVANCE'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">{formatINR(b.total_amount)}</td>
                      <td className="py-3 px-4 text-right text-emerald-400">
                        {formatINR(b.online_amount_paid ?? b.advance_amount)}
                      </td>
                      <td className="py-3 px-4 text-right text-sky-400">
                        {formatINR(b.venue_amount_collected || 0)}
                      </td>
                      <td className="py-3 px-4 text-white/55 font-mono text-[11px]">
                        {b.razorpay_payment_id || b.payment_id || '—'}
                      </td>
                    </tr>
                  ))}
                  {(data?.fully_paid || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-white/40">
                        No fully paid bookings found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'venue_collections' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[680px]">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                    <th className="py-2.5 px-4">Payment ID</th>
                    <th className="py-2.5 px-4">Booking ID</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Collected By</th>
                    <th className="py-2.5 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {(data?.venue_collections || []).map((t) => (
                    <tr key={t.payment_record_id || t.payment_id}>
                      <td className="py-3 px-4 font-mono text-[11px] text-white/75">{t.payment_record_id || t.payment_id}</td>
                      <td className="py-3 px-4 font-bold text-[#9EFF00]">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(t.booking_id)}
                          className="hover:underline"
                        >
                          {t.booking_id}
                        </button>
                      </td>
                      <td className="py-3 px-4">{t.customer_name}</td>
                      <td className="py-3 px-4">
                        <span>{t.method}</span>
                        {t.transaction_ref && (
                          <div className="text-[10px] font-mono text-white/45">{t.transaction_ref}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-sky-400">
                        {formatINR(t.amount)}
                      </td>
                      <td className="py-3 px-4 text-white/75">
                        {t.collected_by_name || t.collected_by || '—'}
                      </td>
                      <td className="py-3 px-4 text-white/50 text-[11px]">
                        {t.created_at ? new Date(t.created_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                  {(data?.venue_collections || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-white/40">
                        No venue balance collections recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'transactions' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[720px]">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                    <th className="py-2.5 px-4">Payment ID</th>
                    <th className="py-2.5 px-4">Booking ID</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Actor / Ref</th>
                    <th className="py-2.5 px-4">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {(data?.transactions || []).map((t) => (
                    <tr key={t.payment_record_id || t.payment_id}>
                      <td className="py-3 px-4 font-mono text-[11px] text-white/75">{t.payment_record_id || t.payment_id}</td>
                      <td className="py-3 px-4 font-bold text-white">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(t.booking_id)}
                          className="hover:text-[#9EFF00] hover:underline"
                        >
                          {t.booking_id}
                        </button>
                      </td>
                      <td className="py-3 px-4">{t.payment_type}</td>
                      <td className="py-3 px-4">{t.method}</td>
                      <td className="py-3 px-4 text-right font-bold text-[#9EFF00]">
                        {formatINR(t.amount)}
                      </td>
                      <td className="py-3 px-4 text-white/60 font-mono text-[11px]">
                        {t.transaction_ref || t.razorpay_payment_id || t.collected_by_name || t.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-white/50 text-[11px]">
                        {t.created_at ? new Date(t.created_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                  {(data?.transactions || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-white/40">
                        No ledger transactions yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {collectTarget && (
        <CollectBalanceModal
          booking={collectTarget}
          onClose={() => setCollectTarget(null)}
          onSuccess={(payload) => {
            const b = payload?.booking;
            const rec = payload?.payment_record;
            if (b && rec) {
              setActionMsg(
                `Collected ${formatINR(rec.amount)} via ${rec.method} for ${b.booking_id}. Remaining: ${formatINR(
                  b.remaining_balance ?? 0
                )} (${b.settlement_status}).`
              );
            }
            fetchPayments();
          }}
        />
      )}
      {detailBookingId && (
        <BookingDetailsDrawer
          bookingId={detailBookingId}
          onClose={() => setDetailBookingId(null)}
          onUpdated={() => fetchPayments()}
        />
      )}
    </AdminLayout>
  );
}

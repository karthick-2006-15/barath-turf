import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  Search,
  RefreshCw,
  Wallet,
  UserCheck,
  XCircle,
  SlidersHorizontal,
  ShieldAlert,
  PlusCircle,
  Eye,
} from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import CollectBalanceModal from '@/components/admin/CollectBalanceModal';
import CreateManualBookingModal from '@/components/admin/CreateManualBookingModal';
import BookingDetailsDrawer from '@/components/admin/BookingDetailsDrawer';
import { API } from '@/lib/api';

function todayIST() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const SETTLEMENT_BADGE = {
  PAID: 'bg-[#9EFF00]/15 text-[#9EFF00] border-[#9EFF00]/30',
  PARTIALLY_PAID: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  PENDING: 'bg-white/10 text-white/60 border-white/20',
  FAILED: 'bg-red-500/15 text-red-300 border-red-400/30',
  REFUND_PENDING: 'bg-purple-500/15 text-purple-300 border-purple-400/30',
  REFUNDED: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
};

const SLOT_STATUS_BADGE = {
  AVAILABLE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  BOOKED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  TEMPORARILY_RESERVED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  BLOCKED: 'bg-red-500/15 text-red-300 border-red-500/30',
};

export default function AdminBookingsPage() {
  const [selectedDate, setSelectedDate] = useState(todayIST());
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [bookingStatus, setBookingStatus] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [collectTarget, setCollectTarget] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [detailBookingId, setDetailBookingId] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    action_type: 'ADJUSTMENT',
    amount: '',
    reason: '',
  });

  const fetchSchedule = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/daily-schedule`, {
        params: {
          date: selectedDate,
          payment_status: paymentStatus || undefined,
          booking_status: bookingStatus || undefined,
          search: search.trim() || undefined,
        },
        withCredentials: true,
      });
      setSchedule(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load daily schedule.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, paymentStatus, bookingStatus, search]);

  useEffect(() => {
    fetchSchedule();
  }, [fetchSchedule]);

  const handleToggleArrival = async (booking) => {
    try {
      await axios.patch(
        `${API}/admin/bookings/${booking.booking_id}/arrival`,
        { arrived: !booking.customer_arrived },
        { withCredentials: true }
      );
      setActionMsg(
        `${booking.booking_id} marked as ${!booking.customer_arrived ? 'Arrived' : 'Not Arrived'}.`
      );
      fetchSchedule();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update arrival status.');
    }
  };

  const handleCancelBooking = async (booking) => {
    if (!navigator.onLine) {
      setError('Online connection required to cancel a booking.');
      return;
    }
    if (!window.confirm(`Cancel booking ${booking.booking_id} and release slots?`)) return;
    try {
      await axios.patch(
        `${API}/admin/bookings/${booking.booking_id}/cancel`,
        {},
        { withCredentials: true }
      );
      setActionMsg(`Booking ${booking.booking_id} cancelled and slots released.`);
      fetchSchedule();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to cancel booking.');
    }
  };

  const handleOwnerAdjustment = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    try {
      await axios.post(
        `${API}/admin/bookings/${adjustTarget.booking_id}/adjustment`,
        {
          action_type: adjustForm.action_type,
          amount: Number(adjustForm.amount || 0),
          reason: adjustForm.reason.trim(),
        },
        { withCredentials: true }
      );
      setActionMsg(`Adjustment recorded for ${adjustTarget.booking_id}.`);
      setAdjustTarget(null);
      setAdjustForm({ action_type: 'ADJUSTMENT', amount: '', reason: '' });
      fetchSchedule();
    } catch (err) {
      setError(err.response?.data?.detail || 'Adjustment failed.');
    }
  };

  return (
    <AdminLayout
      title="Daily Booking Management"
      subtitle="Full 24-hour slot grid, customer arrivals, balance collection, and booking controls"
      actions={({ isOnline }) => (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => setManualOpen(true)}
            data-testid="bookings-create-manual-booking-btn"
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-4 py-1.5 text-xs sm:text-sm font-semibold hover:bg-[#b8ff47] disabled:opacity-45"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Create Manual Booking
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            data-testid="admin-bookings-date"
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0a0a0a] px-3 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            onClick={fetchSchedule}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white hover:border-[#9EFF00]/50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      )}
    >
      {({ role, isOnline }) => (
        <div className="space-y-5">
          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 rounded-2xl border border-white/10 bg-[#0a0a0a] p-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer name, phone, or booking ID..."
                data-testid="admin-bookings-search"
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black pl-9 pr-3 py-2 font-sans text-sm text-white placeholder-white/40 focus:outline-none focus:border-[#9EFF00]"
              />
            </div>

            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="min-h-[42px] rounded-xl border border-white/15 bg-black px-3 py-2 font-sans text-sm text-white"
            >
              <option value="">All Payment Statuses</option>
              <option value="PARTIALLY_PAID">Partial (Advance Paid)</option>
              <option value="PAID">Fully Paid</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
              <option value="REFUND_PENDING">Refund Pending</option>
              <option value="REFUNDED">Refunded</option>
            </select>

            <select
              value={bookingStatus}
              onChange={(e) => setBookingStatus(e.target.value)}
              className="min-h-[42px] rounded-xl border border-white/15 bg-black px-3 py-2 font-sans text-sm text-white"
            >
              <option value="">All Booking Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="PENDING">Pending</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          {actionMsg && (
            <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 px-4 py-2.5 text-sm text-[#9EFF00]">
              {actionMsg}
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
              {error}
            </div>
          )}

          {/* Daily Slot Table */}
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h2 className="font-heading text-sm sm:text-base font-semibold text-white tabular-nums">
                Slot Schedule · <span className="whitespace-nowrap">{selectedDate}</span>
              </h2>
              <span className="font-sans text-xs text-white/60 tabular-nums">
                {schedule?.bookings?.length || 0} bookings matched
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px] font-sans">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-semibold text-white/60 bg-black/50">
                    <th className="py-3 px-3.5">Time Slot</th>
                    <th className="py-3 px-3.5">Customer</th>
                    <th className="py-3 px-3.5 text-right">Total</th>
                    <th className="py-3 px-3.5 text-right">Paid</th>
                    <th className="py-3 px-3.5 text-right">Balance</th>
                    <th className="py-3 px-3.5">Payment</th>
                    <th className="py-3 px-3.5">Slot / Status</th>
                    <th className="py-3 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-[13px]">
                  {(schedule?.slots || []).map((row) => {
                    const b = row.booking;
                    const sStatus = b?.settlement_status || b?.payment_status || '';
                    return (
                      <tr key={row.slot_id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-3.5 font-medium text-white whitespace-nowrap tabular-nums">
                          <div>{row.time}</div>
                          <div className="text-[11px] font-normal capitalize text-white/50">{row.type}</div>
                        </td>

                        <td className="py-3 px-3.5">
                          {b ? (
                            <button
                              type="button"
                              onClick={() => setDetailBookingId(b.booking_id)}
                              className="text-left group font-sans font-normal"
                            >
                              <div className="font-semibold text-white group-hover:text-[#9EFF00] flex items-center gap-1.5 flex-wrap">
                                <span>{b.customer_name}</span>
                                <span className="font-heading text-xs font-semibold tabular-nums text-white/65">
                                  ({b.booking_id})
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                    b.booking_source && b.booking_source !== 'ONLINE_RAZORPAY'
                                      ? 'border-cyan-400/35 bg-cyan-500/10 text-cyan-300'
                                      : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                                  }`}
                                >
                                  {b.booking_source === 'WALK_IN'
                                    ? 'Walk-In'
                                    : b.booking_source === 'PHONE'
                                    ? 'Phone'
                                    : b.booking_source === 'ADMIN_MANUAL'
                                    ? 'Manual'
                                    : 'Online'}
                                </span>
                              </div>
                              <div className="text-xs text-white/60 tabular-nums mt-0.5">
                                {b.customer_phone} · {b.payment_option || 'ADVANCE'}
                              </div>
                            </button>
                          ) : (
                            <span className="text-white/45">
                              {row.slot_status === 'BLOCKED'
                                ? row.block_reason || 'Blocked by admin'
                                : 'Available'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3.5 text-right font-heading font-semibold tabular-nums text-white">
                          {b ? formatINR(b.total_amount) : '—'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-heading text-emerald-400 font-semibold tabular-nums">
                          {b ? formatINR(b.amount_paid_total ?? b.online_amount_paid ?? 0) : '—'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-heading font-bold tabular-nums text-[#9EFF00]">
                          {b ? formatINR(b.remaining_balance ?? 0) : '—'}
                        </td>

                        <td className="py-3 px-3.5">
                          {b ? (
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                SETTLEMENT_BADGE[sStatus] || SETTLEMENT_BADGE.PENDING
                              }`}
                            >
                              {sStatus === 'PARTIALLY_PAID' ? 'Partial' : sStatus}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="py-3 px-3.5">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              SLOT_STATUS_BADGE[row.slot_status] || SLOT_STATUS_BADGE.AVAILABLE
                            }`}
                          >
                            {b ? b.booking_status || row.slot_status : row.slot_status}
                          </span>
                        </td>

                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          {b ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailBookingId(b.booking_id)}
                                title="View Details & Payment History"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] text-white/75 hover:border-[#9EFF00]/50 hover:text-white"
                              >
                                <Eye className="w-3 h-3" />
                                Details
                              </button>
                              {Number(b.remaining_balance || 0) > 0 &&
                                b.booking_status === 'CONFIRMED' && (
                                  <button
                                    type="button"
                                    disabled={!isOnline}
                                    onClick={() => setCollectTarget(b)}
                                    data-testid={`collect-btn-${b.booking_id}`}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#9EFF00] text-black px-2.5 py-1 text-[11px] font-bold hover:bg-[#b5ff47] disabled:opacity-40"
                                  >
                                    <Wallet className="w-3 h-3" />
                                    Collect
                                  </button>
                                )}

                              {b.booking_status === 'CONFIRMED' && (
                                <button
                                  type="button"
                                  disabled={!isOnline}
                                  onClick={() => handleToggleArrival(b)}
                                  title="Toggle Customer Arrival"
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium disabled:opacity-40 ${
                                    b.customer_arrived
                                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                      : 'border-white/15 text-white/65 hover:text-white'
                                  }`}
                                >
                                  <UserCheck className="w-3 h-3" />
                                  {b.customer_arrived ? 'Arrived' : 'Arrive'}
                                </button>
                              )}

                              {['OWNER', 'ADMIN'].includes(role) &&
                                b.booking_status === 'CONFIRMED' && (
                                  <button
                                    type="button"
                                    disabled={!isOnline}
                                    onClick={() => handleCancelBooking(b)}
                                    title="Cancel Booking"
                                    className="p-1.5 rounded-lg border border-red-500/25 text-red-300 hover:bg-red-500/15 disabled:opacity-40"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                )}

                              {role === 'OWNER' && (
                                <button
                                  type="button"
                                  disabled={!isOnline}
                                  onClick={() => setAdjustTarget(b)}
                                  title="Owner Adjustment / Refund"
                                  className="p-1.5 rounded-lg border border-purple-400/25 text-purple-300 hover:bg-purple-500/15"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-white/25">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* All Bookings List for Filtered View (including cancelled or multi-slot bookings) */}
          {schedule?.bookings?.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4">
              <h3 className="font-heading text-sm font-semibold text-white/75 mb-3">
                Booking Records ({schedule.bookings.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {schedule.bookings.map((b) => (
                  <div
                    key={b.booking_id}
                    className="rounded-xl border border-white/10 bg-black/60 p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">
                          {b.customer_name}{' '}
                          <span className="text-xs font-normal text-[#9EFF00]">
                            · {b.booking_id}
                          </span>
                        </div>
                        <div className="text-xs text-white/55">
                          {b.customer_phone} · {(b.slots || []).map((s) => s.time).join(', ')}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          SETTLEMENT_BADGE[b.settlement_status || b.payment_status] ||
                          SETTLEMENT_BADGE.PENDING
                        }`}
                      >
                        {b.settlement_status || b.payment_status}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-white/5">
                      <div>
                        <span className="text-white/40 block text-[10px]">Total</span>
                        <span className="font-semibold text-white">
                          {formatINR(b.total_amount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-white/40 block text-[10px]">Paid</span>
                        <span className="font-semibold text-emerald-400">
                          {formatINR(b.amount_paid_total ?? b.online_amount_paid ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-white/40 block text-[10px]">Balance</span>
                        <span className="font-bold text-[#9EFF00]">
                          {formatINR(b.remaining_balance ?? 0)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45 pt-1">
                      <span>
                        Source: <strong className="text-white/75">{b.booking_source || 'ONLINE_RAZORPAY'}</strong>
                        {b.payment_method ? ` · Method: ${b.payment_method}` : ''}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailBookingId(b.booking_id)}
                          className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white/80 hover:border-[#9EFF00]/50 hover:text-white"
                        >
                          Details &amp; Ledger
                        </button>
                        {Number(b.remaining_balance || 0) > 0 && b.booking_status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => setCollectTarget(b)}
                            className="rounded-lg bg-[#9EFF00] text-black px-3 py-1.5 font-bold hover:bg-[#b8ff47]"
                          >
                            Collect Payment
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {collectTarget && (
        <CollectBalanceModal
          booking={collectTarget}
          onClose={() => setCollectTarget(null)}
          onSuccess={() => {
            setActionMsg(`Collected payment recorded for ${collectTarget.booking_id}.`);
            fetchSchedule();
          }}
        />
      )}

      {manualOpen && (
        <CreateManualBookingModal
          defaultDate={selectedDate}
          onClose={() => setManualOpen(false)}
          onCreated={(res) => {
            if (res?.booking?.booking_id) {
              setActionMsg(`Manual booking confirmed: ${res.booking.booking_id}.`);
            }
            fetchSchedule();
          }}
        />
      )}

      {detailBookingId && (
        <BookingDetailsDrawer
          bookingId={detailBookingId}
          onClose={() => setDetailBookingId(null)}
          onUpdated={() => fetchSchedule()}
        />
      )}

      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d0d0d] p-5 space-y-4">
            <div className="flex items-center gap-2 text-purple-300 text-xs font-bold uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" />
              Owner Ledger Adjustment · {adjustTarget.booking_id}
            </div>
            <form onSubmit={handleOwnerAdjustment} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1">Action Type</label>
                <select
                  value={adjustForm.action_type}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, action_type: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
                >
                  <option value="ADJUSTMENT">Ledger Adjustment</option>
                  <option value="REFUND_PENDING">Initiate Refund (Pending)</option>
                  <option value="REFUNDED">Mark Refunded</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={adjustForm.amount}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, amount: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1">Mandatory Audit Reason</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Explain adjustment or refund reference"
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="flex-1 min-h-[40px] rounded-xl border border-white/15 text-xs text-white/70"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[40px] rounded-xl bg-purple-500 text-white text-xs font-bold"
                >
                  Record Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

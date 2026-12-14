import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, Lock, Unlock, RefreshCw, AlertCircle, PlusCircle } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import BookingDetailsDrawer from '@/components/admin/BookingDetailsDrawer';
import CreateManualBookingModal from '@/components/admin/CreateManualBookingModal';
import { API } from '@/lib/api';

function todayIST() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const STATUS_STYLES = {
  AVAILABLE: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  BOOKED: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  CONFIRMED_PAID: 'border-[#9EFF00]/45 bg-[#9EFF00]/10 text-[#9EFF00]',
  CONFIRMED_PARTIAL: 'border-sky-400/45 bg-sky-500/15 text-sky-300',
  CONFIRMED_PENDING: 'border-orange-400/45 bg-orange-500/15 text-orange-300',
  TEMPORARILY_RESERVED: 'border-yellow-400/40 bg-yellow-500/15 text-yellow-300',
  BLOCKED: 'border-red-500/40 bg-red-500/15 text-red-300',
};

const VISUAL_LABELS = {
  AVAILABLE: 'Available',
  CONFIRMED_PAID: 'Confirmed · Paid',
  CONFIRMED_PARTIAL: 'Confirmed · Partial',
  CONFIRMED_PENDING: 'Confirmed · Pending Due',
  BOOKED: 'Booked',
  TEMPORARILY_RESERVED: 'Temp Locked',
  BLOCKED: 'Blocked',
};

export default function AdminCalendarPage() {
  const [view, setView] = useState('daily');
  const [date, setDate] = useState(todayIST());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [selectedToBlock, setSelectedToBlock] = useState([]);
  const [blockReason, setBlockReason] = useState('Maintenance / Private Event');
  const [detailBookingId, setDetailBookingId] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(null);
  const [unblockConfirm, setUnblockConfirm] = useState(null);

  const extractBlockError = (err, fallback) => {
    const status = err?.response?.status;
    const detail = err?.response?.data?.detail;
    if (status === 401) return 'Session expired. Please log in again.';
    if (status === 404) return detail || 'No maintenance blocks exist for this date.';
    if (status === 409) return detail || 'Cannot unblock a slot containing a confirmed booking.';
    return detail || fallback;
  };

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/calendar`, {
        params: { view, date },
        withCredentials: true,
      });
      setData(res.data);
    } catch (err) {
      setError(extractBlockError(err, 'Failed to load calendar.'));
    } finally {
      setLoading(false);
    }
  }, [view, date]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  const toggleBlockSlotSelection = (slotId) => {
    setSelectedToBlock((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const handleBlockSelected = async () => {
    if (!selectedToBlock.length) return;
    setError('');
    setMsg('');
    setActionLoading(true);
    try {
      await axios.post(
        `${API}/blocked-slots`,
        {
          date,
          slot_ids: selectedToBlock,
          reason: blockReason.trim() || 'Blocked by admin',
        },
        { withCredentials: true }
      );
      setMsg(`Blocked ${selectedToBlock.length} slot(s) on ${date}.`);
      setSelectedToBlock([]);
      await fetchCalendar();
    } catch (err) {
      setError(extractBlockError(err, 'Failed to block slots.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleRequestClearDay = async () => {
    setError('');
    setMsg('');
    setClearing(true);
    try {
      const res = await axios.get(`${API}/blocked-slots/${date}`, { withCredentials: true });
      const eligibleIds = res.data?.eligible_slot_ids || [];
      const lockedOverlapIds = res.data?.locked_overlap_slot_ids || [];
      if (eligibleIds.length === 0) {
        if (lockedOverlapIds.length > 0) {
          setError('Cannot unblock a slot containing a confirmed booking.');
        } else {
          setError('No maintenance blocks exist for this date.');
        }
        return;
      }
      setClearConfirm({
        date,
        eligibleIds,
        lockedOverlapIds,
        reason: res.data?.reason || 'Maintenance / Private Event',
      });
    } catch (err) {
      setError(extractBlockError(err, 'Unable to remove blocks. Please try again.'));
    } finally {
      setClearing(false);
    }
  };

  const handleConfirmClearDay = async () => {
    if (!clearConfirm) return;
    setError('');
    setMsg('');
    setActionLoading(true);
    try {
      const res = await axios.delete(`${API}/blocked-slots/${clearConfirm.date}`, {
        withCredentials: true,
      });
      const removedCount = res.data?.removed_count ?? clearConfirm.eligibleIds.length;
      setMsg(
        res.data?.message ||
          `Successfully removed ${removedCount} blocked ${removedCount === 1 ? 'slot' : 'slots'}.`
      );
      setClearConfirm(null);
      await fetchCalendar();
    } catch (err) {
      setClearConfirm(null);
      setError(extractBlockError(err, 'Unable to remove blocks. Please try again.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmSingleUnblock = async () => {
    if (!unblockConfirm) return;
    setError('');
    setMsg('');
    setActionLoading(true);
    try {
      const res = await axios.delete(
        `${API}/blocked-slots/${unblockConfirm.date}/slots/${unblockConfirm.slot.slot_id}`,
        { withCredentials: true }
      );
      setMsg(res.data?.message || 'Successfully removed 1 blocked slot.');
      setUnblockConfirm(null);
      await fetchCalendar();
    } catch (err) {
      setUnblockConfirm(null);
      setError(extractBlockError(err, 'Unable to remove blocks. Please try again.'));
    } finally {
      setActionLoading(false);
    }
  };

  const dailyDay = data?.days?.[0];

  return (
    <AdminLayout
      title="Booking Calendar & Slot Control"
      subtitle="Daily, weekly, and monthly availability across booked, reserved, blocked, and cancelled slots"
      actions={({ isOnline }) => (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => setManualOpen(true)}
            data-testid="calendar-create-manual-btn"
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-3 text-xs font-black uppercase tracking-wider hover:bg-[#b8ff47] disabled:opacity-45"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Manual Booking
          </button>
          {['daily', 'weekly', 'monthly'].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              data-testid={`calendar-view-${v}`}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold capitalize border transition-colors ${
                view === v
                  ? 'bg-[#9EFF00] text-black border-[#9EFF00]'
                  : 'bg-[#0a0a0a] text-white/70 border-white/15 hover:text-white'
              }`}
            >
              {v}
            </button>
          ))}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0a0a0a] px-3 text-xs text-white"
          />
          <button
            type="button"
            onClick={fetchCalendar}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}
    >
      {({ role, isOnline }) => (
        <div className="space-y-5">
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
              Available
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[#9EFF00]/45 bg-[#9EFF00]/10 text-[#9EFF00]">
              Confirmed · Fully Paid
            </span>
            <span className="px-2.5 py-1 rounded-full border border-sky-400/45 bg-sky-500/15 text-sky-300">
              Confirmed · Partial
            </span>
            <span className="px-2.5 py-1 rounded-full border border-orange-400/45 bg-orange-500/15 text-orange-300">
              Confirmed · Pending Due
            </span>
            <span className="px-2.5 py-1 rounded-full border border-yellow-400/40 bg-yellow-500/15 text-yellow-300">
              Temporarily Locked
            </span>
            <span className="px-2.5 py-1 rounded-full border border-red-500/40 bg-red-500/15 text-red-300">
              Blocked
            </span>
            <span className="px-2.5 py-1 rounded-full border border-white/15 bg-white/5 text-white/60">
              Cancelled
            </span>
          </div>

          {msg && (
            <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 px-4 py-2.5 text-xs text-[#9EFF00]">
              {msg}
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {view === 'daily' && dailyDay && (
            <div className="space-y-4">
              {['OWNER', 'ADMIN'].includes(role) && (
                <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                  <div className="flex-1">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#9EFF00]" />
                      Block Slots on {date}
                    </div>
                    <p className="text-[11px] text-white/50 mt-0.5">
                      Click available slots below ({selectedToBlock.length} selected) to block for maintenance or private events.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="Block reason"
                      className="min-h-[38px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!selectedToBlock.length || !isOnline}
                      onClick={handleBlockSelected}
                      data-testid="block-selected-slots-btn"
                      className="min-h-[38px] rounded-xl bg-red-500 text-white px-3.5 text-xs font-bold disabled:opacity-40"
                    >
                      Block ({selectedToBlock.length})
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || clearing || actionLoading}
                      onClick={handleRequestClearDay}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 text-xs text-white/80 hover:border-[#9EFF00] disabled:opacity-40"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      {clearing ? 'Checking...' : 'Clear Day Blocks'}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {dailyDay.slots.map((slot) => {
                  const selected = selectedToBlock.includes(slot.slot_id);
                  const isAdminOrOwner = ['OWNER', 'ADMIN'].includes(role);
                  const canSelectForBlock = isAdminOrOwner && slot.status === 'AVAILABLE';
                  const hasBooking = Boolean(slot.booking_id);
                  const visKey = slot.visual_status || slot.status;
                  const canUnblockSlot =
                    isAdminOrOwner && !hasBooking && (slot.status === 'BLOCKED' || visKey === 'BLOCKED');
                  const isInteractive = canSelectForBlock || hasBooking || canUnblockSlot;
                  return (
                    <button
                      key={slot.slot_id}
                      type="button"
                      disabled={!isInteractive}
                      onClick={() => {
                        if (hasBooking) {
                          setDetailBookingId(slot.booking_id);
                        } else if (canUnblockSlot) {
                          setUnblockConfirm({ date, slot });
                        } else if (canSelectForBlock) {
                          toggleBlockSlotSelection(slot.slot_id);
                        }
                      }}
                      className={`text-left rounded-xl border p-3 transition-all ${
                        selected
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 ring-1 ring-[#9EFF00]'
                          : STATUS_STYLES[visKey] || STATUS_STYLES[slot.status] || STATUS_STYLES.AVAILABLE
                      } ${!isInteractive ? 'cursor-default' : 'cursor-pointer hover:brightness-110'}`}
                    >
                      <div className="text-xs font-bold text-white">{slot.time}</div>
                      <div className="text-[10px] uppercase tracking-wider mt-1 font-semibold">
                        {selected ? 'WILL BLOCK' : VISUAL_LABELS[visKey] || slot.status.replace('_', ' ')}
                      </div>
                      {canUnblockSlot && (
                        <div className="text-[10px] text-red-200/80 mt-1 font-medium">
                          Tap to unblock
                        </div>
                      )}
                      {slot.booking_source && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-black/50 text-[9px] font-bold uppercase text-white/80">
                          {slot.booking_source === 'WALK_IN'
                            ? 'Walk-In'
                            : slot.booking_source === 'PHONE'
                            ? 'Phone'
                            : slot.booking_source === 'ADMIN_MANUAL'
                            ? 'Manual'
                            : 'Razorpay'}
                        </span>
                      )}
                      {slot.customer_name && (
                        <div className="text-[11px] text-white/85 truncate mt-1">
                          {slot.customer_name}
                        </div>
                      )}
                      {slot.booking_id && (
                        <div className="text-[10px] text-white/50 truncate">{slot.booking_id}</div>
                      )}
                    </button>
                  );
                })}
              </div>

              {clearConfirm && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="clear-blocks-title"
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                >
                  <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121214] p-5 shadow-2xl space-y-4">
                    <h3 id="clear-blocks-title" className="text-base font-bold text-white">
                      Confirm Clear Day Blocks
                    </h3>
                    <p className="text-sm text-white/80">
                      Found <strong className="text-[#9EFF00]">{clearConfirm.eligibleIds.length}</strong>{' '}
                      maintenance/private-event{' '}
                      {clearConfirm.eligibleIds.length === 1 ? 'block' : 'blocks'} on{' '}
                      <strong className="text-white">{clearConfirm.date}</strong>.
                    </p>
                    <p className="text-xs text-white/60">
                      Only eligible admin-created blocks will be removed. Confirmed customer bookings and active payment reservations will never be modified or deleted.
                    </p>
                    {clearConfirm.lockedOverlapIds?.length > 0 && (
                      <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5">
                        Note: {clearConfirm.lockedOverlapIds.length} slot(s) currently have active customer bookings/locks and will remain untouched.
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => setClearConfirm(null)}
                        className="min-h-[40px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/80 hover:bg-white/5"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={handleConfirmClearDay}
                        className="min-h-[40px] rounded-xl bg-[#9EFF00] px-4 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
                      >
                        {actionLoading
                          ? 'Removing...'
                          : `Remove ${clearConfirm.eligibleIds.length} ${
                              clearConfirm.eligibleIds.length === 1 ? 'Block' : 'Blocks'
                            }`}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {unblockConfirm && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="unblock-single-title"
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                >
                  <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121214] p-5 shadow-2xl space-y-4">
                    <h3 id="unblock-single-title" className="text-base font-bold text-white">
                      Unblock Slot
                    </h3>
                    <p className="text-sm text-white/80">
                      Remove maintenance block for{' '}
                      <strong className="text-[#9EFF00]">{unblockConfirm.slot.time}</strong> on{' '}
                      <strong className="text-white">{unblockConfirm.date}</strong>?
                    </p>
                    <p className="text-xs text-white/60">
                      This slot will immediately become available for customer and manual bookings.
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => setUnblockConfirm(null)}
                        className="min-h-[40px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-white/80 hover:bg-white/5"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={handleConfirmSingleUnblock}
                        className="min-h-[40px] rounded-xl bg-[#9EFF00] px-4 text-xs font-bold text-black hover:brightness-110 disabled:opacity-50"
                      >
                        {actionLoading ? 'Unblocking...' : 'Unblock Slot'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {dailyDay.cancelled_bookings?.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
                    Cancelled Bookings on {date} ({dailyDay.cancelled_bookings.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {dailyDay.cancelled_bookings.map((cb) => (
                      <div
                        key={cb.booking_id}
                        className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-white/75"
                      >
                        <span className="font-bold text-white">{cb.booking_id}</span> ·{' '}
                        {cb.customer_name} ({formatINR(cb.total_amount)})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {view !== 'daily' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
              {(data?.days || []).map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => {
                    setDate(day.date);
                    setView('daily');
                  }}
                  className="text-left rounded-2xl border border-white/10 bg-[#0a0a0a] p-3.5 hover:border-[#9EFF00]/50 transition-colors"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-[#9EFF00]" />
                      {day.date}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-300">
                      Avail: {day.available_count}
                    </div>
                    <div className="rounded-lg bg-sky-500/10 px-2 py-1 text-sky-300">
                      Booked: {day.booked_count}
                    </div>
                    <div className="rounded-lg bg-amber-500/10 px-2 py-1 text-amber-300">
                      Held: {day.reserved_count}
                    </div>
                    <div className="rounded-lg bg-red-500/10 px-2 py-1 text-red-300">
                      Blocked: {day.blocked_count}
                    </div>
                  </div>
                  {day.cancelled_count > 0 && (
                    <div className="text-[10px] text-white/45 mt-2">
                      Cancelled: {day.cancelled_count}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {detailBookingId && (
        <BookingDetailsDrawer
          bookingId={detailBookingId}
          onClose={() => setDetailBookingId(null)}
          onUpdated={() => fetchCalendar()}
        />
      )}
      {manualOpen && (
        <CreateManualBookingModal
          defaultDate={date}
          onClose={() => setManualOpen(false)}
          onCreated={() => fetchCalendar()}
        />
      )}
    </AdminLayout>
  );
}

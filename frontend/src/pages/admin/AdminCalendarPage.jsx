import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, Lock, Unlock, RefreshCw, AlertCircle, PlusCircle, X, CheckSquare, Square } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import BookingDetailsDrawer from '@/components/admin/BookingDetailsDrawer';
import CreateManualBookingModal from '@/components/admin/CreateManualBookingModal';
import { API } from '@/lib/api';

function todayIST() {
  const istMs = Date.now() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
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
  const [selectedToUnblock, setSelectedToUnblock] = useState([]);
  const [blockedActionSlot, setBlockedActionSlot] = useState(null);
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
    if (status === 403) return detail || 'Only Owner or Admin can modify blocked slots.';
    if (status === 404) return detail || 'No maintenance blocks exist for this date.';
    if (status === 409) return detail || 'Cannot unblock a slot containing a confirmed booking.';
    return detail || fallback;
  };

  useEffect(() => {
    setSelectedToBlock([]);
    setSelectedToUnblock([]);
    setBlockedActionSlot(null);
    setClearConfirm(null);
    setUnblockConfirm(null);
  }, [date, view]);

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
    setBlockedActionSlot(null);
    setSelectedToBlock((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const toggleUnblockSlotSelection = (slotId) => {
    setSelectedToUnblock((prev) =>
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
          reason: blockReason.trim() || 'Maintenance / Private Event',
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
      setBlockedActionSlot(null);
      setSelectedToUnblock([]);
      await fetchCalendar();
    } catch (err) {
      setClearConfirm(null);
      setError(extractBlockError(err, 'Unable to remove blocks. Please try again.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmUnblock = async () => {
    if (!unblockConfirm) return;
    setError('');
    setMsg('');
    setActionLoading(true);
    try {
      if (unblockConfirm.mode === 'multi') {
        const slotIds = unblockConfirm.slots.map((s) => s.slot_id);
        const res = await axios.post(
          `${API}/blocked-slots/${unblockConfirm.date}/unblock`,
          { slot_ids: slotIds },
          { withCredentials: true }
        );
        const removed = res.data?.removed_count ?? slotIds.length;
        setMsg(
          res.data?.message ||
            `Successfully removed ${removed} blocked ${removed === 1 ? 'slot' : 'slots'}.`
        );
        setSelectedToUnblock([]);
      } else {
        const targetSlot = unblockConfirm.slots[0];
        const res = await axios.delete(
          `${API}/blocked-slots/${unblockConfirm.date}/slots/${targetSlot.slot_id}`,
          { withCredentials: true }
        );
        setMsg(res.data?.message || 'Successfully removed 1 blocked slot.');
        setSelectedToUnblock((prev) => prev.filter((id) => id !== targetSlot.slot_id));
      }
      setUnblockConfirm(null);
      setBlockedActionSlot(null);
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
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-3.5 text-xs sm:text-sm font-semibold hover:bg-[#b8ff47] disabled:opacity-45"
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
              className={`min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold capitalize border transition-colors ${
                view === v
                  ? 'bg-[#9EFF00] text-black border-[#9EFF00]'
                  : 'bg-[#0a0a0a] text-white/75 border-white/15 hover:text-white'
              }`}
            >
              {v}
            </button>
          ))}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            data-testid="calendar-date-input"
            className="min-h-[40px] rounded-xl border border-white/15 bg-[#0a0a0a] px-3 text-sm text-white"
          />
          <button
            type="button"
            onClick={fetchCalendar}
            data-testid="calendar-refresh-btn"
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}
    >
      {({ role, isOnline }) => {
        const isAdminOrOwner = ['OWNER', 'ADMIN'].includes(role);
        const blockedSlotsInDay = (dailyDay?.slots || []).filter(
          (s) => !s.booking_id && (s.status === 'BLOCKED' || s.visual_status === 'BLOCKED')
        );
        const selectedUnblockSlots = blockedSlotsInDay.filter((s) =>
          selectedToUnblock.includes(s.slot_id)
        );

        return (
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
            <div data-testid="calendar-status-msg" className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 px-4 py-2.5 text-xs text-[#9EFF00]">
              {msg}
            </div>
          )}
          {error && (
            <div data-testid="calendar-error-msg" className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {view === 'daily' && dailyDay && (
            <div className="space-y-4">
              {isAdminOrOwner && (
                <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
                  <div className="flex-1">
                    <div className="font-heading text-sm font-semibold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#9EFF00]" />
                      Slot Blocking Controls on {date}
                    </div>
                    <p className="text-xs text-white/60 mt-0.5">
                      Click available slots to block ({selectedToBlock.length} selected), or click any blocked slot to inspect and unblock.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="Block reason"
                      className="min-h-[40px] rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
                    />
                    <button
                      type="button"
                      disabled={!selectedToBlock.length || !isOnline || actionLoading}
                      onClick={handleBlockSelected}
                      data-testid="block-selected-slots-btn"
                      className="min-h-[38px] rounded-xl bg-red-500 text-white px-3.5 text-xs font-bold disabled:opacity-40"
                    >
                      Block ({selectedToBlock.length})
                    </button>
                    {selectedUnblockSlots.length > 0 && (
                      <button
                        type="button"
                        disabled={!isOnline || actionLoading}
                        onClick={() =>
                          setUnblockConfirm({
                            date,
                            mode: 'multi',
                            slots: selectedUnblockSlots,
                          })
                        }
                        data-testid="unblock-selected-slots-btn"
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-[#9EFF00] text-black px-3.5 text-xs font-bold hover:brightness-110 disabled:opacity-40"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Unblock Selected ({selectedUnblockSlots.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isOnline || clearing || actionLoading}
                      onClick={handleRequestClearDay}
                      data-testid="clear-day-blocks-btn"
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 text-xs text-white/80 hover:border-[#9EFF00] disabled:opacity-40"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      {clearing ? 'Checking...' : 'Clear Day Blocks'}
                    </button>
                  </div>
                </div>
              )}

              {isAdminOrOwner && blockedActionSlot && (
                <div
                  data-testid="blocked-slot-action-panel"
                  className="rounded-2xl border border-red-500/35 bg-[#121215] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
                      <Lock className="w-3.5 h-3.5" />
                      Blocked Slot Details
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-1 text-xs">
                      <div>
                        <span className="text-white/50">Slot Date: </span>
                        <strong className="text-white" data-testid="blocked-panel-date">
                          {blockedActionSlot.date}
                        </strong>
                      </div>
                      <div>
                        <span className="text-white/50">Time: </span>
                        <strong className="text-[#9EFF00]" data-testid="blocked-panel-time">
                          {blockedActionSlot.slot.time}
                        </strong>
                      </div>
                      <div>
                        <span className="text-white/50">Block Reason: </span>
                        <strong className="text-white" data-testid="blocked-panel-reason">
                          {blockedActionSlot.slot.block_reason ||
                            dailyDay.block_reason ||
                            'Maintenance / Private Event'}
                        </strong>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => toggleUnblockSlotSelection(blockedActionSlot.slot.slot_id)}
                      data-testid="blocked-panel-multiselect-btn"
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-semibold text-white/85 hover:border-[#9EFF00]"
                    >
                      {selectedToUnblock.includes(blockedActionSlot.slot.slot_id) ? (
                        <CheckSquare className="w-3.5 h-3.5 text-[#9EFF00]" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-white/50" />
                      )}
                      {selectedToUnblock.includes(blockedActionSlot.slot.slot_id)
                        ? 'Selected'
                        : 'Select Multiple'}
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || actionLoading}
                      onClick={() =>
                        setUnblockConfirm({
                          date: blockedActionSlot.date,
                          mode: 'single',
                          slots: [blockedActionSlot.slot],
                        })
                      }
                      data-testid="panel-unblock-slot-btn"
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] px-4 text-xs sm:text-sm font-semibold text-black hover:brightness-110 disabled:opacity-45"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      UNBLOCK SLOT
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockedActionSlot(null)}
                      aria-label="Close slot action panel"
                      className="min-h-[38px] w-[38px] inline-flex items-center justify-center rounded-xl border border-white/15 text-white/60 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {dailyDay.slots.map((slot) => {
                  const selectedBlock = selectedToBlock.includes(slot.slot_id);
                  const selectedUnblock = selectedToUnblock.includes(slot.slot_id);
                  const canSelectForBlock = isAdminOrOwner && slot.status === 'AVAILABLE';
                  const hasBooking = Boolean(slot.booking_id);
                  const visKey = slot.visual_status || slot.status;
                  const canUnblockSlot =
                    isAdminOrOwner && !hasBooking && (slot.status === 'BLOCKED' || visKey === 'BLOCKED');
                  const isTempReservedNoId = !hasBooking && slot.status === 'TEMPORARILY_RESERVED';
                  const isActiveBlocked =
                    blockedActionSlot?.slot?.slot_id === slot.slot_id && blockedActionSlot?.date === date;
                  const isInteractive =
                    canSelectForBlock || hasBooking || canUnblockSlot || isTempReservedNoId;

                  return (
                    <div
                      key={slot.slot_id}
                      data-testid={`calendar-slot-${slot.slot_id}`}
                      data-slot-status={slot.status}
                      className={`relative rounded-xl border p-3 transition-all ${
                        selectedBlock
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 ring-1 ring-[#9EFF00]'
                          : selectedUnblock || isActiveBlocked
                          ? 'border-[#9EFF00] bg-red-500/20 ring-1 ring-[#9EFF00]'
                          : STATUS_STYLES[visKey] || STATUS_STYLES[slot.status] || STATUS_STYLES.AVAILABLE
                      }`}
                    >
                      {canUnblockSlot && (
                        <button
                          type="button"
                          aria-label={`Select blocked slot ${slot.time}`}
                          data-testid={`select-unblock-${slot.slot_id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleUnblockSlotSelection(slot.slot_id);
                          }}
                          className="absolute top-2.5 right-2.5 rounded p-0.5 text-white/75 hover:text-[#9EFF00]"
                        >
                          {selectedUnblock ? (
                            <CheckSquare className="w-4 h-4 text-[#9EFF00]" />
                          ) : (
                            <Square className="w-4 h-4 text-white/45" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!isInteractive}
                        onClick={() => {
                          setError('');
                          if (hasBooking) {
                            setDetailBookingId(slot.booking_id);
                          } else if (isTempReservedNoId) {
                            setError(
                              `${slot.time} is temporarily reserved by an active customer checkout and cannot be unblocked.`
                            );
                          } else if (canUnblockSlot) {
                            setBlockedActionSlot({ date, slot });
                          } else if (canSelectForBlock) {
                            toggleBlockSlotSelection(slot.slot_id);
                          }
                        }}
                        className={`w-full text-left ${
                          canUnblockSlot ? 'pr-6' : ''
                        } ${!isInteractive ? 'cursor-default' : 'cursor-pointer hover:brightness-110'}`}
                      >
                        <div className="font-heading text-xs sm:text-sm font-semibold text-white">{slot.time}</div>
                        <div className="text-[11px] mt-1 font-semibold">
                          {selectedBlock
                            ? 'WILL BLOCK'
                            : selectedUnblock
                            ? 'WILL UNBLOCK'
                            : VISUAL_LABELS[visKey] || slot.status.replace('_', ' ')}
                        </div>
                        {canUnblockSlot && (
                          <div className="text-[11px] text-red-200/85 mt-1 font-medium truncate">
                            {slot.block_reason || dailyDay.block_reason || 'Click to unblock'}
                          </div>
                        )}
                        {slot.booking_source && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-black/50 text-[10px] font-semibold text-white/85">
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
                          <div className="text-xs text-white/90 truncate mt-1 font-medium">
                            {slot.customer_name}
                          </div>
                        )}
                        {slot.booking_id && (
                          <div className="text-[11px] tabular-nums text-white/55 truncate">{slot.booking_id}</div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {clearConfirm && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="clear-blocks-title"
                  data-testid="clear-blocks-modal"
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
                        data-testid="confirm-clear-blocks-btn"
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
                  aria-labelledby="unblock-slot-confirm-title"
                  data-testid="unblock-confirm-modal"
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                >
                  <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121214] p-5 shadow-2xl space-y-4">
                    <h3 id="unblock-slot-confirm-title" className="text-base font-bold text-white">
                      {unblockConfirm.mode === 'multi'
                        ? `Confirm Unblock ${unblockConfirm.slots.length} Slots`
                        : 'Confirm Unblock Slot'}
                    </h3>
                    <div className="rounded-xl border border-white/10 bg-black/60 p-3 space-y-1.5 text-xs">
                      <div>
                        <span className="text-white/50">Slot Date: </span>
                        <strong className="text-white">{unblockConfirm.date}</strong>
                      </div>
                      {unblockConfirm.slots.length === 1 ? (
                        <>
                          <div>
                            <span className="text-white/50">Time: </span>
                            <strong className="text-[#9EFF00]">{unblockConfirm.slots[0].time}</strong>
                          </div>
                          <div>
                            <span className="text-white/50">Block Reason: </span>
                            <strong className="text-white">
                              {unblockConfirm.slots[0].block_reason ||
                                dailyDay.block_reason ||
                                'Maintenance / Private Event'}
                            </strong>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span className="text-white/50">Selected Times: </span>
                          <ul className="mt-1 space-y-1 text-[#9EFF00] font-semibold">
                            {unblockConfirm.slots.map((s) => (
                              <li key={s.slot_id}>
                                {s.time} —{' '}
                                <span className="text-white/70 font-normal">
                                  {s.block_reason || dailyDay.block_reason || 'Maintenance / Private Event'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-white/60">
                      Unblocking will immediately mark{' '}
                      {unblockConfirm.slots.length === 1 ? 'this slot' : 'these slots'} as AVAILABLE for customer and manual bookings.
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
                        onClick={handleConfirmUnblock}
                        data-testid="confirm-unblock-btn"
                        className="min-h-[40px] rounded-xl bg-[#9EFF00] px-4 text-xs font-bold uppercase tracking-wider text-black hover:brightness-110 disabled:opacity-50"
                      >
                        {actionLoading
                          ? 'Unblocking...'
                          : unblockConfirm.mode === 'multi'
                          ? `Confirm Unblock (${unblockConfirm.slots.length})`
                          : 'Confirm Unblock'}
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
        );
      }}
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

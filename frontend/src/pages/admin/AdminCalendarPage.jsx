import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CalendarDays, Lock, Unlock, RefreshCw, AlertCircle } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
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
  TEMPORARILY_RESERVED: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  BLOCKED: 'border-red-500/40 bg-red-500/15 text-red-300',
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
      setError(err.response?.data?.detail || 'Failed to load calendar.');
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
      fetchCalendar();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to block slots.');
    }
  };

  const handleUnblockDay = async () => {
    setError('');
    setMsg('');
    try {
      await axios.delete(`${API}/blocked-slots/${date}`, { withCredentials: true });
      setMsg(`Cleared blocked slots on ${date}.`);
      fetchCalendar();
    } catch (err) {
      setError(err.response?.data?.detail || 'No blocked slots found or failed to unblock.');
    }
  };

  const dailyDay = data?.days?.[0];

  return (
    <AdminLayout
      title="Booking Calendar & Slot Control"
      subtitle="Daily, weekly, and monthly availability across booked, reserved, blocked, and cancelled slots"
      actions={
        <div className="flex flex-wrap items-center gap-2">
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
      }
    >
      {({ role, isOnline }) => (
        <div className="space-y-5">
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
              Available
            </span>
            <span className="px-2.5 py-1 rounded-full border border-sky-500/35 bg-sky-500/15 text-sky-300">
              Booked
            </span>
            <span className="px-2.5 py-1 rounded-full border border-amber-500/35 bg-amber-500/15 text-amber-300">
              Temporarily Reserved
            </span>
            <span className="px-2.5 py-1 rounded-full border border-red-500/40 bg-red-500/15 text-red-300">
              Blocked
            </span>
            <span className="px-2.5 py-1 rounded-full border border-white/15 bg-white/5 text-white/60">
              Cancelled Bookings Shown Separately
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
                      disabled={!isOnline}
                      onClick={handleUnblockDay}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 text-xs text-white/80 hover:border-[#9EFF00] disabled:opacity-40"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Clear Day Blocks
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {dailyDay.slots.map((slot) => {
                  const selected = selectedToBlock.includes(slot.slot_id);
                  const canSelectForBlock =
                    ['OWNER', 'ADMIN'].includes(role) && slot.status === 'AVAILABLE';
                  return (
                    <button
                      key={slot.slot_id}
                      type="button"
                      disabled={!canSelectForBlock}
                      onClick={() => canSelectForBlock && toggleBlockSlotSelection(slot.slot_id)}
                      className={`text-left rounded-xl border p-3 transition-all ${
                        selected
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 ring-1 ring-[#9EFF00]'
                          : STATUS_STYLES[slot.status] || STATUS_STYLES.AVAILABLE
                      } ${!canSelectForBlock ? 'cursor-default' : 'cursor-pointer hover:brightness-110'}`}
                    >
                      <div className="text-xs font-bold text-white">{slot.time}</div>
                      <div className="text-[10px] uppercase tracking-wider mt-1 font-semibold">
                        {selected ? 'WILL BLOCK' : slot.status.replace('_', ' ')}
                      </div>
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
    </AdminLayout>
  );
}

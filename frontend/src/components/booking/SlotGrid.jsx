import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Ban, Check, Clock, Lock, RefreshCw } from 'lucide-react';

const STATUS_META = {
  available: {
    label: 'AVAILABLE',
    cardClass:
      'border-emerald-500/45 bg-emerald-500/[0.07] hover:border-[#9EFF00] hover:bg-emerald-500/[0.14]',
    dotClass: 'bg-emerald-400',
    badgeClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
    Icon: null,
  },
  selected: {
    label: 'SELECTED',
    cardClass:
      'border-[#9EFF00] bg-[#9EFF00] text-black shadow-[0_0_22px_rgba(158,255,0,0.28)]',
    dotClass: 'bg-black',
    badgeClass: 'text-black border-black/25 bg-black/10',
    Icon: Check,
  },
  booked: {
    label: 'BOOKED',
    cardClass: 'border-zinc-700/70 bg-zinc-900/80 text-zinc-400 cursor-not-allowed',
    dotClass: 'bg-zinc-400',
    badgeClass: 'text-zinc-300 border-zinc-600/60 bg-zinc-800',
    Icon: Lock,
  },
  blocked: {
    label: 'BLOCKED',
    cardClass: 'border-red-500/45 bg-red-500/[0.08] text-red-200 cursor-not-allowed',
    dotClass: 'bg-red-500',
    badgeClass: 'text-red-300 border-red-500/40 bg-red-500/15',
    Icon: Ban,
  },
  reserved: {
    label: 'TEMPORARILY RESERVED',
    shortLabel: 'RESERVED',
    cardClass: 'border-amber-400/50 bg-amber-400/[0.08] text-amber-100 cursor-not-allowed',
    dotClass: 'bg-amber-400',
    badgeClass: 'text-amber-300 border-amber-400/40 bg-amber-400/15',
    Icon: Clock,
  },
};

export default function SlotGrid({
  slots,
  selectedSlots,
  filterCategory,
  onFilterChange,
  onToggleSlot,
  onRefresh,
  loading,
  submitting = false,
}) {
  const prefersReducedMotion = useReducedMotion();

  const categories = [
    { id: 'all', label: 'All Slots' },
    { id: 'morning', label: 'Morning' },
    { id: 'night', label: 'Night' },
  ];

  const filteredSlots =
    filterCategory === 'all' ? slots : slots.filter((s) => s.category === filterCategory);

  const availableCount = slots.filter((s) => s.status === 'available').length;
  const filteredAvailableCount = filteredSlots.filter((s) => s.status === 'available').length;

  return (
    <div className="space-y-3">
      {/* Header + Available count + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00]">
            Step 02 · Live Slot Availability
          </div>
          <h3 className="mt-0.5 font-display text-base sm:text-lg font-black text-white">
            Available Slots
            <span
              data-testid="available-slot-count"
              className="ml-2 inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-display text-[11px] font-bold text-emerald-300"
            >
              {loading && slots.length === 0
                ? 'Loading…'
                : `${filterCategory === 'all' ? availableCount : filteredAvailableCount} open`}
            </span>
          </h3>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh slot availability"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.14em] text-white/80 hover:border-[#9EFF00] hover:text-[#9EFF00] disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-[#9EFF00]' : ''} aria-hidden="true" />
          <span>{loading ? 'Updating…' : 'Refresh'}</span>
        </button>
      </div>

      {/* Filters & 4-state legend */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filter slots by time of day"
          className="grid grid-cols-3 sm:inline-flex gap-1.5"
        >
          {categories.map((c) => {
            const active = filterCategory === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(c.id)}
                data-testid={`filter-${c.id}`}
                className={`min-h-[40px] rounded-lg border px-3 sm:px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.12em] transition-all ${
                  active
                    ? 'border-[#9EFF00] bg-[#9EFF00] text-black font-bold'
                    : 'border-white/15 bg-[#0b0b0b] text-white/75 hover:border-white/40 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        {/* Status legend (color + text label) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-white/75">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>AVAILABLE</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-400" aria-hidden="true" />
            <span>BOOKED</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
            <span>BLOCKED</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
            <span>TEMPORARILY RESERVED</span>
          </span>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && slots.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-[82px] animate-pulse rounded-xl border border-white/10 bg-white/[0.03]" />
          ))}
        </div>
      ) : filteredSlots.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0b0b] p-6 text-center text-sm text-white/60">
          No slot data loaded. Tap Refresh above to fetch live availability.
        </div>
      ) : (
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-3 transition-opacity ${
            loading ? 'opacity-65' : 'opacity-100'
          }`}
          data-testid="slots-grid"
        >
          {filteredSlots.map((slot) => {
            const isSelected = selectedSlots.some((s) => s.id === slot.id);
            const effectiveStatus = isSelected ? 'selected' : slot.status;
            const meta = STATUS_META[effectiveStatus] || STATUS_META.available;
            const isDisabled =
              slot.status === 'booked' ||
              slot.status === 'blocked' ||
              slot.status === 'reserved' ||
              submitting;
            const [startTime, endTime] = slot.time.split(' - ');
            const StatusIcon = meta.Icon;

            return (
              <motion.button
                key={slot.id}
                type="button"
                whileTap={isDisabled || prefersReducedMotion ? undefined : { scale: 0.97 }}
                onClick={() => onToggleSlot(slot)}
                disabled={isDisabled}
                aria-pressed={isSelected}
                aria-label={`${startTime} to ${endTime}, ₹${slot.price}, ${meta.label}`}
                data-testid={`slot-${slot.id}`}
                data-slot-status={effectiveStatus}
                className={`relative flex min-h-[82px] flex-col justify-between overflow-hidden rounded-xl border p-2.5 sm:p-3 text-left transition-all ${meta.cardClass}`}
              >
                <div className="flex items-start justify-between gap-1.5 w-full">
                  <div className="min-w-0">
                    <div
                      className={`font-display text-xs sm:text-[13px] font-bold leading-tight ${
                        isSelected ? 'text-black' : 'text-white'
                      }`}
                    >
                      {startTime}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-medium leading-tight ${
                        isSelected ? 'text-black/75' : 'text-white/60'
                      }`}
                    >
                      to {endTime}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 font-display text-xs sm:text-[13px] font-black leading-tight ${
                      isSelected
                        ? 'text-black'
                        : effectiveStatus === 'available'
                        ? 'text-white'
                        : 'text-current opacity-85'
                    }`}
                  >
                    ₹{slot.price}
                  </span>
                </div>

                <div className="mt-2 flex items-center">
                  <span
                    className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider ${meta.badgeClass}`}
                  >
                    {StatusIcon ? (
                      <StatusIcon size={10} className="shrink-0" aria-hidden="true" />
                    ) : (
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                    )}
                    <span className="truncate">{meta.shortLabel || meta.label}</span>
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}

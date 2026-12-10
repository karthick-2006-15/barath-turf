import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, startOfDay } from 'date-fns';
import { AlertCircle, ArrowRight, ShieldCheck, X } from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';
import DateSelector from '../components/booking/DateSelector';
import SlotGrid from '../components/booking/SlotGrid';
import MobileStickySummary from '../components/booking/MobileStickySummary';
import { useAvailability } from '../hooks/useAvailability';

const DRAFT_KEY = 'apex_booking_draft';

function getInitialDate() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.date) {
        const dt = parseISO(parsed.date);
        if (!Number.isNaN(dt.getTime()) && dt >= startOfDay(new Date())) {
          return dt;
        }
      }
    }
  } catch {
    // Fallback to today
  }
  return new Date();
}

export default function HomePage() {
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(getInitialDate);
  const [selectedSlots, setSelectedSlots] = useState([]);
  const [filterCategory, setFilterCategory] = useState('all');
  const [pendingBookingId, setPendingBookingId] = useState(() =>
    sessionStorage.getItem('apex_pending_booking_id')
  );

  const {
    slots,
    isWeekend,
    rates,
    advancePercent,
    loading,
    error,
    setError,
    refresh,
  } = useAvailability(selectedDate);

  // Sync selectedSlots with latest live slot status/price from backend
  useEffect(() => {
    if (!slots.length) return;
    setSelectedSlots((prev) => {
      if (prev.length === 0) {
        // Hydrate from draft only if same date
        try {
          const raw = sessionStorage.getItem(DRAFT_KEY);
          if (raw) {
            const draft = JSON.parse(raw);
            if (draft?.date === format(selectedDate, 'yyyy-MM-dd') && Array.isArray(draft.slotIds)) {
              const idSet = new Set(draft.slotIds);
              return slots.filter((s) => idSet.has(s.id) && s.status === 'available');
            }
          }
        } catch {
          // Ignore parse errors
        }
        return prev;
      }
      const prevIds = new Set(prev.map((p) => p.id));
      return slots.filter((s) => prevIds.has(s.id) && s.status === 'available');
    });
  }, [slots, selectedDate]);

  const handleDateChange = (nextDate) => {
    if (!nextDate) return;
    if (format(nextDate, 'yyyy-MM-dd') !== format(selectedDate, 'yyyy-MM-dd')) {
      setSelectedSlots([]);
      setSelectedDate(nextDate);
    }
  };

  const toggleSlot = (slot) => {
    if (slot.status !== 'available') return;
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.id === slot.id);
      const next = exists ? prev.filter((s) => s.id !== slot.id) : [...prev, slot];
      return [...next].sort((a, b) => a.id - b.id);
    });
  };

  const totalAmount = selectedSlots.reduce((sum, s) => sum + (s.price || 0), 0);
  const advanceAmount = Math.round(totalAmount * (advancePercent / 100));
  const balanceAmount = totalAmount - advanceAmount;

  const handleBookSelectedSlots = () => {
    if (selectedSlots.length === 0) return;
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    const slotIds = selectedSlots.map((s) => s.id);
    try {
      const prevRaw = sessionStorage.getItem(DRAFT_KEY);
      const prevDraft = prevRaw ? JSON.parse(prevRaw) : {};
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          ...prevDraft,
          date: dateStr,
          slotIds,
        })
      );
    } catch {
      // Ignore storage error
    }

    navigate('/book', {
      state: {
        date: dateStr,
        slotIds,
        startAtDetails: true,
      },
    });
  };

  return (
    <SiteLayout extraBottomSpace>
      {/* Compact Booking-First Hero */}
      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_18%_15%,rgba(158,255,0,0.12),transparent_55%)] py-3.5 sm:py-4">
        <div className="apex-container">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#9EFF00]/35 bg-[#9EFF00]/10 px-2.5 py-0.5 font-display text-[9px] uppercase tracking-[0.18em] text-[#9EFF00]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#9EFF00]" aria-hidden="true" />
                Chennai · Turf &amp; Cricket Nets · 24/7
              </div>
              <h1
                className="mt-1.5 font-display font-black leading-[1.05] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.35rem, 2.8vw, 2.25rem)' }}
              >
                BOOK YOUR GAME.{' '}
                <span className="text-[#9EFF00]">OWN THE FIELD.</span>
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-white/70">
                Find your perfect slot and get ready to play.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/70">
              <span className="rounded-lg border border-white/10 bg-[#0b0b0b] px-2.5 py-1.5">
                <span className="text-[#9EFF00] font-bold">30%</span> advance locks slot
              </span>
              <span className="rounded-lg border border-white/10 bg-[#0b0b0b] px-2.5 py-1.5">
                Razorpay &amp; WhatsApp
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Immediate Booking Availability Section */}
      <section aria-label="Live slot availability" className="pt-4 pb-8 md:pt-6 md:pb-12">
        <div className="apex-container">
          {pendingBookingId && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-4 text-sm">
              <div className="text-white/90">
                Recent booking in progress:{' '}
                <span className="font-mono font-bold text-[#9EFF00]">{pendingBookingId}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/booking-confirmation/${pendingBookingId}`)}
                  className="min-h-[40px] rounded-full bg-[#9EFF00] px-4 py-1.5 font-display text-[10px] font-bold uppercase tracking-[0.14em] text-black"
                >
                  Check Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem('apex_pending_booking_id');
                    setPendingBookingId(null);
                  }}
                  className="min-h-[40px] px-2 text-xs text-white/65 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="home-availability-error"
              className="mb-5 flex items-start justify-between gap-3 rounded-2xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-red-300 hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-5">
            {/* Left: Date Selector + Live Slots */}
            <div className="md:col-span-8 space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#080808] p-3.5 md:p-5">
                <DateSelector
                  selectedDate={selectedDate}
                  onSelectDate={handleDateChange}
                  isWeekend={isWeekend}
                  rates={rates}
                />
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#080808] p-3.5 md:p-5">
                <SlotGrid
                  slots={slots}
                  selectedSlots={selectedSlots}
                  filterCategory={filterCategory}
                  onFilterChange={setFilterCategory}
                  onToggleSlot={toggleSlot}
                  onRefresh={() => refresh(selectedDate)}
                  loading={loading}
                />
              </div>
            </div>

            {/* Right: Desktop Sticky Selection Summary */}
            <aside className="hidden md:block md:col-span-4">
              <div className="sticky top-[70px] rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <span className="font-display text-[11px] uppercase tracking-[0.22em] text-[#9EFF00]">
                    Selected Summary
                  </span>
                  <span className="text-xs text-white/55">
                    {isWeekend ? 'Weekend' : 'Weekday'}
                  </span>
                </div>

                <div className="mt-3 flex justify-between text-xs sm:text-sm">
                  <span className="text-white/55">Date</span>
                  <span className="font-semibold text-white">
                    {format(selectedDate, 'EEE, dd MMM yyyy')}
                  </span>
                </div>

                <div className="mt-3 border-t border-white/10 pt-3">
                  <div className="font-display text-[10px] uppercase tracking-[0.2em] text-white/50 mb-2">
                    Selected Slots ({selectedSlots.length})
                  </div>
                  {selectedSlots.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/15 p-3 text-center text-xs text-white/50">
                      Tap any available slot to see pricing and continue.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1 text-sm">
                      {selectedSlots.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black px-3 py-1.5"
                        >
                          <span className="text-xs text-white/90">{s.time}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-semibold text-[#9EFF00]">₹{s.price}</span>
                            <button
                              type="button"
                              onClick={() => toggleSlot(s)}
                              aria-label={`Remove ${s.time}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-white/50 hover:bg-white/10 hover:text-white"
                            >
                              <X size={12} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-3.5 border-t border-white/10 pt-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs uppercase tracking-[0.16em] text-white/55 font-display">
                      Total
                    </span>
                    <span data-testid="home-total-amount" className="font-display text-2xl font-black text-white">
                      ₹{totalAmount}
                    </span>
                  </div>

                  <div className="mt-2.5 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-3 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-white/85">Pay now ({advancePercent}% advance)</span>
                      <span data-testid="home-advance-amount" className="font-display font-bold text-[#9EFF00]">
                        ₹{advanceAmount}
                      </span>
                    </div>
                    <div className="flex justify-between text-white/60">
                      <span>Pay at venue ({100 - advancePercent}%)</span>
                      <span>₹{balanceAmount}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleBookSelectedSlots}
                    disabled={selectedSlots.length === 0}
                    data-testid="book-selected-slots-btn"
                    className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black transition-transform hover:scale-[1.01] disabled:bg-white/15 disabled:text-white/40 disabled:cursor-not-allowed"
                  >
                    <span>Book Selected Slots</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>

                  <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-white/45 font-display">
                    <ShieldCheck size={12} className="text-[#9EFF00]" aria-hidden="true" />
                    <span>Razorpay Checkout · Instant Confirm</span>
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Mobile sticky summary sitting cleanly above bottom navigation */}
      <MobileStickySummary
        visible
        selectedDate={selectedDate}
        selectedSlots={selectedSlots}
        total={totalAmount}
        advance={advanceAmount}
        ctaLabel="Book Selected Slots"
        onContinue={handleBookSelectedSlots}
      />
    </SiteLayout>
  );
}

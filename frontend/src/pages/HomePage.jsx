import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, startOfDay } from 'date-fns';
import { AlertCircle, ArrowRight, ShieldCheck, X } from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';
import DateSelector from '../components/booking/DateSelector';
import SlotGrid from '../components/booking/SlotGrid';
import MobileStickySummary from '../components/booking/MobileStickySummary';
import {
  ArenaHighlights,
  FinalCtaSection,
  GalleryPreview,
  HomeHero,
  HowBookingWorks,
  PricingPreview,
} from '../components/home/HomeSections';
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
  const [paymentOption, setPaymentOption] = useState(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.paymentOption === 'FULL' ? 'FULL' : 'ADVANCE';
    } catch {
      return 'ADVANCE';
    }
  });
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
        try {
          const raw = sessionStorage.getItem(DRAFT_KEY);
          if (raw) {
            const draft = JSON.parse(raw);
            if (
              draft?.date === format(selectedDate, 'yyyy-MM-dd') &&
              Array.isArray(draft.slotIds)
            ) {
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

  const availableCount = useMemo(
    () => slots.filter((s) => s.status === 'available').length,
    [slots]
  );

  const totalAmount = selectedSlots.reduce((sum, s) => sum + (s.price || 0), 0);
  const advanceAmount = Math.round(totalAmount * (advancePercent / 100));
  const payableOnlineAmount = paymentOption === 'FULL' ? totalAmount : advanceAmount;
  const balanceAmount = totalAmount - payableOnlineAmount;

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
          paymentOption,
        })
      );
    } catch {
      // Ignore storage error
    }

    navigate('/book', {
      state: {
        date: dateStr,
        slotIds,
        paymentOption,
        startAtDetails: true,
      },
    });
  };

  return (
    <SiteLayout extraBottomSpace>
      {/* 1. Hero Section */}
      <HomeHero availableCount={availableCount} loading={loading} />

      {/* 2. Quick Booking Section */}
      <section
        id="quick-booking"
        aria-label="Live slot availability"
        className="py-6 sm:py-8 md:py-10"
      >
        <div className="apex-container">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00]">
                Live Availability · Instant Booking
              </div>
              <h2
                className="mt-0.5 font-display font-black leading-[1.06] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.25rem, 2.4vw, 1.85rem)' }}
              >
                Pick Your Date &amp; <span className="text-[#9EFF00]">Lock Slots</span>
              </h2>
            </div>
            <span className="text-xs text-white/55">
              Select 1 or more hourly slots to proceed
            </span>
          </div>

          {pendingBookingId && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-3.5 text-sm">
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
              className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-red-500/50 bg-red-500/10 p-3.5 text-sm text-red-200"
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

              {/* Mobile inline summary & payment option selector */}
              <div className="md:hidden rounded-2xl border border-white/15 bg-[#0a0a0a] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-display text-[10px] uppercase tracking-[0.18em] text-[#9EFF00]">
                    Payment Option Preview
                  </span>
                  <span className="font-display font-bold text-white">
                    Total ₹{totalAmount}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentOption('ADVANCE')}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      paymentOption === 'ADVANCE'
                        ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-white'
                        : 'border-white/10 bg-black/60 text-white/65'
                    }`}
                  >
                    <div className="font-display text-[10px] font-bold uppercase text-[#9EFF00]">
                      {advancePercent}% Advance
                    </div>
                    <div className="text-xs font-semibold">Pay ₹{advanceAmount}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentOption('FULL')}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      paymentOption === 'FULL'
                        ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-white'
                        : 'border-white/10 bg-black/60 text-white/65'
                    }`}
                  >
                    <div className="font-display text-[10px] font-bold uppercase text-[#9EFF00]">
                      100% Full Pay
                    </div>
                    <div className="text-xs font-semibold">Pay ₹{totalAmount}</div>
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Desktop Sticky Selection Summary */}
            <aside className="hidden md:block md:col-span-4">
              <div className="sticky top-[70px] rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <span className="font-display text-[11px] uppercase tracking-[0.22em] text-[#9EFF00]">
                    Booking Summary
                  </span>
                  <span className="text-xs text-white/55">
                    {isWeekend ? 'Weekend Rates' : 'Weekday Rates'}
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
                      Tap any available slot to preview totals and continue.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-sm">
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

                {/* Flexible Payment Option Toggle */}
                <div className="mt-3.5 border-t border-white/10 pt-3">
                  <div className="font-display text-[10px] uppercase tracking-[0.18em] text-white/50 mb-2">
                    Payment Plan
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentOption('ADVANCE')}
                      data-testid="home-option-advance"
                      className={`min-h-[40px] rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        paymentOption === 'ADVANCE'
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-white'
                          : 'border-white/10 bg-black/60 text-white/65 hover:border-white/30'
                      }`}
                    >
                      <div className="font-display text-[10px] font-bold uppercase text-[#9EFF00]">
                        {advancePercent}% Advance
                      </div>
                      <div className="text-[11px] font-semibold">Pay ₹{advanceAmount}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentOption('FULL')}
                      data-testid="home-option-full"
                      className={`min-h-[40px] rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        paymentOption === 'FULL'
                          ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-white'
                          : 'border-white/10 bg-black/60 text-white/65 hover:border-white/30'
                      }`}
                    >
                      <div className="font-display text-[10px] font-bold uppercase text-[#9EFF00]">
                        100% Full
                      </div>
                      <div className="text-[11px] font-semibold">Pay ₹{totalAmount}</div>
                    </button>
                  </div>
                </div>

                <div className="mt-3.5 border-t border-white/10 pt-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs uppercase tracking-[0.16em] text-white/55 font-display">
                      Total Amount
                    </span>
                    <span
                      data-testid="home-total-amount"
                      className="font-display text-2xl font-black text-white"
                    >
                      ₹{totalAmount}
                    </span>
                  </div>

                  <div className="mt-2.5 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-3 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-white/85">
                        {paymentOption === 'FULL'
                          ? 'Pay online (100% full)'
                          : `Pay online (${advancePercent}% advance)`}
                      </span>
                      <span
                        data-testid="home-advance-amount"
                        className="font-display font-bold text-[#9EFF00]"
                      >
                        ₹{payableOnlineAmount}
                      </span>
                    </div>
                    <div className="flex justify-between text-white/60">
                      <span>Pay at venue</span>
                      <span data-testid="home-balance-amount">₹{balanceAmount}</span>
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

      {/* 3. Arena Highlights */}
      <ArenaHighlights />

      {/* 4. How Booking Works */}
      <HowBookingWorks />

      {/* 5. Pricing Preview */}
      <PricingPreview isWeekend={isWeekend} rates={rates} advancePercent={advancePercent} />

      {/* 6. Gallery Preview */}
      <GalleryPreview />

      {/* 7. Final Call To Action */}
      <FinalCtaSection
        selectedCount={selectedSlots.length}
        onBookClick={handleBookSelectedSlots}
      />

      {/* Mobile sticky summary sitting cleanly above bottom navigation */}
      <MobileStickySummary
        visible
        selectedDate={selectedDate}
        selectedSlots={selectedSlots}
        total={totalAmount}
        advance={advanceAmount}
        paymentOption={paymentOption}
        ctaLabel="Book Selected Slots"
        onContinue={handleBookSelectedSlots}
      />
    </SiteLayout>
  );
}

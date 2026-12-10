import React, { useMemo, useRef, useState } from 'react';
import { addDays, format, isSameDay, startOfDay } from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Repeat } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Calendar as CalendarComponent } from '../ui/calendar';

export default function DateSelector({
  selectedDate,
  onSelectDate,
  isWeekend,
  rates,
  recurring = false,
  onToggleRecurring,
  weeks = 4,
  onSelectWeeks,
  showRecurring = false,
}) {
  const prefersReducedMotion = useReducedMotion();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const stripRef = useRef(null);

  const today = useMemo(() => startOfDay(new Date()), []);
  const quickDates = useMemo(
    () => Array.from({ length: 14 }, (_, idx) => addDays(today, idx)),
    [today]
  );

  const scrollStrip = (dir) => {
    if (!stripRef.current) return;
    stripRef.current.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  return (
    <div className="space-y-3">
      {/* Header row with calendar toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00]">
            Step 01 · Select Date
          </div>
          <h2 className="mt-0.5 font-display text-base sm:text-lg font-black text-white">
            {format(selectedDate, 'EEEE, dd MMM yyyy')}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setCalendarOpen((v) => !v)}
          aria-expanded={calendarOpen}
          aria-controls="full-calendar-panel"
          data-testid="calendar-toggle-btn"
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.14em] transition-colors ${
            calendarOpen
              ? 'border-[#9EFF00] bg-[#9EFF00] text-black font-bold'
              : 'border-white/20 bg-white/[0.03] text-white hover:border-[#9EFF00] hover:text-[#9EFF00]'
          }`}
        >
          <CalendarIcon size={13} aria-hidden="true" />
          <span>{calendarOpen ? 'Hide Calendar' : 'Calendar'}</span>
        </button>
      </div>

      {/* Horizontal scrollable quick date strip */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => scrollStrip(-1)}
          aria-label="Scroll dates left"
          className="hidden sm:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#0a0a0a] text-white/75 hover:border-[#9EFF00] hover:text-[#9EFF00]"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>

        <div
          ref={stripRef}
          role="listbox"
          aria-label="Choose a booking date"
          className="no-scrollbar flex w-full snap-x snap-mandatory gap-2 overflow-x-auto py-1"
        >
          {quickDates.map((d) => {
            const isSelected = isSameDay(d, selectedDate);
            const isToday = isSameDay(d, today);
            const weekendDay = d.getDay() === 0 || d.getDay() === 6;

            return (
                <button
                  key={format(d, 'yyyy-MM-dd')}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-label={`${isToday ? 'Today, ' : ''}${format(d, 'EEEE, MMMM d, yyyy')}${weekendDay ? ', Weekend rate' : ', Weekday rate'}`}
                  onClick={() => {
                    onSelectDate(d);
                    setCalendarOpen(false);
                  }}
                  data-testid={`date-chip-${format(d, 'yyyy-MM-dd')}`}
                  className={`relative snap-start flex min-h-[60px] min-w-[58px] sm:min-w-[66px] shrink-0 flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition-all active:scale-[0.97] ${
                    isSelected
                      ? 'border-[#9EFF00] bg-[#9EFF00] text-black shadow-[0_0_16px_rgba(158,255,0,0.22)]'
                      : isToday
                      ? 'border-[#9EFF00]/55 bg-[#9EFF00]/10 text-white hover:border-[#9EFF00]'
                      : 'border-white/15 bg-[#0b0b0b] text-white hover:border-white/40'
                  }`}
                >
                  <span
                    className={`font-display text-[9px] uppercase tracking-[0.14em] ${
                      isSelected ? 'text-black/75 font-bold' : isToday ? 'text-[#9EFF00]' : 'text-white/55'
                    }`}
                  >
                    {isToday ? 'TODAY' : format(d, 'EEE')}
                  </span>
                  <span className="mt-0.5 font-display text-base sm:text-lg font-black leading-none">
                    {format(d, 'dd')}
                  </span>
                  <span
                    className={`mt-0.5 text-[9px] uppercase tracking-wider ${
                      isSelected ? 'text-black/75 font-semibold' : 'text-white/50'
                    }`}
                  >
                    {format(d, 'MMM')}
                  </span>
                </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollStrip(1)}
          aria-label="Scroll dates right"
          className="hidden sm:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#0a0a0a] text-white/75 hover:border-[#9EFF00] hover:text-[#9EFF00]"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Expandable Full Calendar for future dates */}
      <AnimatePresence>
        {calendarOpen && (
          <motion.div
            id="full-calendar-panel"
            initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="inline-block w-full sm:w-auto rounded-2xl border border-white/15 bg-[#0a0a0a] p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between px-1 text-xs text-white/60">
                <span>Pick any upcoming date</span>
                <button
                  type="button"
                  onClick={() => setCalendarOpen(false)}
                  className="min-h-[36px] px-2 text-[#9EFF00] font-semibold"
                >
                  Done
                </button>
              </div>
              <CalendarComponent
                mode="single"
                selected={selectedDate}
                onSelect={(d) => {
                  if (d) {
                    onSelectDate(d);
                    setCalendarOpen(false);
                  }
                }}
                disabled={(d) => d < today}
                data-testid="booking-calendar"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rate strip from backend + optional recurring toggle */}
      <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${showRecurring ? 'lg:grid-cols-3' : ''}`}>
        <div className="rounded-xl border border-white/10 bg-[#0b0b0b] px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display text-[9px] uppercase tracking-[0.16em] text-white/50">
              Morning · {isWeekend ? 'Weekend' : 'Weekday'}
            </div>
            <div className="text-[11px] text-white/60">07:00 AM – 05:00 PM</div>
          </div>
          <div className="shrink-0 font-display text-base font-black text-[#9EFF00]">
            {rates ? `₹${rates.morning}` : '—'}
            <span className="text-[10px] font-normal text-white/45">/hr</span>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0b0b0b] px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display text-[9px] uppercase tracking-[0.16em] text-white/50">
              Night · {isWeekend ? 'Weekend' : 'Weekday'}
            </div>
            <div className="text-[11px] text-white/60">05:00 PM – 07:00 AM</div>
          </div>
          <div className="shrink-0 font-display text-base font-black text-[#9EFF00]">
            {rates ? `₹${rates.night}` : '—'}
            <span className="text-[10px] font-normal text-white/45">/hr</span>
          </div>
        </div>

        {showRecurring && onToggleRecurring && (
          <div className="sm:col-span-2 lg:col-span-1 rounded-xl border border-white/10 bg-[#0b0b0b] px-3.5 py-2 flex flex-col justify-center">
            <label className="flex min-h-[36px] items-center justify-between gap-3 cursor-pointer">
              <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white">
                <Repeat size={14} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                <span>Repeat Weekly</span>
              </span>
              <input
                type="checkbox"
                checked={recurring}
                onChange={(e) => onToggleRecurring(e.target.checked)}
                data-testid="recurring-toggle"
                className="h-5 w-5 rounded accent-[#9EFF00] cursor-pointer"
              />
            </label>
            {recurring && onSelectWeeks && (
              <div className="mt-2 flex items-center gap-1.5 pt-2 border-t border-white/10">
                <span className="text-[11px] text-white/55 mr-1">Weeks:</span>
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onSelectWeeks(n)}
                    data-testid={`weeks-${n}`}
                    aria-label={`${n} week${n > 1 ? 's' : ''}`}
                    aria-pressed={weeks === n}
                    className={`h-8 min-w-[34px] flex-1 rounded-lg border font-display text-xs font-bold transition-colors ${
                      weeks === n
                        ? 'border-[#9EFF00] bg-[#9EFF00] text-black'
                        : 'border-white/20 bg-black text-white hover:border-[#9EFF00]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

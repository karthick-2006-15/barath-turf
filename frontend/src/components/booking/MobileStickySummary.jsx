import React from 'react';
import { format } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

export default function MobileStickySummary({
  visible,
  selectedDate,
  selectedSlots,
  total,
  advance,
  paymentOption = 'ADVANCE',
  recurring = false,
  weeks = 1,
  ctaLabel = 'Book Selected Slots',
  onContinue,
}) {
  const prefersReducedMotion = useReducedMotion();
  const displayTotal = recurring ? total * weeks : total;
  const displayAdvance =
    paymentOption === 'FULL' ? displayTotal : recurring ? advance * weeks : advance;
  const displayBalance = displayTotal - displayAdvance;

  const compactLabel =
    ctaLabel.toLowerCase().includes('continue') ? 'Continue' : 'Book Slots';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={prefersReducedMotion ? false : { y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { y: 40, opacity: 0 }}
          transition={{ duration: 0.2 }}
          data-testid="mobile-sticky-summary"
          className="md:hidden fixed inset-x-0 bottom-16 z-30 border-t border-[#9EFF00]/35 bg-black/95 backdrop-blur-xl px-3 sm:px-4 py-2 shadow-[0_-8px_24px_rgba(0,0,0,0.85)]"
        >
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] text-white/75 whitespace-nowrap">
                <span className="font-semibold text-white">
                  {format(selectedDate, 'EEE, dd MMM')}
                </span>
                <span>·</span>
                <span className="text-[#9EFF00] font-semibold">
                  {selectedSlots.length === 0
                    ? '0 slots'
                    : `${selectedSlots.length} slot${selectedSlots.length > 1 ? 's' : ''}`}
                </span>
              </div>

              {selectedSlots.length > 0 ? (
                <div className="mt-0.5 flex items-baseline gap-x-2 whitespace-nowrap">
                  <span className="font-display text-sm font-black text-white">
                    ₹{displayTotal}
                  </span>
                  <span className="text-[11px] font-semibold text-[#9EFF00]">
                    {paymentOption === 'FULL' ? `Full ₹${displayAdvance}` : `Adv ₹${displayAdvance}`}
                  </span>
                  <span className="hidden min-[360px]:inline text-[10px] text-white/55">
                    Venue ₹{displayBalance}
                  </span>
                </div>
              ) : (
                <div className="mt-0.5 text-[11px] text-white/55 truncate">
                  Tap an available slot
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onContinue}
              disabled={selectedSlots.length === 0}
              data-testid="mobile-continue-btn"
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#9EFF00] px-3 min-[360px]:px-3.5 py-2 font-display text-[9.5px] min-[360px]:text-[10px] font-bold uppercase tracking-[0.08em] text-black transition-transform active:scale-[0.97] disabled:bg-white/15 disabled:text-white/40 disabled:cursor-not-allowed"
            >
              <span className="min-[380px]:hidden">{compactLabel}</span>
              <span className="hidden min-[380px]:inline">{ctaLabel}</span>
              <ArrowRight size={12} aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

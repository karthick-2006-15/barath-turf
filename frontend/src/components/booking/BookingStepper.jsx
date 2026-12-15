import React from 'react';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

export const BOOKING_STAGES = [
  {
    id: 1,
    number: '01',
    title: 'SELECT SLOTS',
    subtitle: 'Choose your date and available playing slots.',
  },
  {
    id: 2,
    number: '02',
    title: 'YOUR DETAILS',
    subtitle: 'Enter your name and WhatsApp number.',
  },
  {
    id: 3,
    number: '03',
    title: 'REVIEW & PAY',
    subtitle: 'Confirm your booking and choose your payment option.',
  },
];

export default function BookingStepper({
  currentStage = 1,
  hasSlots = false,
  hasValidDetails = false,
  onSelectStage,
}) {
  const prefersReducedMotion = useReducedMotion();
  const activeStage =
    BOOKING_STAGES.find((stage) => stage.id === currentStage) || BOOKING_STAGES[0];

  const isStageCompleted = (stageId) => {
    if (stageId === 1) return currentStage > 1 && hasSlots;
    if (stageId === 2) return currentStage > 2 && hasSlots && hasValidDetails;
    return false;
  };

  const isConnectorActive = (afterStageId) => {
    if (afterStageId === 1) return currentStage >= 2 && hasSlots;
    if (afterStageId === 2) return currentStage >= 3 && hasSlots && hasValidDetails;
    return false;
  };

  return (
    <nav aria-label="Booking progress" data-testid="booking-stepper" className="w-full">
      {/* Desktop Horizontal 3-Stage Stepper */}
      <div className="hidden md:flex items-stretch justify-between gap-2 lg:gap-3">
        {BOOKING_STAGES.map((stage, index) => {
          const completed = isStageCompleted(stage.id);
          const current = currentStage === stage.id;
          const upcoming = !completed && !current;
          const canClick =
            stage.id === 1 ||
            (stage.id === 2 && hasSlots) ||
            (stage.id === 3 && hasSlots && hasValidDetails);

          return (
            <React.Fragment key={stage.id}>
              <button
                type="button"
                onClick={() => onSelectStage && onSelectStage(stage.id)}
                aria-current={current ? 'step' : undefined}
                data-testid={`stepper-stage-${stage.id}`}
                data-state={completed ? 'completed' : current ? 'current' : 'upcoming'}
                className={`group flex-1 min-w-0 rounded-xl border px-3.5 py-3 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9EFF00] ${
                  current
                    ? 'border-[#9EFF00] bg-[#9EFF00] text-black shadow-[0_0_24px_rgba(158,255,0,0.2)]'
                    : completed
                    ? 'border-[#9EFF00]/50 bg-[#9EFF00]/10 text-[#9EFF00] hover:border-[#9EFF00] hover:bg-[#9EFF00]/15'
                    : canClick
                    ? 'border-white/20 bg-[#0a0a0a] text-white/75 hover:border-white/35 hover:text-white'
                    : 'border-white/10 bg-[#0a0a0a] text-white/45 hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-heading font-bold transition-colors ${
                      current
                        ? 'bg-black text-[#9EFF00]'
                        : completed
                        ? 'bg-[#9EFF00] text-black'
                        : 'border border-white/20 bg-white/[0.04] text-white/60'
                    }`}
                  >
                    {completed ? (
                      <Check size={13} strokeWidth={3} aria-hidden="true" />
                    ) : (
                      stage.number
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-heading text-xs lg:text-[13px] font-bold tracking-[0.04em] truncate ${
                        current
                          ? 'text-black'
                          : completed
                          ? 'text-[#9EFF00]'
                          : upcoming
                          ? 'text-white/65'
                          : 'text-white'
                      }`}
                    >
                      {stage.number} {stage.title}
                    </div>
                  </div>
                </div>

                <p
                  className={`mt-1.5 font-sans text-xs leading-snug ${
                    current
                      ? 'text-black/80 font-medium'
                      : completed
                      ? 'text-white/75'
                      : 'text-white/50'
                  }`}
                >
                  {stage.subtitle}
                </p>
              </button>

              {index < BOOKING_STAGES.length - 1 && (
                <div
                  aria-hidden="true"
                  className="flex w-5 lg:w-9 shrink-0 items-center"
                >
                  <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                    <motion.div
                      initial={false}
                      animate={{
                        scaleX: isConnectorActive(stage.id) ? 1 : 0,
                      }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { duration: 0.28, ease: 'easeOut' }
                      }
                      style={{ transformOrigin: 'left' }}
                      className="h-full w-full bg-[#9EFF00] shadow-[0_0_8px_rgba(158,255,0,0.55)]"
                    />
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Mobile Compact 3-Circle Stepper (320px / 375px / 414px safe) */}
      <div
        data-testid="booking-stepper-mobile"
        className="md:hidden w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0a] p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span
            data-testid="mobile-step-label"
            className="font-heading text-xs font-semibold tracking-[0.04em] text-[#9EFF00]"
          >
            STEP {currentStage} OF 3 — {activeStage.title}
          </span>
        </div>

        <p className="mt-1 font-sans text-xs sm:text-[13px] leading-snug text-white/75">
          {activeStage.subtitle}
        </p>

        <div className="mt-3 flex items-center gap-2">
          {BOOKING_STAGES.map((stage, index) => {
            const completed = isStageCompleted(stage.id);
            const current = currentStage === stage.id;
            const connectorActive = isConnectorActive(stage.id);

            return (
              <React.Fragment key={stage.id}>
                <button
                  type="button"
                  onClick={() => onSelectStage && onSelectStage(stage.id)}
                  aria-label={`Step ${stage.id}: ${stage.title}`}
                  aria-current={current ? 'step' : undefined}
                  data-testid={`mobile-stepper-circle-${stage.id}`}
                  data-state={completed ? 'completed' : current ? 'current' : 'upcoming'}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-heading text-xs font-bold tabular-nums transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9EFF00] ${
                    current
                      ? 'border-[#9EFF00] bg-[#9EFF00] text-black shadow-[0_0_12px_rgba(158,255,0,0.3)]'
                      : completed
                      ? 'border-[#9EFF00] bg-[#9EFF00]/15 text-[#9EFF00]'
                      : 'border-white/20 bg-white/[0.03] text-white/45'
                  }`}
                >
                  {completed ? (
                    <Check size={14} strokeWidth={2.75} aria-hidden="true" />
                  ) : (
                    stage.id
                  )}
                </button>

                {index < BOOKING_STAGES.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/15"
                  >
                    <div
                      className={`h-full transition-all duration-300 ${
                        connectorActive ? 'w-full bg-[#9EFF00]' : 'w-0 bg-[#9EFF00]'
                      }`}
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

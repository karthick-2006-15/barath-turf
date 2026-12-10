import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';

const rows = [
  { label: 'Weekday Morning', hours: 'Mon–Fri · 07:00 AM – 05:00 PM', price: 700, tag: 'BEST VALUE' },
  { label: 'Weekday Night', hours: 'Mon–Fri · 05:00 PM – 07:00 AM', price: 900, tag: 'POPULAR' },
  { label: 'Weekend Morning', hours: 'Sat–Sun · 07:00 AM – 05:00 PM', price: 800 },
  { label: 'Weekend Night', hours: 'Sat–Sun · 05:00 PM – 07:00 AM', price: 1000, tag: 'PRIME TIME' },
];

export default function Pricing() {
  const prefersReducedMotion = useReducedMotion();

  const goToBooking = () => {
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section id="pricing" className="relative bg-black py-16 sm:py-20 md:py-28 border-t border-white/10">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10 lg:px-16">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.5 }}
          className="flex items-end justify-between border-b border-white/10 pb-6 md:pb-8"
        >
          <div>
            <div className="font-display text-[10px] uppercase tracking-[0.35em] text-white/45">
              § Rates
            </div>
            <h2
              className="mt-3 font-display font-black leading-[0.98] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.75rem, 4.5vw, 4.25rem)' }}
            >
              One flat rate.
              <br />
              <span className="text-[#9EFF00]">Everything in.</span>
            </h2>
          </div>
          <div className="hidden md:block text-right font-display text-xs text-white/45">
            04 / TIERS
          </div>
        </motion.div>

        <ul className="mt-2 divide-y divide-white/10 border-b border-white/10">
          {rows.map((r, i) => (
            <motion.li
              key={r.label}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.4, delay: i * 0.04 }}
            >
              <button
                type="button"
                onClick={goToBooking}
                className="group relative flex w-full items-center justify-between gap-4 py-6 sm:py-8 md:py-10 text-left transition-colors hover:bg-white/[0.02] px-1 sm:px-2 min-h-[72px]"
              >
                <div className="flex items-start sm:items-center gap-3 sm:gap-5 min-w-0">
                  <span className="font-display text-xs text-white/40 tabular-nums pt-1 sm:pt-0 shrink-0">
                    0{i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <span
                        className="font-display font-black text-white leading-tight"
                        style={{ fontSize: 'clamp(1.2rem, 3vw, 2.75rem)' }}
                      >
                        {r.label}
                      </span>
                      {r.tag && (
                        <span className="rounded-full border border-[#9EFF00]/70 bg-[#9EFF00]/10 px-2.5 py-0.5 font-display text-[9px] tracking-[0.2em] text-[#9EFF00]">
                          {r.tag}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 text-xs sm:text-sm text-white/55 tracking-wide">
                      {r.hours}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-right">
                  <div>
                    <div
                      className="font-display font-black leading-none text-white group-hover:text-[#9EFF00] transition-colors"
                      style={{ fontSize: 'clamp(1.35rem, 3vw, 2.75rem)' }}
                    >
                      ₹{r.price}
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.22em] text-white/45">
                      per hour
                    </div>
                  </div>
                  <ArrowRight
                    size={16}
                    aria-hidden="true"
                    className="hidden sm:block text-white/30 transition-all group-hover:translate-x-1 group-hover:text-[#9EFF00]"
                  />
                </div>

                <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-px origin-left scale-x-0 bg-[#9EFF00] transition-transform duration-500 group-hover:scale-x-100" />
              </button>
            </motion.li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs sm:text-sm text-white/60">
          <p>
            All slots include FIFA-grade football turf, cricket nets, 1,200-lux floodlights, changing rooms, showers, and parking.
          </p>
          <p className="font-medium text-[#9EFF00] shrink-0">
            30% advance online · 70% payable at venue.
          </p>
        </div>
      </div>
    </section>
  );
}

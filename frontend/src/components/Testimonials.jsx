import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const quotes = [
  {
    q: 'Best turf in Chennai. Booked at 2am, the lights were on, the pitch was ready. That never happens anywhere else.',
    who: 'Karthik R.',
    role: 'Regular · Sundays 6pm',
  },
  {
    q: 'Booking is one screen. No calls, no back-and-forth. We book Friday nights three weeks out and never worry about it.',
    who: 'Arun M.',
    role: 'Team captain · APX FC',
  },
  {
    q: '7v7 is proper size. Cricket nets are actually usable. And the shower works — that’s the real bar.',
    who: 'Priya S.',
    role: 'Weekend league organiser',
  },
];

export default function Testimonials() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="relative bg-black py-16 sm:py-20 md:py-28 border-t border-white/10">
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
              § On record
            </div>
            <h2
              className="mt-3 font-display font-black leading-[0.98] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.75rem, 4.5vw, 4.25rem)' }}
            >
              What the
              <br />
              <span className="text-[#9EFF00]">regulars say.</span>
            </h2>
          </div>
          <div className="hidden md:block text-right font-display text-xs text-white/45">
            03 / VOICES
          </div>
        </motion.div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
          {quotes.map((t, i) => (
            <motion.figure
              key={t.who}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.45, delay: i * 0.08 }}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 sm:p-7"
            >
              <div>
                <div
                  aria-hidden="true"
                  className="font-display text-4xl font-black leading-none text-[#9EFF00]/50 mb-3"
                >
                  “
                </div>
                <blockquote className="text-base sm:text-lg text-white/90 leading-relaxed">
                  {t.q}
                </blockquote>
              </div>
              <figcaption className="mt-6 border-t border-white/10 pt-4">
                <div className="font-display text-sm font-bold tracking-wide text-white">
                  {t.who}
                </div>
                <div className="mt-1 text-[11px] uppercase tracking-[0.22em] text-white/50">
                  {t.role}
                </div>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  );
}

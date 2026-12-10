import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/** Editorial marquee — respects prefers-reduced-motion. */
export default function Marquee() {
  const prefersReducedMotion = useReducedMotion();
  const words = ['PLAY', '⚽', 'COMPETE', '★', 'CONQUER', '⚡', 'APEX', '●'];
  const row = prefersReducedMotion ? words.slice(0, 6) : [...words, ...words, ...words];

  return (
    <section
      aria-hidden="true"
      className="relative overflow-hidden border-y border-white/10 bg-black py-6 sm:py-8 md:py-12"
    >
      <motion.div
        className={`flex whitespace-nowrap ${prefersReducedMotion ? 'justify-center flex-wrap gap-y-2' : ''}`}
        animate={prefersReducedMotion ? undefined : { x: ['0%', '-33.333%'] }}
        transition={prefersReducedMotion ? undefined : { duration: 36, repeat: Infinity, ease: 'linear' }}
      >
        {row.map((w, i) => (
          <span
            key={i}
            className="mx-5 sm:mx-8 md:mx-14 inline-flex items-center font-display font-black text-white/90"
            style={{ fontSize: 'clamp(1.75rem, 6.5vw, 6rem)', letterSpacing: '-0.02em' }}
          >
            {w === '★' || w === '⚽' || w === '⚡' || w === '●' ? (
              <span className="text-[#9EFF00]">{w}</span>
            ) : (
              <span
                style={{
                  WebkitTextStroke: '1.25px rgba(255,255,255,0.88)',
                  color: 'transparent',
                }}
              >
                {w}
              </span>
            )}
          </span>
        ))}
      </motion.div>
    </section>
  );
}

import React, { useRef } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';

const chapters = [
  {
    n: '01',
    title: 'A pitch, not a fixture list.',
    body:
      'We built one place with one rule — the turf is always ready. No waiting lists, no locked doors. Roll up at 2am or 6pm. Apex opens the same.',
    img: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=960&q=80',
  },
  {
    n: '02',
    title: 'Chennai’s only 24-hour arena.',
    body:
      'FIFA-grade turf under stadium-spec floodlights. Regulation nets for cricket. Locker rooms, showers, and a car park with round-the-clock CCTV.',
    img: 'https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?w=960&q=80',
  },
  {
    n: '03',
    title: 'Priced like a coffee. Played like a final.',
    body:
      'From ₹700 an hour on a weekday morning to ₹1000 on a weekend night — one flat rate, no add-ons, all facilities included, every time.',
    img: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=960&q=80',
  },
];

function Chapter({ ch, index }) {
  const ref = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const imgY = useTransform(scrollYProgress, [0, 1], ['-6%', '6%']);
  const isReversed = index % 2 === 1;

  return (
    <article
      ref={ref}
      className="grid grid-cols-1 gap-8 md:grid-cols-12 md:gap-12 lg:gap-16 py-10 sm:py-14 md:py-20"
    >
      <div className={`md:col-span-6 ${isReversed ? 'md:order-2' : ''}`}>
        <div className="relative aspect-[16/11] sm:aspect-[4/3] md:aspect-[4/5] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0a0a0a]">
          <motion.img
            src={ch.img}
            alt={ch.title}
            loading="lazy"
            decoding="async"
            style={prefersReducedMotion ? undefined : { y: imgY, scale: 1.08 }}
            className="absolute inset-0 h-full w-full object-cover grayscale contrast-125"
          />
          <div className="pointer-events-none absolute inset-0 bg-[#9EFF00]/5 mix-blend-color-dodge" />
          <div className="pointer-events-none absolute left-3 top-3 h-4 w-4 border-l border-t border-[#9EFF00]" />
          <div className="pointer-events-none absolute right-3 top-3 h-4 w-4 border-r border-t border-[#9EFF00]" />
          <div className="pointer-events-none absolute left-3 bottom-3 h-4 w-4 border-l border-b border-[#9EFF00]" />
          <div className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 border-r border-b border-[#9EFF00]" />
        </div>
      </div>

      <div className={`md:col-span-6 flex items-center ${isReversed ? 'md:order-1' : ''}`}>
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="w-full"
        >
          <div className="font-display text-xs tracking-[0.35em] text-[#9EFF00] mb-4">
            CH · {ch.n}
          </div>
          <h3
            className="font-display font-black leading-[1.02] text-white"
            style={{ fontSize: 'clamp(1.6rem, 3.6vw, 3.4rem)' }}
          >
            {ch.title}
          </h3>
          <p className="mt-4 max-w-xl text-sm sm:text-base md:text-lg text-white/65 leading-relaxed">
            {ch.body}
          </p>
        </motion.div>
      </div>
    </article>
  );
}

export default function Manifesto() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section id="features" className="relative bg-black">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10 lg:px-16">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.5 }}
          className="flex items-end justify-between gap-6 border-b border-white/10 pb-8 pt-16 md:pt-24"
        >
          <div>
            <div className="font-display text-[10px] uppercase tracking-[0.35em] text-white/45">
              § Manifesto
            </div>
            <h2
              className="mt-3 font-display font-black tracking-tight text-white"
              style={{ fontSize: 'clamp(1.75rem, 4.5vw, 4.25rem)' }}
            >
              Three things we
              <br />
              refuse to compromise.
            </h2>
          </div>
          <div className="hidden md:block text-right font-display text-xs text-white/45">
            03 / CHAPTERS
          </div>
        </motion.div>

        {chapters.map((ch, i) => (
          <Chapter key={ch.n} ch={ch} index={i} />
        ))}
      </div>
    </section>
  );
}

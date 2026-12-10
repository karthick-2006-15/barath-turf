import React, { useRef } from 'react';
import {
  motion,
  useScroll,
  useTransform,
  useMotionValue,
  useSpring,
  useReducedMotion,
} from 'framer-motion';
import { ArrowRight, CalendarCheck } from 'lucide-react';

export default function Hero() {
  const sectionRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  const heroImgY = useTransform(scrollYProgress, [0, 1], ['0%', '18%']);
  const heroImgScale = useTransform(scrollYProgress, [0, 1], [1, 1.08]);
  const heroFade = useTransform(scrollYProgress, [0, 0.85], [1, 0.2]);

  // Mouse-driven tilt for desktop fine pointers only
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [7, -7]), { stiffness: 120, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-7, 7]), { stiffness: 120, damping: 18 });

  const onMove = (e) => {
    if (prefersReducedMotion || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      ref={sectionRef}
      id="home"
      onPointerMove={onMove}
      className="relative min-h-[100svh] w-full overflow-hidden bg-black text-white"
    >
      {/* Background photograph with spotlight vignette */}
      <motion.div
        style={prefersReducedMotion ? undefined : { y: heroImgY, scale: heroImgScale, opacity: heroFade }}
        className="absolute inset-0 z-0"
        aria-hidden="true"
      >
        <img
          src="https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=1600&q=80"
          srcSet="https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=800&q=75 800w, https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=1600&q=85 1600w"
          sizes="100vw"
          alt=""
          fetchPriority="high"
          className="h-full w-full object-cover object-center saturate-[0.85] contrast-110"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 95% 75% at 50% 45%, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.72) 55%, rgba(0,0,0,0.96) 92%)',
          }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_75%,rgba(158,255,0,0.16),transparent_58%)]" />
      </motion.div>

      {/* Subtle tactical grid overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(#9EFF00 1px, transparent 1px), linear-gradient(90deg, #9EFF00 1px, transparent 1px)',
          backgroundSize: '72px 72px',
        }}
      />

      {/* Content */}
      <div className="relative z-10 flex min-h-[100svh] flex-col justify-between px-4 pb-8 pt-24 sm:px-6 md:px-10 md:pb-12 md:pt-28 lg:px-16">
        {/* Top eyebrow */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 font-display text-[10px] uppercase tracking-[0.25em] text-white/70"
        >
          <span>Chennai · IN</span>
          <span className="hidden sm:inline text-white/55">Est. 2025 — Open 24/7</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9EFF00]/35 bg-[#9EFF00]/10 px-3 py-1 text-[#9EFF00]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#9EFF00]" aria-hidden="true" />
            Live Booking
          </span>
        </motion.div>

        {/* Center masthead */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto my-auto w-full max-w-[1400px] py-8 md:py-10"
        >
          <h1
            className="font-display font-black leading-[0.9] tracking-tight text-white"
            style={{ fontSize: 'clamp(2.35rem, 10.5vw, 9.25rem)' }}
          >
            <span className="block">PLAY.</span>
            <span className="block">
              <motion.span
                style={
                  prefersReducedMotion
                    ? undefined
                    : { rotateX: rx, rotateY: ry, transformPerspective: 900, display: 'inline-block' }
                }
                className="text-[#9EFF00]"
              >
                COMPETE
              </motion.span>
              <span className="text-white">.</span>
            </span>
            <span className="block">CONQUER.</span>
          </h1>

          {/* Sub row */}
          <div className="mt-6 md:mt-8 grid grid-cols-1 lg:grid-cols-[1fr_auto] items-end gap-6">
            <p className="max-w-xl text-sm sm:text-base text-white/75 leading-relaxed">
              Apex Sports Arena — Chennai&apos;s floodlit, all-hours 5v5/7v7 football turf &amp; cricket nets.
              Pick your date, see live slots, and lock your game in under a minute.
            </p>

            <div className="flex flex-col xs:flex-row sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => scrollTo('booking')}
                data-testid="hero-book-btn"
                className="group inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-full bg-[#9EFF00] px-7 py-3.5 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.14em] text-black shadow-[0_0_28px_rgba(158,255,0,0.25)] transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <CalendarCheck size={16} aria-hidden="true" />
                <span>Book a Slot</span>
                <ArrowRight
                  size={16}
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-1"
                />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('pricing')}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/25 bg-black/40 px-7 py-3.5 font-display text-xs sm:text-sm font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:border-[#9EFF00] hover:text-[#9EFF00]"
              >
                See Rates
              </button>
            </div>
          </div>
        </motion.div>

        {/* Bottom stat row */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.5 }}
          className="mx-auto grid w-full max-w-[1400px] grid-cols-2 gap-x-6 gap-y-4 border-t border-white/15 pt-5 md:grid-cols-4"
        >
          {[
            { k: '500+', v: 'Teams played' },
            { k: '24 / 7', v: 'Always open' },
            { k: '4.9 ★', v: 'Google rating' },
            { k: '₹700+', v: 'Hourly flat rate' },
          ].map((s, i) => (
            <div key={i} className="flex flex-col">
              <div className="font-display text-2xl sm:text-3xl md:text-4xl font-black text-white">
                {s.k}
              </div>
              <div className="mt-0.5 text-[10px] uppercase tracking-[0.25em] text-white/55">
                {s.v}
              </div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

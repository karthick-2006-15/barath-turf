import React, { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

const shots = [
  {
    src: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=960&q=80',
    fullSrc: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=1600&q=85',
    label: 'The Pitch',
    caption: 'Match-grade synthetic turf, laid to FIFA specs.',
  },
  {
    src: 'https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?w=960&q=80',
    fullSrc: 'https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?w=1600&q=85',
    label: 'After Dark',
    caption: 'Sodium-white floodlights burn at 1,200 lux.',
  },
  {
    src: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?w=960&q=80',
    fullSrc: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?w=1600&q=85',
    label: 'On the Ball',
    caption: 'Weekend league, Saturday 21:00.',
  },
  {
    src: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=960&q=80',
    fullSrc: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=1600&q=85',
    label: 'Drills',
    caption: 'Cricket nets & bowling machine on the far end.',
  },
];

function Frame({ shot, index, onOpen }) {
  const ref = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['-6%', '6%']);
  const isTall = index % 2 === 0;

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={() => onOpen(shot)}
      aria-label={`View larger image: ${shot.label} — ${shot.caption}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className={`group relative block w-full overflow-hidden rounded-xl border border-white/10 bg-[#0a0a0a] text-left ${
        isTall ? 'aspect-[4/3] md:aspect-[3/4]' : 'aspect-[4/3]'
      }`}
    >
      <motion.img
        src={shot.src}
        alt={shot.label}
        loading="lazy"
        decoding="async"
        style={prefersReducedMotion ? undefined : { y, scale: 1.08 }}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
      <div className="absolute left-4 bottom-4 right-4 flex items-end justify-between gap-3 text-white">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.3em] text-[#9EFF00]">
            {String(index + 1).padStart(2, '0')} — {shot.label}
          </div>
          <div className="mt-1 text-xs sm:text-sm text-white/85 max-w-[300px]">
            {shot.caption}
          </div>
        </div>
        <div className="hidden md:block font-display text-[10px] tracking-widest text-white/60 group-hover:text-[#9EFF00]">
          ↗ view
        </div>
      </div>
      <div className="pointer-events-none absolute left-2.5 top-2.5 h-3 w-3 border-l border-t border-[#9EFF00]" />
      <div className="pointer-events-none absolute right-2.5 top-2.5 h-3 w-3 border-r border-t border-[#9EFF00]" />
    </motion.button>
  );
}

export default function Gallery() {
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <section id="gallery" className="relative bg-black py-16 sm:py-20 md:py-28 border-t border-white/10">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10 lg:px-16">
        <div className="flex items-end justify-between border-b border-white/10 pb-6 md:pb-8">
          <div>
            <div className="font-display text-[10px] uppercase tracking-[0.35em] text-white/45">
              § Field notes
            </div>
            <h2
              className="mt-3 font-display font-black leading-[0.98] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.75rem, 4.5vw, 4.25rem)' }}
            >
              Shot on
              <br />
              <span className="text-[#9EFF00]">a real Tuesday.</span>
            </h2>
          </div>
          <div className="hidden md:block text-right font-display text-xs text-white/45">
            04 / FRAMES
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-7">
            <Frame shot={shots[0]} index={0} onOpen={setOpen} />
          </div>
          <div className="md:col-span-5 md:pt-16">
            <Frame shot={shots[1]} index={1} onOpen={setOpen} />
          </div>
          <div className="md:col-span-5">
            <Frame shot={shots[2]} index={2} onOpen={setOpen} />
          </div>
          <div className="md:col-span-7 md:pt-16">
            <Frame shot={shots[3]} index={3} onOpen={setOpen} />
          </div>
        </div>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${open.label} preview`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(null)}
            className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 backdrop-blur-md p-4 sm:p-6"
          >
            <button
              type="button"
              onClick={() => setOpen(null)}
              aria-label="Close image preview"
              className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
            >
              <X size={22} aria-hidden="true" />
            </button>
            <div className="max-w-4xl w-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
              <img
                src={open.fullSrc || open.src}
                alt={open.label}
                className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/15 object-contain"
              />
              <div className="mt-4 text-center">
                <div className="font-display text-xs uppercase tracking-[0.25em] text-[#9EFF00]">
                  {open.label}
                </div>
                <p className="mt-1 text-sm text-white/75">{open.caption}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import SiteLayout from '../components/layout/SiteLayout';

const SECTIONS = [
  {
    id: 'football',
    title: 'Football Turf',
    subtitle: '5v5 & 7v7 FIFA-standard synthetic turf ready round the clock.',
    items: [
      {
        src: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=1600&q=85',
        label: 'Main Football Turf',
        caption: 'Match-grade synthetic grass laid for fast 5v5 and 7v7 play.',
      },
      {
        src: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?w=1600&q=85',
        label: 'Weekend Action',
        caption: 'Evening league fixtures and team warmups.',
      },
    ],
  },
  {
    id: 'cricket',
    title: 'Cricket Nets',
    subtitle: 'Regulation practice lanes with bowling machine setup.',
    items: [
      {
        src: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=1600&q=85',
        label: 'Practice Sessions',
        caption: 'Dedicated batting and bowling drills at Apex.',
      },
      {
        src: 'https://images.unsplash.com/photo-1560272564-c83b66b1ad12?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1560272564-c83b66b1ad12?w=1600&q=85',
        label: 'All-Weather Surface',
        caption: 'Consistent bounce and grip under any schedule.',
      },
    ],
  },
  {
    id: 'night',
    title: 'Night View',
    subtitle: '1,200-lux stadium-spec LED floodlights for 5 PM to 7 AM sessions.',
    items: [
      {
        src: 'https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?w=1600&q=85',
        label: 'After Dark',
        caption: 'Floodlit turf visibility even at 2:00 AM.',
      },
      {
        src: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?w=1600&q=85',
        label: 'Under the Lights',
        caption: 'Prime-time evening matches in Chennai.',
      },
    ],
  },
  {
    id: 'facilities',
    title: 'Facilities',
    subtitle: 'Changing rooms, showers, lockers, and 24/7 CCTV-monitored free parking.',
    items: [
      {
        src: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1556056504-5c7696c4c28d?w=1600&q=85',
        label: 'Match-Ready Prep',
        caption: 'Clean changing rooms, showers, and player amenities.',
      },
    ],
  },
  {
    id: 'highlights',
    title: 'Arena Highlights',
    subtitle: '500+ teams played · Open 24/7, 365 days.',
    items: [
      {
        src: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?w=960&q=80',
        full: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?w=1600&q=85',
        label: '500+ Teams',
        caption: 'Regular community games and corporate tournaments.',
      },
    ],
  },
];

export default function GalleryPage() {
  const [activeFilter, setActiveFilter] = useState('all');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!preview) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPreview(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview]);

  const visibleSections =
    activeFilter === 'all' ? SECTIONS : SECTIONS.filter((s) => s.id === activeFilter);

  return (
    <SiteLayout>
      <section className="py-7 md:py-12">
        <div className="apex-container">
          <div className="flex flex-col gap-3 border-b border-white/10 pb-4 md:pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="font-display text-[10px] uppercase tracking-[0.26em] text-[#9EFF00]">
                Inside Apex Sports Arena
              </div>
              <h1
                className="mt-1.5 font-display font-black leading-[1.04] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.55rem, 3.4vw, 2.5rem)' }}
              >
                Arena <span className="text-[#9EFF00]">Gallery</span>
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-white/65">
                Football turfs, cricket nets, 1,200-lux night lighting, and player facilities.
              </p>
            </div>

            <Link
              to="/book"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
            >
              <span>Book a Slot</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {/* Section Filter Pills */}
          <div className="mt-4 md:mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`min-h-[40px] rounded-full border px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.14em] ${
                activeFilter === 'all'
                  ? 'border-[#9EFF00] bg-[#9EFF00] text-black font-bold'
                  : 'border-white/15 bg-[#0a0a0a] text-white/75 hover:border-white/40'
              }`}
            >
              All Sections
            </button>
            {SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveFilter(sec.id)}
                className={`min-h-[40px] rounded-full border px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.14em] ${
                  activeFilter === sec.id
                    ? 'border-[#9EFF00] bg-[#9EFF00] text-black font-bold'
                    : 'border-white/15 bg-[#0a0a0a] text-white/75 hover:border-white/40'
                }`}
              >
                {sec.title}
              </button>
            ))}
          </div>

          {/* Gallery Sections */}
          <div className="mt-6 space-y-8">
            {visibleSections.map((sec) => (
              <div key={sec.id}>
                <div className="mb-3">
                  <h2 className="font-display text-lg sm:text-xl font-black text-white">
                    {sec.title}
                  </h2>
                  <p className="mt-0.5 text-xs sm:text-sm text-white/60">{sec.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:gap-4">
                  {sec.items.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setPreview(item)}
                      aria-label={`Open ${item.label}`}
                      className="group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0a] text-left"
                    >
                      <img
                        src={item.src}
                        alt={item.label}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                      <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                        <div>
                          <div className="font-display text-xs uppercase tracking-[0.2em] text-[#9EFF00]">
                            {item.label}
                          </div>
                          <p className="mt-1 text-xs sm:text-sm text-white/85">{item.caption}</p>
                        </div>
                        <span className="hidden sm:inline font-display text-[10px] text-white/60 group-hover:text-[#9EFF00]">
                          ↗ View
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <AnimatePresence>
        {preview && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${preview.label} preview`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreview(null)}
            className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 backdrop-blur-md p-4"
          >
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label="Close image preview"
              className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/80 text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
            >
              <X size={20} aria-hidden="true" />
            </button>
            <div className="max-w-4xl w-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
              <img
                src={preview.full}
                alt={preview.label}
                className="max-h-[75vh] w-auto max-w-full rounded-xl border border-white/15 object-contain"
              />
              <div className="mt-4 text-center">
                <div className="font-display text-xs uppercase tracking-[0.22em] text-[#9EFF00]">
                  {preview.label}
                </div>
                <p className="mt-1 text-sm text-white/75">{preview.caption}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </SiteLayout>
  );
}

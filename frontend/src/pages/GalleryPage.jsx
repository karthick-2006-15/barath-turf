import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import SiteLayout from '../components/layout/SiteLayout';

const SECTIONS = [
  {
    id: 'exterior',
    title: 'Exterior View',
    subtitle: 'Covered high-clearance steel roof, enclosed netting, and paved arena entry.',
    items: [
      {
        src: '/apex-arena-exterior.webp',
        full: '/apex-arena-exterior.webp',
        label: 'Exterior View',
        alt: 'Apex Sports Arena exterior view showing the covered turf enclosure, floodlights, and football goal',
        caption: 'Walk-in view of Apex Sports Arena showing the paved entry, covered roof, floodlights, and artificial turf.',
        objectPos: 'object-[50%_58%]',
      },
    ],
  },
  {
    id: 'interior',
    title: 'Indoor Turf View',
    subtitle: 'Striped artificial turf playing pitch under bright overhead floodlights.',
    items: [
      {
        src: '/apex-arena-interior.webp',
        full: '/apex-arena-interior.webp',
        label: 'Indoor Turf View',
        alt: 'Apex Sports Arena indoor view showing the striped artificial turf, cricket stumps, and APEX branding',
        caption: 'Inside the playing area featuring dual-tone striped synthetic turf, cricket stumps, boundary markings, and APEX backdrop.',
        objectPos: 'object-[50%_54%]',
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

  const visibleItems =
    activeFilter === 'all'
      ? SECTIONS.flatMap((s) => s.items)
      : SECTIONS.filter((s) => s.id === activeFilter).flatMap((s) => s.items);
  const activeSection = SECTIONS.find((s) => s.id === activeFilter);

  return (
    <SiteLayout>
      <section className="py-7 md:py-12">
        <div className="apex-container">
          <div className="flex flex-col gap-3 border-b border-white/10 pb-4 md:pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="font-sans text-xs font-medium text-[#9EFF00]">
                Inside Apex Sports Arena
              </div>
              <h1
                className="mt-1.5 font-heading font-bold leading-[1.08] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.55rem, 3.4vw, 2.5rem)' }}
              >
                Arena <span className="text-[#9EFF00]">Gallery</span>
              </h1>
              <p className="mt-2 text-sm text-white/70 leading-relaxed">
                Real views of Apex Sports Arena — exterior entrance and indoor artificial turf playing area.
              </p>
            </div>

            <Link
              to="/book"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-2.5 font-heading text-sm font-semibold text-black"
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
              className={`min-h-[40px] rounded-full border px-3.5 py-1.5 font-heading text-xs font-semibold ${
                activeFilter === 'all'
                  ? 'border-[#9EFF00] bg-[#9EFF00] text-black'
                  : 'border-white/15 bg-[#0a0a0a] text-white/80 hover:border-white/40'
              }`}
            >
              All Views
            </button>
            {SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveFilter(sec.id)}
                className={`min-h-[40px] rounded-full border px-3.5 py-1.5 font-heading text-xs font-semibold ${
                  activeFilter === sec.id
                    ? 'border-[#9EFF00] bg-[#9EFF00] text-black'
                    : 'border-white/15 bg-[#0a0a0a] text-white/80 hover:border-white/40'
                }`}
              >
                {sec.title}
              </button>
            ))}
          </div>

          {activeSection && (
            <div className="mt-6">
              <h2 className="font-heading text-lg sm:text-xl font-bold text-white">
                {activeSection.title}
              </h2>
              <p className="mt-0.5 text-sm text-white/65">{activeSection.subtitle}</p>
            </div>
          )}

          {/* Gallery Cards */}
          <div
            className={`mt-5 grid grid-cols-1 gap-4 md:gap-5 ${
              visibleItems.length > 1 ? 'sm:grid-cols-2' : 'max-w-xl'
            }`}
          >
            {visibleItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setPreview(item)}
                aria-label={`Open ${item.label}`}
                className="group relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0a] text-left hover:border-[#9EFF00]/50 transition-colors"
              >
                <img
                  src={item.src}
                  alt={item.alt || item.label}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full object-cover ${item.objectPos || 'object-center'} transition-transform duration-500 group-hover:scale-105`}
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                  <div>
                    <div className="font-heading text-sm font-semibold text-[#9EFF00]">
                      {item.label}
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-white/85">{item.caption}</p>
                  </div>
                  <span className="hidden sm:inline shrink-0 font-sans text-xs font-medium text-white/75 group-hover:text-[#9EFF00]">
                    ↗ View
                  </span>
                </div>
              </button>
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
                <div className="font-heading text-sm font-semibold text-[#9EFF00]">
                  {preview.label}
                </div>
                <p className="mt-1 text-sm text-white/80">{preview.caption}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </SiteLayout>
  );
}

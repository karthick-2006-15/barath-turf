import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  CalendarCheck,
  CreditCard,
  MapPin,
  ShieldCheck,
  Smartphone,
  Target,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { getTurfDirectionsUrl } from '../../lib/venue';

const HIGHLIGHTS = [
  {
    icon: Trophy,
    tag: '5v5 & 7v7 Synthetic Pitch',
    title: 'Football Turf',
    description:
      'Match-grade synthetic turf engineered for fast 5v5 and 7v7 action, corporate matches, and weekend fixtures.',
  },
  {
    icon: Target,
    tag: 'Bowling Machine Setup',
    title: 'Cricket Nets',
    description:
      'Regulation cricket practice lanes with consistent all-weather bounce for solo drills and squad net sessions.',
  },
  {
    icon: Smartphone,
    tag: 'Open 24/7, 365 Days',
    title: 'Online Slot Booking',
    description:
      'Check live hourly availability across morning and night floodlit windows and lock your game in seconds.',
  },
  {
    icon: ShieldCheck,
    tag: '30% Advance or 100% Full',
    title: 'Secure Online Payments',
    description:
      'Checkout via Razorpay with instant booking confirmation, downloadable PDF receipt, 1,200-lux floodlights, showers, and free parking.',
  },
];

const STEPS = [
  {
    num: '01',
    icon: CalendarCheck,
    title: 'Select Your Slot',
    description: 'Choose your preferred date and available playing time.',
  },
  {
    num: '02',
    icon: UserCheck,
    title: 'Enter Your Details',
    description: 'Provide your name and WhatsApp number.',
  },
  {
    num: '03',
    icon: CreditCard,
    title: 'Confirm Your Booking',
    description: 'Choose 30% advance or 100% full payment through Razorpay.',
  },
];

const GALLERY_PREVIEW = [
  {
    src: '/apex-arena-exterior.webp',
    category: 'Exterior View',
    label: 'Covered Arena & Entry',
    alt: 'Apex Sports Arena exterior view showing the covered turf enclosure, floodlights, and football goal',
    objectPos: 'object-[50%_62%]',
  },
  {
    src: '/apex-arena-interior.webp',
    category: 'Indoor Turf View',
    label: 'Artificial Turf Pitch',
    alt: 'Apex Sports Arena indoor view showing the striped artificial turf, cricket stumps, and APEX branding',
    objectPos: 'object-[50%_56%]',
  },
];

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

export function HomeHero({ availableCount, loading }) {
  const prefersReducedMotion = useReducedMotion();
  const directionsUrl = getTurfDirectionsUrl();

  return (
    <section
      aria-label="Apex Sports Arena hero"
      className="relative overflow-hidden border-b border-white/10 bg-black text-white"
    >
      {/* Authentic exterior arena photograph with dark gradient scrim */}
      <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
        <img
          src="/apex-arena-exterior.webp"
          alt="Apex Sports Arena exterior view with covered floodlit artificial turf"
          fetchpriority="high"
          decoding="async"
          className="h-full w-full object-cover object-[50%_62%] opacity-50 contrast-110"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.78) 55%, rgba(0,0,0,0.98) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_30%,rgba(158,255,0,0.16),transparent_58%)]" />
      </div>

      {/* Subtle grid accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(#9EFF00 1px, transparent 1px), linear-gradient(90deg, #9EFF00 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <div className="apex-container relative z-10 py-6 sm:py-8 md:py-9">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between"
        >
          <div className="max-w-3xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#9EFF00]/40 bg-[#9EFF00]/10 px-3 py-1 font-sans text-xs font-medium text-[#9EFF00]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9EFF00]" aria-hidden="true" />
              <span>Apex Sports Arena · Guduvancheri · 24/7</span>
            </div>

            <h1
              className="mt-2.5 font-futuristic font-bold uppercase leading-[1.06] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.65rem, 3.8vw, 3.1rem)' }}
            >
              YOUR GAME. <span className="text-[#9EFF00]">YOUR FIELD.</span>{' '}
              <span className="block sm:inline text-white">YOUR MOMENT.</span>
            </h1>

            <p className="mt-2.5 max-w-xl text-sm sm:text-base text-white/80 leading-relaxed">
              Find your perfect playing slot and book your game online.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('quick-booking')}
                data-testid="hero-book-slot-btn"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 sm:px-6 py-2.5 font-heading text-sm font-semibold text-black shadow-[0_0_24px_rgba(158,255,0,0.28)] transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <span>Book Your Slot</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>

              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Get Turf Directions on Google Maps"
                data-testid="hero-directions-btn"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#9EFF00]/55 bg-black/55 px-5 py-2.5 font-heading text-sm font-semibold text-white transition-all hover:border-[#9EFF00] hover:bg-[#9EFF00]/10 hover:text-[#9EFF00] active:scale-[0.98]"
              >
                <MapPin size={14} className="text-[#9EFF00]" aria-hidden="true" />
                <span>Get Turf Directions</span>
              </a>
            </div>
          </div>

          {/* Compact live arena pulse bar */}
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5 lg:w-[360px] shrink-0">
            <div className="rounded-xl border border-white/15 bg-black/75 backdrop-blur-md p-2.5 sm:p-3">
              <div className="font-sans text-[11px] font-medium text-white/60">
                Live Open
              </div>
              <div className="mt-1 font-heading text-lg sm:text-xl font-bold tabular-nums text-[#9EFF00]">
                {loading ? '…' : `${availableCount}`}
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/75 backdrop-blur-md p-2.5 sm:p-3">
              <div className="font-sans text-[11px] font-medium text-white/60">
                Lock Slot
              </div>
              <div className="mt-1 font-heading text-lg sm:text-xl font-bold tabular-nums text-white">
                30% <span className="font-sans text-xs font-medium text-white/65">Adv</span>
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/75 backdrop-blur-md p-2.5 sm:p-3">
              <div className="font-sans text-[11px] font-medium text-white/60">
                Schedule
              </div>
              <div className="mt-1 font-heading text-lg sm:text-xl font-bold tabular-nums text-white">
                24/7
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export function ArenaHighlights() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      id="arena-highlights"
      className="border-t border-white/10 bg-black py-8 sm:py-10 md:py-12"
    >
      <div className="apex-container">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between mb-5 md:mb-6">
          <div>
            <div className="font-sans text-xs font-medium tracking-wide text-[#9EFF00]">
              Built For Players
            </div>
            <h2
              className="mt-1 font-heading font-bold leading-[1.15] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.35rem, 2.6vw, 2rem)' }}
            >
              Arena <span className="text-[#9EFF00]">Highlights</span>
            </h2>
          </div>
          <Link
            to="/about"
            className="inline-flex min-h-[36px] items-center gap-1.5 font-heading text-xs font-semibold text-white/75 hover:text-[#9EFF00] transition-colors"
          >
            <span>More About Apex</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.35 }}
            className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#080808] lg:col-span-5"
          >
            <div className="relative aspect-[4/3] lg:aspect-auto lg:h-full min-h-[240px] w-full overflow-hidden">
              <img
                src="/apex-arena-interior.webp"
                alt="Apex Sports Arena indoor artificial turf pitch under overhead floodlights"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover object-[50%_56%]"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4">
                <div className="font-sans text-xs font-medium text-[#9EFF00]">
                  Indoor Turf View
                </div>
                <div className="mt-0.5 font-heading text-base font-semibold text-white">
                  Striped Artificial Turf &amp; Floodlit Roof
                </div>
              </div>
            </div>
          </motion.div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:gap-4 lg:col-span-7">
            {HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.04 }}
                  className="rounded-2xl border border-white/10 bg-[#080808] p-4 sm:p-5 hover:border-[#9EFF00]/45 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 text-[#9EFF00]">
                      <Icon size={18} aria-hidden="true" />
                    </div>
                    <span className="font-sans text-[11px] font-medium text-white/55 text-right">
                      {item.tag}
                    </span>
                  </div>
                  <h3 className="mt-3.5 font-heading text-base font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-white/70 leading-relaxed">
                    {item.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowBookingWorks() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      id="how-it-works"
      className="border-t border-white/10 bg-[#050505] py-8 sm:py-10 md:py-12"
    >
      <div className="apex-container">
        <div className="mb-5 md:mb-6">
          <div className="font-sans text-xs font-medium tracking-wide text-[#9EFF00]">
            Fast 3-Step Flow
          </div>
          <h2
            className="mt-1 font-heading font-bold leading-[1.15] tracking-tight text-white"
            style={{ fontSize: 'clamp(1.35rem, 2.6vw, 2rem)' }}
          >
            How Booking <span className="text-[#9EFF00]">Works</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3 md:gap-4">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <motion.div
                key={step.num}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.05 }}
                className="relative rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-sm font-bold tabular-nums text-[#9EFF00]">
                    {step.num}
                  </span>
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#9EFF00]">
                    <Icon size={16} aria-hidden="true" />
                  </div>
                </div>
                <h3 className="mt-3 font-heading text-base font-semibold tracking-tight text-white">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm text-white/70 leading-relaxed">
                  {step.description}
                </p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PricingPreview({ isWeekend, rates, advancePercent = 30 }) {
  const tiers = [
    {
      name: 'Weekday Morning',
      schedule: 'Mon – Fri · 07 AM – 05 PM',
      price: !isWeekend && rates?.morning ? rates.morning : 700,
      isLiveToday: !isWeekend,
    },
    {
      name: 'Weekday Night',
      schedule: 'Mon – Fri · 05 PM – 07 AM',
      price: !isWeekend && rates?.night ? rates.night : 900,
      isLiveToday: !isWeekend,
    },
    {
      name: 'Weekend Morning',
      schedule: 'Sat – Sun · 07 AM – 05 PM',
      price: isWeekend && rates?.morning ? rates.morning : 800,
      isLiveToday: isWeekend,
    },
    {
      name: 'Weekend Night',
      schedule: 'Sat – Sun · 05 PM – 07 AM',
      price: isWeekend && rates?.night ? rates.night : 1000,
      isLiveToday: isWeekend,
    },
  ];

  return (
    <section
      id="pricing-preview"
      className="border-t border-white/10 bg-black py-8 sm:py-10 md:py-12"
    >
      <div className="apex-container">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5 md:mb-6">
          <div>
            <div className="font-sans text-xs font-medium tracking-wide text-[#9EFF00]">
              Flat Hourly Rates
            </div>
            <h2
              className="mt-1 font-heading font-bold leading-[1.15] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.35rem, 2.6vw, 2rem)' }}
            >
              Transparent <span className="text-[#9EFF00]">Pricing</span>
            </h2>
          </div>

          <Link
            to="/pricing"
            data-testid="view-full-pricing-btn"
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full border border-[#9EFF00]/50 bg-[#9EFF00]/10 px-4 py-2 font-heading text-xs sm:text-sm font-semibold text-[#9EFF00] hover:bg-[#9EFF00] hover:text-black transition-colors"
          >
            <span>View Full Pricing</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 md:gap-4">
          {tiers.map((tier) => {
            const adv = Math.round(tier.price * (advancePercent / 100));
            return (
              <div
                key={tier.name}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between ${
                  tier.isLiveToday
                    ? 'border-[#9EFF00]/50 bg-[#0b0b0b]'
                    : 'border-white/10 bg-[#080808]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 min-h-[22px]">
                    <span className="font-sans text-xs font-medium text-white/60">
                      Hourly Slot
                    </span>
                    {tier.isLiveToday && (
                      <span className="rounded-full border border-[#9EFF00]/50 bg-[#9EFF00]/15 px-2.5 py-0.5 font-sans text-[11px] font-medium text-[#9EFF00]">
                        Selected Day
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 font-heading text-base font-semibold text-white">
                    {tier.name}
                  </h3>
                  <p className="mt-0.5 text-xs sm:text-sm text-white/60">{tier.schedule}</p>

                  <div className="mt-3.5 flex items-baseline gap-1.5">
                    <span className="font-heading text-2xl sm:text-3xl font-bold tabular-nums text-[#9EFF00]">
                      ₹{tier.price.toLocaleString('en-IN')}
                    </span>
                    <span className="font-sans text-xs text-white/55">/ hour</span>
                  </div>
                </div>

                <div className="mt-3.5 border-t border-white/10 pt-2.5 flex items-center justify-between font-sans text-xs font-medium tabular-nums text-white/70">
                  <span>{advancePercent}% Advance: ₹{adv}</span>
                  <span>Full: ₹{tier.price.toLocaleString('en-IN')}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function GalleryPreview() {
  return (
    <section
      id="gallery-preview"
      className="border-t border-white/10 bg-[#050505] py-8 sm:py-10 md:py-12"
    >
      <div className="apex-container">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5 md:mb-6">
          <div>
            <div className="font-sans text-xs font-medium tracking-wide text-[#9EFF00]">
              Inside The Arena
            </div>
            <h2
              className="mt-1 font-heading font-bold leading-[1.15] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.35rem, 2.6vw, 2rem)' }}
            >
              Arena <span className="text-[#9EFF00]">Gallery</span>
            </h2>
          </div>

          <Link
            to="/gallery"
            data-testid="view-full-gallery-btn"
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-4 py-2 font-heading text-xs sm:text-sm font-semibold text-white hover:border-[#9EFF00] hover:text-[#9EFF00] transition-colors"
          >
            <span>Explore Full Gallery</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:gap-4">
          {GALLERY_PREVIEW.map((item) => (
            <Link
              key={item.label}
              to="/gallery"
              className="group overflow-hidden rounded-2xl border border-white/10 bg-[#0a0a0a] hover:border-[#9EFF00]/50 transition-colors"
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-black">
                <img
                  src={item.src}
                  alt={item.alt || item.label}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full object-cover ${item.objectPos || 'object-center'} transition-transform duration-500 group-hover:scale-105`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3">
                  <div className="font-sans text-xs font-medium text-[#9EFF00]">
                    {item.category}
                  </div>
                  <div className="mt-0.5 font-heading text-sm font-semibold text-white truncate">
                    {item.label}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCtaSection({ selectedCount = 0, onBookClick }) {
  return (
    <section
      id="ready-cta"
      className="border-t border-white/10 bg-[radial-gradient(circle_at_50%_50%,rgba(158,255,0,0.12),transparent_65%)] bg-black py-10 sm:py-12 md:py-14"
    >
      <div className="apex-container text-center">
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#9EFF00]/30 bg-[#080808]/90 px-5 py-7 sm:px-8 sm:py-9">
          <div className="font-sans text-xs font-medium tracking-wide text-[#9EFF00]">
            Apex Sports Arena · Chennai
          </div>
          <h2
            className="mt-2 font-futuristic font-bold uppercase leading-[1.12] tracking-tight text-white"
            style={{ fontSize: 'clamp(1.4rem, 3vw, 2.2rem)' }}
          >
            READY TO OWN <span className="text-[#9EFF00]">THE FIELD?</span>
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-white/75">
            Book your next game at Apex Sports Arena.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {selectedCount > 0 && onBookClick ? (
              <button
                type="button"
                onClick={onBookClick}
                data-testid="final-cta-book-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-6 py-3 font-heading text-sm font-semibold text-black shadow-[0_0_24px_rgba(158,255,0,0.28)] hover:scale-[1.02] transition-transform"
              >
                <span>Book Selected Slots ({selectedCount})</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <Link
                to="/book"
                data-testid="final-cta-book-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-6 py-3 font-heading text-sm font-semibold text-black shadow-[0_0_24px_rgba(158,255,0,0.28)] hover:scale-[1.02] transition-transform"
              >
                <span>Book Your Slot</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

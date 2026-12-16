import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, MapPin, Shield, Smartphone, Trophy, Zap } from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';

const FEATURES = [
  {
    icon: Trophy,
    title: 'FIFA-Standard Football Turfs',
    description: '5v5 & 7v7 synthetic grass pitches engineered for consistent grip and fast play.',
  },
  {
    icon: Zap,
    title: '1,200-Lux 24/7 Floodlights',
    description: 'Stadium-grade LED floodlights for crystal-clear visibility from 5 PM to 7 AM.',
  },
  {
    icon: Shield,
    title: 'Cricket Nets & Facilities',
    description: 'Regulation cricket practice nets with bowling machines, clean changing rooms, lockers, showers, and CCTV-monitored free parking.',
  },
  {
    icon: Clock,
    title: 'Always Open — 24/7, 365 Days',
    description: 'Whether it is a 2:00 AM kickabout or a sunrise training session, the pitch is ready.',
  },
  {
    icon: Smartphone,
    title: 'Instant Online Booking',
    description: 'Check live slot availability, pay 30% advance or full amount via Razorpay, and get an instant PDF receipt.',
  },
  {
    icon: MapPin,
    title: 'Guduvancheri, Maraimalai Nagar',
    description: 'Located on Maragatham Street, Guduvancheri (603202) — serving players, teams, and weekend leagues across South Chennai.',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'Best turf in Chennai. Booked at 2am, the lights were on, the pitch was ready. That never happens anywhere else.',
    who: 'Karthik R.',
    role: 'Regular · Sundays 6pm',
  },
  {
    quote:
      'Booking is one screen. No calls, no back-and-forth. We book Friday nights three weeks out and never worry about it.',
    who: 'Arun M.',
    role: 'Team captain · APX FC',
  },
  {
    quote:
      '7v7 is proper size. Cricket nets are actually usable. And the shower works — that’s the real bar.',
    who: 'Priya S.',
    role: 'Weekend league organiser',
  },
];

export default function AboutPage() {
  return (
    <SiteLayout>
      <section className="py-7 md:py-12">
        <div className="apex-container">
          {/* Intro */}
          <div className="grid grid-cols-1 gap-6 border-b border-white/10 pb-7 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="font-sans text-xs font-medium text-[#9EFF00]">
                Est. 2025 · Chennai, Tamil Nadu
              </div>
              <h1
                className="mt-1.5 font-heading font-bold leading-[1.08] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.55rem, 3.4vw, 2.6rem)' }}
              >
                About <span className="text-[#9EFF00]">Apex Sports Arena</span>
              </h1>
              <p className="mt-2.5 text-sm md:text-base text-white/75 leading-relaxed max-w-2xl">
                Apex Sports Arena is Chennai&apos;s 24-hour multi-sport destination for football and
                cricket players. We built one place with one rule — the turf is always ready,
                floodlit to 1,200 lux, with flat hourly pricing and instant online reservations.
              </p>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 md:gap-3">
                {[
                  { k: '500+', v: 'Teams Played' },
                  { k: '24/7', v: 'Open Always' },
                  { k: '4.9★', v: 'Player Rating' },
                  { k: '2', v: 'Core Sports' },
                ].map((stat) => (
                  <div key={stat.v} className="rounded-xl border border-white/10 bg-[#0a0a0a] p-3">
                    <div className="font-heading text-xl font-bold tabular-nums text-[#9EFF00]">{stat.k}</div>
                    <div className="mt-0.5 font-sans text-xs font-medium text-white/60">
                      {stat.v}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link
                  to="/book"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#9EFF00] px-5 py-2.5 font-heading text-sm font-semibold text-black"
                >
                  <span>Book a Slot</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link
                  to="/pricing"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/25 px-5 py-2.5 font-heading text-sm font-semibold text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
                >
                  View Pricing
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0a]">
                <img
                  src="/apex-arena-interior.webp"
                  alt="Apex Sports Arena indoor striped artificial turf with cricket stumps and APEX branding"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-[50%_56%]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              </div>
            </div>
          </div>

          {/* Why Choose Apex */}
          <div className="mt-7">
            <h2 className="font-heading text-lg sm:text-xl font-bold text-white">
              Facilities &amp; <span className="text-[#9EFF00]">Standards</span>
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 md:gap-4">
              {FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.title}
                    className="rounded-2xl border border-white/10 bg-[#080808] p-4 md:p-5"
                  >
                    <Icon size={20} className="text-[#9EFF00]" aria-hidden="true" />
                    <h3 className="mt-2.5 font-heading text-base font-semibold text-white">{f.title}</h3>
                    <p className="mt-1.5 text-sm text-white/70 leading-relaxed">{f.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Player Voices */}
          <div className="mt-8 border-t border-white/10 pt-7">
            <h2 className="font-heading text-lg sm:text-xl font-bold text-white">
              What Regulars <span className="text-[#9EFF00]">Say</span>
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-3 md:gap-4">
              {TESTIMONIALS.map((t) => (
                <figure
                  key={t.who}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#080808] p-4 md:p-5"
                >
                  <blockquote className="text-sm text-white/85 leading-relaxed">
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>
                  <figcaption className="mt-3 border-t border-white/10 pt-2.5">
                    <div className="font-heading text-sm font-semibold text-white">{t.who}</div>
                    <div className="text-xs text-white/55">{t.role}</div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

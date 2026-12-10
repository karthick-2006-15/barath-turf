import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';

const TIERS = [
  {
    name: 'Weekday Morning',
    schedule: 'Mon – Fri · 07:00 AM – 05:00 PM',
    price: 700,
    advance: 210,
    balance: 490,
    badge: 'Best Value',
  },
  {
    name: 'Weekday Night',
    schedule: 'Mon – Fri · 05:00 PM – 07:00 AM',
    price: 900,
    advance: 270,
    balance: 630,
    badge: 'Popular',
  },
  {
    name: 'Weekend Morning',
    schedule: 'Sat – Sun · 07:00 AM – 05:00 PM',
    price: 800,
    advance: 240,
    balance: 560,
    badge: null,
  },
  {
    name: 'Weekend Night',
    schedule: 'Sat – Sun · 05:00 PM – 07:00 AM',
    price: 1000,
    advance: 300,
    balance: 700,
    badge: 'Prime Time',
  },
];

export default function PricingPage() {
  return (
    <SiteLayout>
      <section className="py-7 md:py-12">
        <div className="apex-container">
          {/* Header */}
          <div className="flex flex-col gap-3 border-b border-white/10 pb-4 md:pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="font-display text-[10px] uppercase tracking-[0.26em] text-[#9EFF00]">
                Transparent Hourly Rates
              </div>
              <h1
                className="mt-1.5 font-display font-black leading-[1.04] tracking-tight text-white"
                style={{ fontSize: 'clamp(1.55rem, 3.4vw, 2.5rem)' }}
              >
                Flat Rates. <span className="text-[#9EFF00]">Zero Surprises.</span>
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs sm:text-sm text-white/65">
                Every hourly slot includes football turf, cricket practice nets, 1,200-lux floodlights,
                changing rooms, showers, and parking.
              </p>
            </div>

            <Link
              to="/book"
              data-testid="pricing-book-now-btn"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black transition-transform hover:scale-[1.02]"
            >
              <span>Book Now</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {/* Pricing Cards */}
          <div className="mt-5 md:mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 md:gap-4">
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-4 md:p-5 ${
                  tier.badge
                    ? 'border-[#9EFF00]/45 bg-[#0a0a0a]'
                    : 'border-white/15 bg-[#080808]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 min-h-[24px]">
                    <span className="font-display text-[10px] uppercase tracking-[0.16em] text-white/60">
                      Per Hour
                    </span>
                    {tier.badge && (
                      <span className="rounded-full border border-[#9EFF00]/60 bg-[#9EFF00]/10 px-2.5 py-0.5 font-display text-[9px] font-bold uppercase tracking-[0.14em] text-[#9EFF00]">
                        {tier.badge}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2.5 font-display text-lg font-black text-white">{tier.name}</h2>
                  <p className="mt-0.5 text-xs text-white/60">{tier.schedule}</p>

                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-display text-3xl font-black text-[#9EFF00]">
                      ₹{tier.price}
                    </span>
                    <span className="text-xs text-white/50">/ hour</span>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-white/65">30% Advance online</span>
                      <span className="font-bold text-white">₹{tier.advance}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/65">70% Pay at venue</span>
                      <span className="font-semibold text-white/85">₹{tier.balance}</span>
                    </div>
                  </div>
                </div>

                <Link
                  to="/book"
                  className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.03] px-4 py-2 font-display text-[10px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:border-[#9EFF00] hover:bg-[#9EFF00] hover:text-black"
                >
                  <span>Select Slot</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>

          {/* Payment Split & Policies */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 md:gap-5">
            <div className="rounded-2xl border border-white/15 bg-[#080808] p-4 md:p-5">
              <div className="flex items-center gap-2 font-display text-xs uppercase tracking-[0.18em] text-[#9EFF00]">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>How Payment Works</span>
              </div>
              <ul className="mt-3 space-y-2.5 text-xs sm:text-sm text-white/75 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">30% Online Advance:</strong> Paid via Razorpay
                    (UPI, Cards, Netbanking). Your booking is confirmed only after backend gateway
                    verification.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">70% Balance at Venue:</strong> Settled directly at
                    Apex Sports Arena before your session starts.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">Weekly Repeat Option:</strong> Reserve the same
                    day and slot for up to 4 weeks; any already-booked weeks are skipped automatically.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-white/15 bg-[#080808] p-4 md:p-5">
              <div className="flex items-center gap-2 font-display text-xs uppercase tracking-[0.18em] text-[#9EFF00]">
                <Clock size={15} aria-hidden="true" />
                <span>Booking &amp; Cancellation Policy</span>
              </div>
              <ul className="mt-3 space-y-2.5 text-xs sm:text-sm text-white/75 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">15-Minute Checkout Hold:</strong> When Razorpay
                    checkout opens, your selected slots are temporarily reserved for 15 minutes.
                    Unpaid holds expire and release automatically.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">Dismissed or Failed Checkouts:</strong> Closing
                    checkout or failed transactions immediately release the slot hold so you can
                    retry without duplicate bookings.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#9EFF00]" aria-hidden="true" />
                  <span>
                    <strong className="text-white">Confirmed Booking Cancellations:</strong> Reach
                    our desk at{' '}
                    <a href="tel:+919361932501" className="text-[#9EFF00] underline">
                      +91 93619 32501
                    </a>{' '}
                    or WhatsApp; staff cancellation frees the slot back to live availability.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

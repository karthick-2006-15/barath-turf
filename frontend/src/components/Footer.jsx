import React from 'react';
import { Link } from 'react-router-dom';

const FOOTER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/book', label: 'Book Now' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact' },
];

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative bg-black border-t border-white/10">
      <div className="apex-container pt-7 pb-5 md:pt-9 md:pb-6">
        <div className="grid grid-cols-1 gap-6 pb-6 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link to="/" className="inline-flex items-center gap-2">
              <div className="relative h-5 w-5 shrink-0" aria-hidden="true">
                <div className="absolute inset-0 rotate-45 border-2 border-[#9EFF00]" />
                <div className="absolute inset-[5px] rotate-45 bg-[#9EFF00]" />
              </div>
              <span className="font-futuristic text-sm font-bold tracking-[0.08em] text-white">
                APEX <span className="text-[#9EFF00]">SPORTS ARENA</span>
              </span>
            </Link>
            <p className="mt-2.5 text-sm text-white/70 leading-relaxed max-w-md">
              Chennai&apos;s 24-hour floodlit football turf &amp; cricket nets. Live slot availability,
              30% advance or 100% online via Razorpay, and instant confirmation.
            </p>
          </div>

          <div className="md:col-span-3">
            <div className="font-heading text-xs font-semibold uppercase tracking-[0.08em] text-white/60 mb-2">
              Navigate
            </div>
            <ul className="grid grid-cols-3 md:grid-cols-2 gap-x-3 gap-y-0.5 text-sm text-white/80 font-sans">
              {FOOTER_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-flex min-h-[36px] items-center hover:text-[#9EFF00] transition-colors"
                  >
                    → {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <div className="font-heading text-xs font-semibold uppercase tracking-[0.08em] text-white/60 mb-2">
              Facilities &amp; Hours
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-1.5 text-sm text-white/75 leading-relaxed font-sans">
              <li>⚽ 5v5 &amp; 7v7 Football Turfs · 🏏 Cricket Nets</li>
              <li>💡 1,200-lux Floodlights · 🚿 Showers &amp; Lockers</li>
              <li>🚗 Free Parking · 24/7 CCTV · Guduvancheri, Maraimalai Nagar 603202</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs sm:text-sm text-white/60 font-sans">
          <div>© {year} Apex Sports Arena · Guduvancheri, TN 603202.</div>
          <div className="flex flex-wrap items-center gap-4 font-medium">
            <a
              href="tel:+919361932501"
              className="inline-flex min-h-[36px] items-center hover:text-[#9EFF00] transition-colors"
            >
              +91 93619 32501
            </a>
            <a
              href="https://wa.me/919361932501"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center hover:text-[#9EFF00] transition-colors"
            >
              WhatsApp
            </a>
            <a
              href="https://maps.app.goo.gl/XNDL1EtN2WNawEwu5"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center hover:text-[#9EFF00] transition-colors"
            >
              Directions
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

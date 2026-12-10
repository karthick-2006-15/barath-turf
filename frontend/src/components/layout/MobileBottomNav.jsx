import React from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarCheck, Home, Image, IndianRupee, Phone } from 'lucide-react';

const ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/book', label: 'Book', icon: CalendarCheck, prominent: true },
  { to: '/pricing', label: 'Pricing', icon: IndianRupee },
  { to: '/gallery', label: 'Gallery', icon: Image },
  { to: '/contact', label: 'Contact', icon: Phone },
];

export default function MobileBottomNav() {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 h-16 border-t border-white/15 bg-black/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-full max-w-lg grid-cols-5 items-center px-1.5">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          if (item.prominent) {
            return (
              <NavLink
                key={item.to}
                to={item.to}
                data-testid="bottom-nav-book"
                className={({ isActive }) =>
                  `mx-auto flex min-h-[48px] w-full max-w-[78px] flex-col items-center justify-center rounded-2xl px-1.5 py-1.5 font-display text-[9px] font-black uppercase tracking-[0.08em] transition-transform active:scale-95 ${
                    isActive
                      ? 'bg-[#9EFF00] text-black shadow-[0_0_20px_rgba(158,255,0,0.4)] ring-2 ring-white/40'
                      : 'bg-[#9EFF00] text-black shadow-[0_0_16px_rgba(158,255,0,0.28)]'
                  }`
                }
              >
                <Icon size={17} strokeWidth={2.5} aria-hidden="true" />
                <span className="mt-0.5 leading-none">{item.label}</span>
              </NavLink>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-testid={`bottom-nav-${item.label.toLowerCase()}`}
              className={({ isActive }) =>
                `flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-[#9EFF00]' : 'text-white/65 hover:text-white'
                }`
              }
            >
              <Icon size={17} aria-hidden="true" />
              <span className="mt-1 leading-none tracking-tight">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

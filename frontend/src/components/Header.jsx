import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, Menu, Phone, X } from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Book Now', to: '/book' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Gallery', to: '/gallery' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
];

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <>
      <header
        className={`sticky top-0 z-50 w-full transition-colors duration-200 ${
          scrolled || open
            ? 'bg-black/95 backdrop-blur-xl border-b border-white/10'
            : 'bg-black/90 backdrop-blur-md border-b border-white/10'
        }`}
      >
        <div className="apex-container flex items-center justify-between gap-2 sm:gap-4 py-1.5">
          {/* Logo lockup */}
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 sm:gap-2.5 min-h-[44px] py-1"
            aria-label="Apex Sports Arena home"
          >
            <div className="relative h-6 w-6 sm:h-7 sm:w-7 shrink-0" aria-hidden="true">
              <div className="absolute inset-0 rotate-45 border-2 border-[#9EFF00]" />
              <div className="absolute inset-[6px] sm:inset-[7px] rotate-45 bg-[#9EFF00]" />
            </div>
            <div className="leading-none">
              <div className="font-display text-xs sm:text-sm font-black tracking-[0.14em] text-white">
                APEX
              </div>
              <div className="font-display text-[8px] sm:text-[9px] tracking-[0.18em] sm:tracking-[0.24em] text-[#9EFF00] whitespace-nowrap">
                SPORTS · ARENA
              </div>
            </div>
          </Link>

          {/* Desktop horizontal navigation */}
          {!isAdminRoute && (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1.5 lg:gap-5 xl:gap-6 font-display text-[9.5px] lg:text-[11px] uppercase tracking-[0.06em] lg:tracking-[0.18em]"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `relative inline-flex min-h-[44px] items-center px-1 lg:px-1.5 whitespace-nowrap transition-colors ${
                      isActive
                        ? 'text-[#9EFF00] font-bold'
                        : 'text-white/75 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span>{item.label}</span>
                      {isActive && (
                        <span className="absolute bottom-2 left-1 right-1 h-0.5 rounded-full bg-[#9EFF00]" />
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          {/* Right actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isAdminRoute ? (
              <Link
                to="/"
                className="inline-flex min-h-[40px] sm:min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 px-4 py-2 font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
              >
                ← Arena Site
              </Link>
            ) : (
              <>
                <Link
                  to="/book"
                  data-testid="header-book-btn"
                  className="inline-flex min-h-[40px] lg:min-h-[42px] items-center gap-1 whitespace-nowrap rounded-full bg-[#9EFF00] px-3 lg:px-4 py-2 font-display text-[9.5px] lg:text-[11px] font-bold uppercase tracking-[0.08em] lg:tracking-[0.12em] text-black transition-transform hover:scale-[1.03] active:scale-[0.98]"
                >
                  <span className="md:hidden lg:inline">Book Now</span>
                  <span className="hidden md:inline lg:hidden">Book</span>
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>

                {/* Mobile drawer toggle for full menu (incl. About & Call) */}
                <button
                  type="button"
                  className="md:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  onClick={() => setOpen((v) => !v)}
                  aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
                  aria-expanded={open}
                  aria-controls="mobile-nav-drawer"
                  data-testid="mobile-menu-toggle"
                >
                  {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile full menu drawer */}
      <AnimatePresence>
        {open && !isAdminRoute && (
          <motion.div
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-x-0 top-[61px] bottom-0 z-40 md:hidden bg-black/98 backdrop-blur-xl px-5 py-6 flex flex-col justify-between overflow-y-auto"
          >
            <nav aria-label="Mobile routes" className="flex flex-col gap-1">
              {NAV_ITEMS.map((item, i) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-[52px] w-full items-center justify-between border-b border-white/10 py-3 font-display text-xl font-black transition-colors ${
                      isActive ? 'text-[#9EFF00]' : 'text-white hover:text-[#9EFF00]'
                    }`
                  }
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-[#9EFF00]/80">0{i + 1}</span>
                </NavLink>
              ))}
            </nav>

            <div className="space-y-4 border-t border-white/15 pt-5 pb-16">
              <Link
                to="/book"
                onClick={() => setOpen(false)}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-6 py-3.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-black"
              >
                Book Your Slot <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-white/65">
                <a
                  href="tel:+919361932501"
                  className="inline-flex min-h-[44px] items-center gap-2 hover:text-[#9EFF00]"
                >
                  <Phone size={14} className="text-[#9EFF00]" aria-hidden="true" />
                  <span>+91 93619 32501</span>
                </a>
                <span className="font-display text-[10px] uppercase tracking-[0.22em] text-white/45">
                  Guduvancheri · Open 24/7
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

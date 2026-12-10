import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import Header from '../Header';
import Footer from '../Footer';
import MobileBottomNav from './MobileBottomNav';

export default function SiteLayout({ children, extraBottomSpace = false }) {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="min-h-screen flex flex-col bg-black text-white">
      <Header />

      <motion.main
        key={location.pathname}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="flex-1"
      >
        {children}
      </motion.main>

      <div className={extraBottomSpace ? 'pb-[132px] md:pb-0' : 'pb-[64px] md:pb-0'}>
        <Footer />
      </div>

      <MobileBottomNav />
    </div>
  );
}

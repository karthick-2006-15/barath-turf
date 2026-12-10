import React, { Suspense, lazy, useEffect } from 'react';
import '@/App.css';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import axios from 'axios';
import SmoothScroll from './components/SmoothScroll';
import Header from './components/Header';
import HomePage from './pages/HomePage';
import SiteLayout from './components/layout/SiteLayout';

const BookPage = lazy(() => import('./pages/BookPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const BookingConfirmation = lazy(() => import('./pages/BookingConfirmation'));
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'));
const AdminBookingsPage = lazy(() => import('./pages/admin/AdminBookingsPage'));
const AdminCalendarPage = lazy(() => import('./pages/admin/AdminCalendarPage'));
const AdminPaymentsPage = lazy(() => import('./pages/admin/AdminPaymentsPage'));
const AdminStaffPage = lazy(() => import('./pages/admin/AdminStaffPage'));
const AdminCustomersPage = lazy(() => import('./pages/admin/AdminCustomersPage'));
const AdminReportsPage = lazy(() => import('./pages/admin/AdminReportsPage'));
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminSettingsPage'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

axios.defaults.withCredentials = true;

function RouteFallback() {
  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-3 px-6">
      <div className="h-9 w-9 rounded-full border-2 border-[#9EFF00]/25 border-t-[#9EFF00] animate-spin" />
      <p className="font-display text-[11px] uppercase tracking-[0.25em] text-white/60">
        Loading Arena…
      </p>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  return (
    <SiteLayout>
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="font-display text-xs uppercase tracking-[0.28em] text-[#9EFF00]">404</div>
        <h1 className="mt-2 font-display text-3xl font-black text-white">Page Not Found</h1>
        <p className="mt-3 text-sm text-white/65">
          The page you requested does not exist. Jump straight to live slot availability below.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-[46px] items-center rounded-full bg-[#9EFF00] px-6 py-2.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
          >
            View Live Slots
          </Link>
          <Link
            to="/book"
            className="inline-flex min-h-[46px] items-center rounded-full border border-white/25 px-6 py-2.5 font-display text-xs uppercase tracking-[0.14em] text-white"
          >
            Book Now
          </Link>
        </div>
      </div>
    </SiteLayout>
  );
}

function AppRouter() {
  const location = useLocation();

  useEffect(() => {
    axios.get(`${API}/`).catch(() => {});
  }, []);

  // Auth callback detection — hash-based, synchronous
  if (location.hash?.includes('session_id=')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <AuthCallback />
      </Suspense>
    );
  }

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/book" element={<BookPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/booking-confirmation/:bookingId" element={<BookingConfirmation />} />
          <Route path="/admin" element={<AdminOverviewPage />} />
          <Route path="/admin/dashboard" element={<AdminOverviewPage />} />
          <Route path="/admin/bookings" element={<AdminBookingsPage />} />
          <Route path="/admin/calendar" element={<AdminCalendarPage />} />
          <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          <Route path="/admin/staff" element={<AdminStaffPage />} />
          <Route path="/admin/customers" element={<AdminCustomersPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>
        <div className="App">
          <BrowserRouter>
            <AppRouter />
          </BrowserRouter>
        </div>
      </SmoothScroll>
    </MotionConfig>
  );
}

export default App;

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { format, parseISO, startOfDay } from 'date-fns';
import { AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import axios from 'axios';
import { timeSlots, getSlotPrice } from '../mock';
import DateSelector from './booking/DateSelector';
import SlotGrid from './booking/SlotGrid';
import CustomerDetailsStep from './booking/CustomerDetailsStep';
import MobileStickySummary from './booking/MobileStickySummary';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const DRAFT_KEY = 'apex_booking_draft';

const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

function readInitialDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function BookingSystem() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const sectionRef = useRef(null);
  const requestSeqRef = useRef(0);
  const initialDraft = useMemo(() => readInitialDraft(), []);

  const [selectedDate, setSelectedDate] = useState(() => {
    if (initialDraft?.date) {
      try {
        const parsed = parseISO(initialDraft.date);
        const today = startOfDay(new Date());
        if (!Number.isNaN(parsed.getTime()) && parsed >= today) {
          return parsed;
        }
      } catch {
        // Fallback to today
      }
    }
    return new Date();
  });

  const [selectedSlots, setSelectedSlots] = useState([]);
  const [filterCategory, setFilterCategory] = useState('all');
  const [bookingDetails, setBookingDetails] = useState(() => ({
    name: initialDraft?.name || '',
    phone: initialDraft?.phone || '',
    notes: initialDraft?.notes || '',
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [availability, setAvailability] = useState({
    unavailable: [],
    booked: [],
    reserved: [],
    blocked: [],
  });
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [recurring, setRecurring] = useState(Boolean(initialDraft?.recurring));
  const [weeks, setWeeks] = useState(initialDraft?.weeks || 4);
  const [bookingView, setBookingView] = useState('slots'); // 'slots' | 'details'
  const [isBookingInView, setIsBookingInView] = useState(false);
  const [pendingBookingId, setPendingBookingId] = useState(() =>
    sessionStorage.getItem('apex_pending_booking_id')
  );

  const fmtAPI = (d) => format(d, 'yyyy-MM-dd');

  // Persist customer draft so navigating steps or retrying payment never loses details
  useEffect(() => {
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          date: fmtAPI(selectedDate),
          slotIds: selectedSlots.map((s) => s.id),
          name: bookingDetails.name,
          phone: bookingDetails.phone,
          notes: bookingDetails.notes,
          recurring,
          weeks,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedDate, selectedSlots, bookingDetails, recurring, weeks]);

  // Observe whether #booking is on screen to control sticky mobile bar visibility
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setIsBookingInView(entry.isIntersecting),
      { threshold: 0.08 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const fetchAvailability = useCallback(async (date, { preserveError = false } = {}) => {
    const reqId = ++requestSeqRef.current;
    const dateStr = fmtAPI(date);
    setLoading(true);
    if (!preserveError) {
      setError(null);
    }

    try {
      const availRes = await axios.get(`${API}/bookings/availability/${dateStr}`);
      if (reqId !== requestSeqRef.current) return;

      const data = availRes.data || {};
      const unavailable = data.unavailable_slots || [];
      let blocked = Array.isArray(data.blocked_slots) ? data.blocked_slots : null;
      const reserved = Array.isArray(data.reserved_slots) ? data.reserved_slots : [];
      let booked = Array.isArray(data.booked_slots) ? data.booked_slots : null;

      if (blocked === null) {
        try {
          const blkRes = await axios.get(`${API}/blocked-slots/${dateStr}`);
          blocked = blkRes.data?.slot_ids || [];
        } catch {
          blocked = [];
        }
      }

      if (booked === null) {
        const blockedSet = new Set(blocked);
        const reservedSet = new Set(reserved);
        booked = unavailable.filter((id) => !blockedSet.has(id) && !reservedSet.has(id));
      }

      setAvailability({ unavailable, booked, reserved, blocked });
      setSelectedSlots((prev) => prev.filter((s) => !unavailable.includes(s.id)));
    } catch {
      if (reqId !== requestSeqRef.current) return;
      setAvailability({ unavailable: [], booked: [], reserved: [], blocked: [] });
      setError('Could not fetch live slot availability. Please tap Refresh.');
    } finally {
      if (reqId === requestSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAvailability(selectedDate);
  }, [selectedDate, fetchAvailability]);

  const handleDateChange = (newDate) => {
    if (!newDate) return;
    if (fmtAPI(newDate) !== fmtAPI(selectedDate)) {
      setSelectedSlots([]);
      setBookingView('slots');
      setSelectedDate(newDate);
    }
  };

  const toggleSlot = (slot) => {
    if (availability.unavailable.includes(slot.id)) return;
    setError(null);
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.id === slot.id);
      const next = exists ? prev.filter((s) => s.id !== slot.id) : [...prev, slot];
      return [...next].sort((a, b) => a.id - b.id);
    });
  };

  const removeSlot = (slotId) => {
    setSelectedSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const totalPerWeek = selectedSlots.reduce(
    (sum, s) => sum + getSlotPrice(selectedDate, s.slot),
    0
  );
  const advancePerWeek = Math.round(totalPerWeek * 0.3);
  const dow = selectedDate.getDay();
  const isWeekend = dow === 0 || dow === 6;

  const displayTotal = recurring ? totalPerWeek * weeks : totalPerWeek;
  const displayAdvance = recurring ? advancePerWeek * weeks : advancePerWeek;
  const displayBalance = displayTotal - displayAdvance;

  const handleContinueToDetails = () => {
    if (selectedSlots.length === 0) {
      setError('Please select at least one available time slot to continue.');
      return;
    }
    setError(null);
    setBookingView('details');
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFieldChange = (field, value) => {
    setBookingDetails((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (error) setError(null);
  };

  const validateForm = () => {
    const nextErrors = {};
    if (!bookingDetails.name || bookingDetails.name.trim().length < 2) {
      nextErrors.name = 'Please enter your full name (at least 2 characters).';
    }
    const digits = (bookingDetails.phone || '').replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) {
      nextErrors.phone = 'Please enter a valid 10-digit mobile number.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleProceedToPay = async (e) => {
    if (e) e.preventDefault();
    setError(null);

    if (selectedSlots.length === 0) {
      setError('Please select at least one time slot.');
      setBookingView('slots');
      return;
    }

    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        setError('Unable to load Razorpay Checkout. Please check your internet connection and retry.');
        setSubmitting(false);
        return;
      }

      const orderRes = await axios.post(`${API}/payments/razorpay/create-order`, {
        customer_name: bookingDetails.name.trim(),
        customer_phone: bookingDetails.phone.trim(),
        booking_date: fmtAPI(selectedDate),
        slot_ids: selectedSlots.map((s) => s.id),
        special_notes: bookingDetails.notes || '',
        recurring: recurring && weeks > 1,
        weeks: recurring ? Math.min(weeks, 4) : 1,
      });

      const orderData = orderRes.data;
      sessionStorage.setItem('apex_pending_booking_id', orderData.booking_id);
      setPendingBookingId(orderData.booking_id);

      let paymentCompleted = false;

      const options = {
        key: orderData.razorpay_key_id,
        amount: orderData.amount_paise,
        currency: orderData.currency || 'INR',
        name: 'Apex Sports Arena',
        description: `Booking ${orderData.booking_id} · 30% Advance`,
        order_id: orderData.razorpay_order_id,
        prefill: {
          name: bookingDetails.name.trim(),
          contact: bookingDetails.phone.trim(),
        },
        notes: {
          booking_id: orderData.booking_id,
        },
        theme: {
          color: '#9EFF00',
        },
        handler: function (response) {
          paymentCompleted = true;
          navigate(`/booking-confirmation/${orderData.booking_id}`, {
            state: { verifyPayload: response },
          });
        },
        modal: {
          ondismiss: async function () {
            if (paymentCompleted) return;
            try {
              const cancelRes = await axios.post(
                `${API}/payments/razorpay/cancel-pending/${orderData.booking_id}`
              );
              if (cancelRes.data?.payment_status === 'PAID') {
                navigate(`/booking-confirmation/${orderData.booking_id}`);
                return;
              }
            } catch {
              // Ignore cancel errors; reservation TTL will also clean up
            }
            sessionStorage.removeItem('apex_pending_booking_id');
            setPendingBookingId(null);
            setSubmitting(false);
            setError('Payment checkout was closed before completion. Slot hold released — you can retry safely.');
            await fetchAvailability(selectedDate, { preserveError: true });
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async function (resp) {
        paymentCompleted = true;
        const failReason = resp?.error?.description || 'Payment failed at Razorpay.';
        try {
          const markRes = await axios.post(`${API}/payments/razorpay/mark-failed`, {
            booking_id: orderData.booking_id,
            razorpay_order_id: orderData.razorpay_order_id,
            reason: failReason,
          });
          if (markRes.data?.payment_status === 'PAID') {
            navigate(`/booking-confirmation/${orderData.booking_id}`);
            return;
          }
        } catch {
          // Ignore secondary error
        }
        sessionStorage.removeItem('apex_pending_booking_id');
        setPendingBookingId(null);
        setSubmitting(false);
        setError(`Payment failed: ${failReason}. You can retry safely below.`);
        await fetchAvailability(selectedDate, { preserveError: true });
      });

      rzp.open();
    } catch (err) {
      if (err.response?.status === 409) {
        setError(
          err.response?.data?.detail ||
            'One or more selected slots were just reserved by another player. Availability has been refreshed.'
        );
        setBookingView('slots');
      } else {
        setError(err.response?.data?.detail || 'Unable to initiate payment. Please try again.');
      }
      setSubmitting(false);
      await fetchAvailability(selectedDate, { preserveError: true });
    }
  };

  const filteredSlots = useMemo(
    () =>
      filterCategory === 'all'
        ? timeSlots
        : timeSlots.filter((s) => s.category === filterCategory),
    [filterCategory]
  );

  return (
    <section
      ref={sectionRef}
      id="booking"
      className="relative bg-black py-16 sm:py-20 md:py-28 border-t border-white/10"
    >
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10 lg:px-16">
        {/* Section Heading + Step Switcher */}
        <div className="flex flex-col gap-6 border-b border-white/10 pb-6 md:flex-row md:items-end md:justify-between md:pb-8">
          <div>
            <div className="font-display text-[10px] uppercase tracking-[0.35em] text-white/45">
              § Instant Booking
            </div>
            <h2
              className="mt-3 font-display font-black leading-[0.98] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.75rem, 4.5vw, 4.25rem)' }}
            >
              Pick a slot.
              <br />
              <span className="text-[#9EFF00]">Own the pitch.</span>
            </h2>
          </div>

          {/* Step navigation pills */}
          <div
            role="tablist"
            aria-label="Booking steps"
            className="grid grid-cols-2 sm:inline-flex gap-2 rounded-2xl border border-white/15 bg-[#0a0a0a] p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={bookingView === 'slots'}
              onClick={() => setBookingView('slots')}
              className={`min-h-[44px] rounded-xl px-4 py-2 font-display text-[11px] uppercase tracking-[0.14em] transition-colors ${
                bookingView === 'slots'
                  ? 'bg-[#9EFF00] text-black font-bold'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              1. Date &amp; Slots
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bookingView === 'details'}
              onClick={handleContinueToDetails}
              className={`min-h-[44px] rounded-xl px-4 py-2 font-display text-[11px] uppercase tracking-[0.14em] transition-colors ${
                bookingView === 'details'
                  ? 'bg-[#9EFF00] text-black font-bold'
                  : selectedSlots.length > 0
                  ? 'text-white hover:text-[#9EFF00]'
                  : 'text-white/40'
              }`}
            >
              2. Details &amp; Pay
            </button>
          </div>
        </div>

        {/* Pending booking resume banner if user refreshed mid-payment */}
        {pendingBookingId && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-4 text-sm">
            <div className="text-white/90">
              You have an in-progress booking (
              <span className="font-mono font-semibold text-[#9EFF00]">{pendingBookingId}</span>).
              Check its live verification status before creating a new booking.
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(`/booking-confirmation/${pendingBookingId}`)}
                className="min-h-[44px] rounded-full bg-[#9EFF00] px-5 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] text-black"
              >
                Check Status
              </button>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem('apex_pending_booking_id');
                  setPendingBookingId(null);
                }}
                className="min-h-[44px] px-3 text-xs text-white/65 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Global error banner */}
        {error && (
          <div
            role="alert"
            data-testid="booking-error"
            className="mt-6 flex items-start justify-between gap-3 rounded-2xl border border-red-500/50 bg-red-500/10 p-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle size={18} className="text-red-400 mt-0.5 shrink-0" aria-hidden="true" />
              <p className="text-sm text-red-200">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/20"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Main view */}
        <div className="mt-8 sm:mt-10">
          <AnimatePresence mode="wait">
            {bookingView === 'slots' ? (
              <motion.div
                key="slots-view"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10"
              >
                {/* LEFT: Step 1 Date + Step 2 Slots immediately visible */}
                <div className="lg:col-span-8 space-y-10">
                  <div className="rounded-2xl border border-white/10 bg-[#070707] p-4 sm:p-6">
                    <DateSelector
                      selectedDate={selectedDate}
                      onSelectDate={handleDateChange}
                      isWeekend={isWeekend}
                      recurring={recurring}
                      onToggleRecurring={setRecurring}
                      weeks={weeks}
                      onSelectWeeks={setWeeks}
                    />
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#070707] p-4 sm:p-6">
                    <SlotGrid
                      slots={filteredSlots}
                      selectedDate={selectedDate}
                      selectedSlots={selectedSlots}
                      availability={availability}
                      filterCategory={filterCategory}
                      onFilterChange={setFilterCategory}
                      onToggleSlot={toggleSlot}
                      onRefresh={() => fetchAvailability(selectedDate)}
                      loading={loading}
                      submitting={submitting}
                    />
                  </div>
                </div>

                {/* RIGHT (Desktop Sticky Summary) */}
                <aside className="hidden lg:block lg:col-span-4">
                  <div className="sticky top-24 rounded-2xl border border-white/15 bg-[#0a0a0a] p-6 xl:p-7">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <span className="font-display text-[11px] uppercase tracking-[0.28em] text-[#9EFF00]">
                        § Your Booking
                      </span>
                      <span className="text-xs text-white/55">
                        {isWeekend ? 'Weekend Rate' : 'Weekday Rate'}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2.5 text-sm">
                      <SummaryRow k="Date" v={format(selectedDate, 'EEE, dd MMM yyyy')} />
                      <SummaryRow
                        k="Repeat"
                        v={recurring ? `Weekly · ${weeks} week${weeks > 1 ? 's' : ''}` : 'One-time'}
                      />
                    </div>

                    <div className="mt-5 border-t border-white/10 pt-5">
                      <div className="font-display text-[10px] uppercase tracking-[0.24em] text-white/50 mb-3">
                        Selected Slots ({selectedSlots.length})
                      </div>

                      {selectedSlots.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/15 p-4 text-center text-sm text-white/45">
                          Tap any green available slot to begin.
                        </p>
                      ) : (
                        <ul className="space-y-2 max-h-48 overflow-y-auto pr-1 text-sm">
                          {selectedSlots.map((s) => (
                            <li
                              key={s.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black px-3 py-2"
                            >
                              <span className="text-white/90 text-xs sm:text-sm">{s.time}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-semibold text-[#9EFF00]">
                                  ₹{getSlotPrice(selectedDate, s.slot)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeSlot(s.id)}
                                  aria-label={`Remove ${s.time}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-white/45 hover:bg-white/10 hover:text-white"
                                >
                                  <X size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="mt-5 border-t border-white/10 pt-5">
                      <div className="flex items-baseline justify-between">
                        <span className="font-display text-xs uppercase tracking-[0.2em] text-white/60">
                          {recurring && weeks > 1 ? `Total (${weeks} wks)` : 'Total'}
                        </span>
                        <span
                          data-testid="total-amount"
                          className="font-display text-3xl font-black text-white"
                        >
                          ₹{displayTotal}
                        </span>
                      </div>

                      <div className="mt-4 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-4 space-y-1.5">
                        <div className="flex justify-between text-sm">
                          <span className="text-white/85 font-medium">30% Advance online</span>
                          <span data-testid="advance-amount" className="font-display font-bold text-[#9EFF00]">
                            ₹{displayAdvance}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs text-white/60">
                          <span>70% Pay at venue</span>
                          <span>₹{displayBalance}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleContinueToDetails}
                        disabled={selectedSlots.length === 0}
                        data-testid="continue-to-book-btn"
                        className="mt-5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-6 py-3.5 font-display text-xs font-bold uppercase tracking-[0.16em] text-black transition-transform hover:scale-[1.01] disabled:bg-white/15 disabled:text-white/40 disabled:cursor-not-allowed"
                      >
                        {selectedSlots.length === 0 ? (
                          <span>Select a slot to continue</span>
                        ) : (
                          <>
                            <span>Continue to Book</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </>
                        )}
                      </button>

                      <p className="mt-3.5 flex items-center justify-center gap-1.5 text-center font-display text-[10px] uppercase tracking-[0.18em] text-white/45">
                        <ShieldCheck size={12} className="text-[#9EFF00]" aria-hidden="true" />
                        <span>Instant Razorpay &amp; WhatsApp Confirmation</span>
                      </p>
                    </div>
                  </div>
                </aside>
              </motion.div>
            ) : (
              <motion.div
                key="details-view"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                <CustomerDetailsStep
                  selectedDate={selectedDate}
                  selectedSlots={selectedSlots}
                  recurring={recurring}
                  weeks={weeks}
                  totalPerWeek={totalPerWeek}
                  advancePerWeek={advancePerWeek}
                  bookingDetails={bookingDetails}
                  fieldErrors={fieldErrors}
                  onChangeField={handleFieldChange}
                  onBackToSlots={() => setBookingView('slots')}
                  onProceedToPay={handleProceedToPay}
                  submitting={submitting}
                  error={error}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Helpful booking note */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070707] px-4 py-3 text-xs text-white/60">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={14} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
            <span>Lock your slot with 30% advance via UPI/Card/Netbanking. Pay remaining 70% at the arena.</span>
          </span>
          <span className="font-display text-[10px] uppercase tracking-[0.18em] text-white/45">
            24/7 Support · +91 93619 32501
          </span>
        </div>
      </div>

      {/* Mobile sticky summary bar (only shown on mobile while selecting slots inside booking section) */}
      <MobileStickySummary
        visible={bookingView === 'slots' && isBookingInView}
        selectedDate={selectedDate}
        selectedSlots={selectedSlots}
        total={totalPerWeek}
        advance={advancePerWeek}
        recurring={recurring}
        weeks={weeks}
        onContinue={handleContinueToDetails}
      />
    </section>
  );
}

function SummaryRow({ k, v }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-white/55">{k}</span>
      <span className="text-white font-semibold text-right">{v}</span>
    </div>
  );
}

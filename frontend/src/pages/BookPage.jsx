import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { format, parseISO, startOfDay } from 'date-fns';
import { AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import axios from 'axios';
import SiteLayout from '../components/layout/SiteLayout';
import BookingStepper from '../components/booking/BookingStepper';
import DateSelector from '../components/booking/DateSelector';
import SlotGrid from '../components/booking/SlotGrid';
import CustomerDetailsStep from '../components/booking/CustomerDetailsStep';
import MobileStickySummary from '../components/booking/MobileStickySummary';
import { useAvailability } from '../hooks/useAvailability';
import { API } from '../lib/api';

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

function readDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function BookPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state || {};
  const draft = useMemo(() => readDraft(), []);

  const [selectedDate, setSelectedDate] = useState(() => {
    const candidate = navState.date || draft?.date;
    if (candidate) {
      try {
        const parsed = parseISO(candidate);
        if (!Number.isNaN(parsed.getTime()) && parsed >= startOfDay(new Date())) {
          return parsed;
        }
      } catch {
        // Fallback to today
      }
    }
    return new Date();
  });

  const initialSlotIdsRef = useRef(
    Array.isArray(navState.slotIds) && navState.slotIds.length > 0
      ? navState.slotIds
      : Array.isArray(draft?.slotIds)
      ? draft.slotIds
      : []
  );

  const [selectedSlots, setSelectedSlots] = useState([]);
  const [hasHydratedSlots, setHasHydratedSlots] = useState(false);
  const [filterCategory, setFilterCategory] = useState('all');
  const [recurring, setRecurring] = useState(Boolean(draft?.recurring));
  const [weeks, setWeeks] = useState(draft?.weeks || 4);
  const [paymentOption, setPaymentOption] = useState(
    (navState.paymentOption || draft?.paymentOption) === 'FULL' ? 'FULL' : 'ADVANCE'
  );
  const [bookingDetails, setBookingDetails] = useState(() => ({
    name: draft?.name || '',
    phone: draft?.phone || '',
    notes: draft?.notes || '',
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState(() =>
    navState.startAtDetails && initialSlotIdsRef.current.length > 0 ? 2 : 1
  );
  const prefersReducedMotion = useReducedMotion();
  const [pendingBookingId, setPendingBookingId] = useState(() =>
    sessionStorage.getItem('apex_pending_booking_id')
  );

  const {
    slots,
    isWeekend,
    rates,
    advancePercent,
    loading,
    error,
    setError,
    refresh,
  } = useAvailability(selectedDate);

  // Hydrate selectedSlots from live backend slots on initial load or refresh
  useEffect(() => {
    if (!slots.length) return;

    const pendingIds = initialSlotIdsRef.current;
    if (pendingIds.length > 0) {
      const wanted = new Set(pendingIds);
      const matched = slots.filter((s) => wanted.has(s.id) && s.status === 'available');
      initialSlotIdsRef.current = [];
      setSelectedSlots(matched);
      if (matched.length === 0) {
        setStage(1);
      }
      setHasHydratedSlots(true);
      return;
    }

    setHasHydratedSlots(true);
    setSelectedSlots((prev) => {
      const prevIds = new Set(prev.map((p) => p.id));
      return slots.filter((s) => prevIds.has(s.id) && s.status === 'available');
    });
  }, [slots]);

  // Persist draft across step navigation / reload only after initial hydration
  useEffect(() => {
    if (!hasHydratedSlots) return;
    try {
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          date: format(selectedDate, 'yyyy-MM-dd'),
          slotIds: selectedSlots.map((s) => s.id),
          name: bookingDetails.name,
          phone: bookingDetails.phone,
          notes: bookingDetails.notes,
          recurring,
          weeks,
          paymentOption,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [hasHydratedSlots, selectedDate, selectedSlots, bookingDetails, recurring, weeks, paymentOption]);

  const handleDateChange = (nextDate) => {
    if (!nextDate) return;
    if (format(nextDate, 'yyyy-MM-dd') !== format(selectedDate, 'yyyy-MM-dd')) {
      initialSlotIdsRef.current = [];
      setSelectedSlots([]);
      setStage(1);
      setSelectedDate(nextDate);
    }
  };

  const toggleSlot = (slot) => {
    if (slot.status !== 'available') return;
    setError(null);
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.id === slot.id);
      const next = exists ? prev.filter((s) => s.id !== slot.id) : [...prev, slot];
      return [...next].sort((a, b) => a.id - b.id);
    });
  };

  const removeSlot = (slotId) => {
    setSelectedSlots((prev) => {
      const next = prev.filter((s) => s.id !== slotId);
      if (next.length === 0 && stage > 1) {
        setStage(1);
        setError('All selected slots were removed. Please pick at least one available slot.');
      }
      return next;
    });
  };

  const hasSlots = selectedSlots.length > 0;
  const hasValidDetails = useMemo(() => {
    const nameOk = Boolean(bookingDetails.name && bookingDetails.name.trim().length >= 2);
    const digits = (bookingDetails.phone || '').replace(/\D/g, '');
    return nameOk && digits.length >= 10 && digits.length <= 13;
  }, [bookingDetails.name, bookingDetails.phone]);

  const totalPerWeek = selectedSlots.reduce((sum, s) => sum + (s.price || 0), 0);
  const advancePerWeek = Math.round(totalPerWeek * (advancePercent / 100));
  const displayTotal = recurring ? totalPerWeek * weeks : totalPerWeek;
  const displayAdvance = recurring ? advancePerWeek * weeks : advancePerWeek;
  const displayBalance = displayTotal - displayAdvance;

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

  const handleSelectStage = (targetStage) => {
    if (targetStage === 1) {
      setError(null);
      setStage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (selectedSlots.length === 0) {
      setStage(1);
      setError('Please select at least one available time slot.');
      return;
    }

    if (targetStage === 2) {
      setError(null);
      setStage(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (targetStage === 3) {
      if (!validateForm()) {
        setStage(2);
        return;
      }
      setError(null);
      setStage(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleContinueToDetails = () => {
    handleSelectStage(2);
  };

  const handleProceedToPay = async (e) => {
    if (e) e.preventDefault();
    setError(null);

    if (selectedSlots.length === 0) {
      setError('Please select at least one time slot.');
      setStage(1);
      return;
    }

    if (!validateForm()) {
      setStage(2);
      return;
    }

    setSubmitting(true);
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        setError('Unable to load Razorpay Checkout. Please check your internet connection.');
        setSubmitting(false);
        return;
      }

      const orderRes = await axios.post(`${API}/payments/razorpay/create-order`, {
        customer_name: bookingDetails.name.trim(),
        customer_phone: bookingDetails.phone.trim(),
        booking_date: format(selectedDate, 'yyyy-MM-dd'),
        slot_ids: selectedSlots.map((s) => s.id),
        special_notes: bookingDetails.notes || '',
        recurring: recurring && weeks > 1,
        weeks: recurring ? Math.min(weeks, 4) : 1,
        payment_option: paymentOption,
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
        description: `Booking ${orderData.booking_id} · ${
          orderData.payment_option === 'FULL' ? '100% Full Payment' : '30% Advance'
        }`,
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
              // Ignore cancel errors; reservation TTL cleans up
            }
            sessionStorage.removeItem('apex_pending_booking_id');
            setPendingBookingId(null);
            setSubmitting(false);
            setError('Payment checkout was closed before completion. Slot hold released — you can retry safely.');
            await refresh(selectedDate, { preserveError: true });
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
        await refresh(selectedDate, { preserveError: true });
      });

      rzp.open();
    } catch (err) {
      if (err.response?.status === 409) {
        setError(
          err.response?.data?.detail ||
            'One or more selected slots were just reserved by another player. Availability refreshed.'
        );
        setStage(1);
      } else {
        setError(err.response?.data?.detail || 'Unable to initiate payment. Please try again.');
      }
      setSubmitting(false);
      await refresh(selectedDate, { preserveError: true });
    }
  };

  return (
    <SiteLayout extraBottomSpace={stage === 1}>
      <section className="py-5 md:py-9">
        <div className="apex-container">
          {/* Page Header & 3-Stage Stepper */}
          <div className="space-y-4 border-b border-white/10 pb-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="font-sans text-xs font-medium text-[#9EFF00]">
                  Online Slot Reservation
                </div>
                <h1
                  className="mt-1 font-heading font-bold leading-[1.1] tracking-tight text-white"
                  style={{ fontSize: 'clamp(1.5rem, 3.2vw, 2.35rem)' }}
                >
                  Book Your Slot
                </h1>
              </div>

              <span className="text-xs sm:text-sm text-white/60">
                3 quick steps · Server-verified Razorpay checkout
              </span>
            </div>

            <BookingStepper
              currentStage={stage}
              hasSlots={hasSlots}
              hasValidDetails={hasValidDetails}
              onSelectStage={handleSelectStage}
            />
          </div>

          {pendingBookingId && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-4 text-sm">
              <div className="text-white/90">
                Active reservation found:{' '}
                <span className="font-heading font-bold tabular-nums text-[#9EFF00]">{pendingBookingId}</span>. Check
                its verification status before creating a new order.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/booking-confirmation/${pendingBookingId}`)}
                  className="min-h-[40px] rounded-full bg-[#9EFF00] px-4 py-1.5 font-heading text-xs font-semibold text-black"
                >
                  Check Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem('apex_pending_booking_id');
                    setPendingBookingId(null);
                  }}
                  className="min-h-[40px] px-2 text-xs text-white/65 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="booking-error"
              className="mt-5 flex items-start justify-between gap-3 rounded-2xl border border-red-500/50 bg-red-500/10 p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                <p className="text-sm text-red-200">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-red-300 hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="mt-4 md:mt-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={stage}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
              >
                {stage === 1 && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-5">
                <div className="md:col-span-8 space-y-4">
                  <div className="rounded-2xl border border-white/10 bg-[#080808] p-3.5 md:p-5">
                    <DateSelector
                      selectedDate={selectedDate}
                      onSelectDate={handleDateChange}
                      isWeekend={isWeekend}
                      rates={rates}
                      recurring={recurring}
                      onToggleRecurring={setRecurring}
                      weeks={weeks}
                      onSelectWeeks={setWeeks}
                      showRecurring
                    />
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#080808] p-3.5 md:p-5">
                    <SlotGrid
                      slots={slots}
                      selectedSlots={selectedSlots}
                      filterCategory={filterCategory}
                      onFilterChange={setFilterCategory}
                      onToggleSlot={toggleSlot}
                      onRefresh={() => refresh(selectedDate)}
                      loading={loading}
                      submitting={submitting}
                    />
                  </div>
                </div>

                {/* Desktop Sticky Price Calculation & Summary */}
                <aside className="hidden md:block md:col-span-4">
                  <div className="sticky top-[70px] rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <span className="font-heading text-sm font-semibold text-[#9EFF00]">
                        Price Summary
                      </span>
                      <span className="text-xs font-medium text-white/60">
                        {isWeekend ? 'Weekend' : 'Weekday'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5 text-sm">
                      <div className="flex justify-between">
                        <span className="text-white/60">Date</span>
                        <span className="font-heading font-semibold tabular-nums text-white">
                          {format(selectedDate, 'EEE, dd MMM yyyy')}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-white/60">Schedule</span>
                        <span className="font-semibold text-white">
                          {recurring ? `Weekly · ${weeks} weeks` : 'One-time'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-white/10 pt-3">
                      <div className="font-sans text-xs font-medium text-white/60 mb-2">
                        Selected Slots ({selectedSlots.length})
                      </div>
                      {selectedSlots.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/15 p-3 text-center text-xs sm:text-sm text-white/55">
                          Select one or more available slots to continue.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1 text-sm">
                          {selectedSlots.map((s) => (
                            <li
                              key={s.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black px-3 py-2"
                            >
                              <span className="text-xs sm:text-sm font-medium tabular-nums text-white/90">{s.time}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-heading text-sm font-bold tabular-nums text-[#9EFF00]">₹{s.price}</span>
                                <button
                                  type="button"
                                  onClick={() => removeSlot(s.id)}
                                  aria-label={`Remove ${s.time}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-white/50 hover:bg-white/10 hover:text-white"
                                >
                                  <X size={12} aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="mt-3.5 border-t border-white/10 pt-3.5">
                      <div className="flex items-baseline justify-between">
                        <span className="font-sans text-sm font-medium text-white/70">
                          {recurring && weeks > 1 ? `Total (${weeks} wks)` : 'Total'}
                        </span>
                        <span data-testid="total-amount" className="font-heading text-2xl font-bold tabular-nums text-white">
                          ₹{displayTotal}
                        </span>
                      </div>

                      <div className="mt-2.5 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 p-3 space-y-1.5 text-sm">
                        <div className="flex justify-between">
                          <span className="text-white/90 font-medium">Advance ({advancePercent}%)</span>
                          <span data-testid="advance-amount" className="font-heading font-bold tabular-nums text-[#9EFF00]">
                            ₹{displayAdvance}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs sm:text-sm text-white/65">
                          <span>Pay at venue ({100 - advancePercent}%)</span>
                          <span className="font-medium tabular-nums">₹{displayBalance}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleContinueToDetails}
                        disabled={selectedSlots.length === 0}
                        data-testid="continue-to-book-btn"
                        className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-3 font-heading text-sm font-semibold text-black transition-transform hover:scale-[1.01] disabled:bg-white/15 disabled:text-white/40 disabled:cursor-not-allowed"
                      >
                        <span>{selectedSlots.length === 0 ? 'Select a Slot' : 'Continue to Your Details'}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>

                      <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-white/55 font-sans">
                        <ShieldCheck size={13} className="text-[#9EFF00]" aria-hidden="true" />
                        <span>Server-Verified Razorpay Pricing</span>
                      </p>
                    </div>
                  </div>
                </aside>
              </div>
                )}

                {stage === 2 && (
                  <CustomerDetailsStep
                    mode="details"
                    selectedDate={selectedDate}
                    selectedSlots={selectedSlots}
                    recurring={recurring}
                    weeks={weeks}
                    advancePercent={advancePercent}
                    paymentOption={paymentOption}
                    onChangePaymentOption={setPaymentOption}
                    bookingDetails={bookingDetails}
                    fieldErrors={fieldErrors}
                    onChangeField={handleFieldChange}
                    onRemoveSlot={removeSlot}
                    onBackToSlots={() => handleSelectStage(1)}
                    onContinueToReview={() => handleSelectStage(3)}
                    onProceedToPay={handleProceedToPay}
                    submitting={submitting}
                    error={error}
                  />
                )}

                {stage === 3 && (
                  <CustomerDetailsStep
                    mode="review"
                    selectedDate={selectedDate}
                    selectedSlots={selectedSlots}
                    recurring={recurring}
                    weeks={weeks}
                    advancePercent={advancePercent}
                    paymentOption={paymentOption}
                    onChangePaymentOption={setPaymentOption}
                    bookingDetails={bookingDetails}
                    fieldErrors={fieldErrors}
                    onChangeField={handleFieldChange}
                    onRemoveSlot={removeSlot}
                    onBackToSlots={() => handleSelectStage(1)}
                    onBackToDetails={() => handleSelectStage(2)}
                    onProceedToPay={handleProceedToPay}
                    submitting={submitting}
                    error={error}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#080808] px-3.5 py-2.5 text-xs text-white/60">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 size={14} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
              <span>All amounts are validated directly by the Apex backend before Razorpay order creation.</span>
            </span>
            <span className="font-sans text-xs font-medium text-white/55 tabular-nums">
              24/7 Desk · +91 93619 32501
            </span>
          </div>
        </div>
      </section>

      <MobileStickySummary
        visible={stage === 1}
        selectedDate={selectedDate}
        selectedSlots={selectedSlots}
        total={totalPerWeek}
        advance={advancePerWeek}
        recurring={recurring}
        weeks={weeks}
        ctaLabel="Continue to Details"
        onContinue={handleContinueToDetails}
      />
    </SiteLayout>
  );
}

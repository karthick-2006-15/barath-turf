import React from 'react';
import { format } from 'date-fns';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';

export default function CustomerDetailsStep({
  mode = 'combined',
  selectedDate,
  selectedSlots,
  recurring,
  weeks,
  advancePercent = 30,
  paymentOption = 'ADVANCE',
  onChangePaymentOption,
  bookingDetails,
  fieldErrors = {},
  onChangeField,
  onRemoveSlot,
  onBackToSlots,
  onContinueToReview,
  onBackToDetails,
  onProceedToPay,
  submitting,
  error,
}) {
  const totalPerWeek = selectedSlots.reduce((sum, s) => sum + (s.price || 0), 0);
  const advancePerWeek = Math.round(totalPerWeek * (advancePercent / 100));
  const totalAllWeeks = recurring ? totalPerWeek * weeks : totalPerWeek;
  const advanceTotal = recurring ? advancePerWeek * weeks : advancePerWeek;
  const fullTotal = totalAllWeeks;

  const isFull = paymentOption === 'FULL';
  const payNowAmount = isFull ? fullTotal : advanceTotal;
  const payAtVenueAmount = totalAllWeeks - payNowAmount;

  const inputBase =
    'mt-1.5 w-full min-h-[46px] rounded-xl border bg-black px-3.5 py-2.5 font-sans text-base text-white placeholder:text-white/40 focus:outline-none transition-colors';

  const renderSlotList = () => (
    <div className="mt-3.5 border-t border-white/10 pt-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-sans text-xs font-medium text-white/65">
          Selected Slots ({selectedSlots.length})
        </span>
        {onBackToSlots && (
          <button
            type="button"
            onClick={onBackToSlots}
            className="font-heading text-xs font-semibold text-[#9EFF00] hover:underline"
          >
            Edit Slots
          </button>
        )}
      </div>

      {selectedSlots.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 p-3 text-center text-xs sm:text-sm text-white/55">
          No slots selected yet. Choose slots in Stage 01.
        </p>
      ) : (
        <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1 text-sm">
          {selectedSlots.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black px-3 py-2"
            >
              <span className="font-sans text-xs sm:text-sm font-medium tabular-nums text-white/90">{s.time}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-heading text-sm font-bold tabular-nums text-[#9EFF00]">₹{s.price}</span>
                {onRemoveSlot && (
                  <button
                    type="button"
                    onClick={() => onRemoveSlot(s.id)}
                    aria-label={`Remove ${s.time}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-white/50 hover:bg-white/10 hover:text-white"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  // STAGE 2: YOUR DETAILS
  if (mode === 'details') {
    const handleDetailsSubmit = (e) => {
      e.preventDefault();
      if (onContinueToReview) {
        onContinueToReview();
      }
    };

    return (
      <div
        data-testid="stage-details-panel"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5"
      >
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3 mb-4">
              <div>
                <div className="font-sans text-xs font-medium text-[#9EFF00]">
                  Your Details
                </div>
                <h3 className="mt-0.5 font-heading text-lg sm:text-xl font-bold text-white">
                  Player Information
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-white/65">
                  Enter your name and WhatsApp number.
                </p>
              </div>

              {onBackToSlots && (
                <button
                  type="button"
                  onClick={onBackToSlots}
                  data-testid="back-to-slots-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-1.5 font-heading text-xs font-semibold text-white/85 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>Back to Slots</span>
                </button>
              )}
            </div>

            <form onSubmit={handleDetailsSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="booking-name"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Customer Name *
                </label>
                <input
                  id="booking-name"
                  type="text"
                  autoComplete="name"
                  value={bookingDetails.name}
                  onChange={(e) => onChangeField('name', e.target.value)}
                  placeholder="e.g. Karthik R."
                  data-testid="input-name"
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'booking-name-error' : undefined}
                  className={`${inputBase} ${
                    fieldErrors.name
                      ? 'border-red-500 focus:border-red-400'
                      : 'border-white/20 focus:border-[#9EFF00]'
                  }`}
                  required
                />
                {fieldErrors.name && (
                  <p id="booking-name-error" role="alert" className="mt-1.5 text-xs font-medium text-red-400">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="booking-phone"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Mobile Number (WhatsApp) *
                </label>
                <input
                  id="booking-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={bookingDetails.phone}
                  onChange={(e) => onChangeField('phone', e.target.value)}
                  placeholder="e.g. 98765 43210"
                  data-testid="input-phone"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? 'booking-phone-error' : 'booking-phone-hint'}
                  className={`${inputBase} ${
                    fieldErrors.phone
                      ? 'border-red-500 focus:border-red-400'
                      : 'border-white/20 focus:border-[#9EFF00]'
                  }`}
                  required
                />
                <p id="booking-phone-hint" className="mt-1.5 text-xs text-white/55">
                  10-digit mobile number for Razorpay checkout &amp; WhatsApp confirmation.
                </p>
                {fieldErrors.phone && (
                  <p id="booking-phone-error" role="alert" className="mt-1 text-xs font-medium text-red-400">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Optional Notes
                </label>
                <textarea
                  id="booking-notes"
                  rows="2"
                  value={bookingDetails.notes}
                  onChange={(e) => onChangeField('notes', e.target.value)}
                  placeholder="e.g. 5v5 football, cricket net session, etc."
                  data-testid="input-notes"
                  className={`${inputBase} resize-none border-white/20 focus:border-[#9EFF00]`}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  data-testid="booking-error-inline"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/50 bg-red-500/10 p-3.5 text-sm text-red-300"
                >
                  <AlertCircle size={17} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
                {onBackToSlots && (
                  <button
                    type="button"
                    onClick={onBackToSlots}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white/20 px-5 py-2.5 font-heading text-xs sm:text-sm font-semibold text-white/85 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Back to Slots</span>
                  </button>
                )}

                <button
                  type="submit"
                  data-testid="continue-to-review-btn"
                  className="inline-flex min-h-[46px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-6 py-3 font-heading text-sm font-semibold text-black shadow-[0_0_20px_rgba(158,255,0,0.22)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
                >
                  <span>Review &amp; Pay</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Selected Slots Snapshot */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-white/15 bg-[#0b0b0b] p-4 md:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="font-heading text-sm font-semibold text-[#9EFF00]">
                Slot Selection Summary
              </div>
              <Calendar size={15} className="text-[#9EFF00]" aria-hidden="true" />
            </div>

            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-white/60">Date</span>
                <span className="font-heading font-semibold tabular-nums text-white text-right">
                  {format(selectedDate, 'EEE, dd MMM yyyy')}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-white/60">Schedule</span>
                <span className="font-semibold text-white text-right">
                  {recurring ? `Weekly × ${weeks} weeks` : 'One-time'}
                </span>
              </div>
            </div>

            {renderSlotList()}

            <div className="mt-4 space-y-2 border-t border-white/10 pt-3.5">
              <div className="flex items-baseline justify-between">
                <span className="font-sans text-sm font-medium text-white/70">
                  {recurring && weeks > 1 ? `Total (${weeks} weeks)` : 'Total Amount'}
                </span>
                <span data-testid="details-total-amount" className="font-heading text-2xl font-bold tabular-nums text-white">
                  ₹{totalAllWeeks}
                </span>
              </div>

              <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 p-3 text-xs sm:text-sm text-white/85">
                Choose <span className="font-semibold text-[#9EFF00]">{advancePercent}% Advance (₹{advanceTotal})</span> or{' '}
                <span className="font-semibold text-white">Full Payment (₹{fullTotal})</span> in Stage 03.
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // STAGE 3: REVIEW & PAY (or combined fallback)
  const renderPaymentOptionsCard = () => (
    <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
      <div className="font-heading text-sm sm:text-base font-semibold text-[#9EFF00]">
        Choose Payment Option
      </div>
      <p className="mt-0.5 text-xs sm:text-sm text-white/65">
        Select how you want to pay for this booking. Final amounts are verified by the server.
      </p>

      <div
        role="radiogroup"
        aria-label="Payment option"
        className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        {/* Card 1: 30% Advance */}
        <button
          type="button"
          role="radio"
          aria-checked={!isFull}
          data-testid="payment-option-advance"
          onClick={() => onChangePaymentOption && onChangePaymentOption('ADVANCE')}
          className={`relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
            !isFull
              ? 'border-[#9EFF00] bg-[#9EFF00]/10 shadow-[0_0_20px_rgba(158,255,0,0.14)]'
              : 'border-white/15 bg-black hover:border-white/35'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-sm sm:text-base font-semibold text-white">
                Pay {advancePercent}% Advance
              </span>
              <CheckCircle2
                size={18}
                aria-hidden="true"
                className={!isFull ? 'text-[#9EFF00]' : 'text-white/20'}
              />
            </div>
            <p className="mt-1 font-sans text-xs sm:text-sm text-white/65">
              Reserve your slot with an advance payment.
            </p>
          </div>

          <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="font-sans text-white/75">Pay now</span>
              <span className="font-heading font-bold tabular-nums text-[#9EFF00]">₹{advanceTotal}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-white/60">Pay at venue</span>
              <span className="font-semibold tabular-nums text-white">₹{fullTotal - advanceTotal}</span>
            </div>
          </div>
        </button>

        {/* Card 2: 100% Full Amount */}
        <button
          type="button"
          role="radio"
          aria-checked={isFull}
          data-testid="payment-option-full"
          onClick={() => onChangePaymentOption && onChangePaymentOption('FULL')}
          className={`relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
            isFull
              ? 'border-[#9EFF00] bg-[#9EFF00]/10 shadow-[0_0_20px_rgba(158,255,0,0.14)]'
              : 'border-white/15 bg-black hover:border-white/35'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-sm sm:text-base font-semibold text-white">
                Pay Full Amount
              </span>
              <CheckCircle2
                size={18}
                aria-hidden="true"
                className={isFull ? 'text-[#9EFF00]' : 'text-white/20'}
              />
            </div>
            <p className="mt-1 font-sans text-xs sm:text-sm text-white/65">
              Complete your payment now.
            </p>
          </div>

          <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="font-sans text-white/75">Pay now</span>
              <span className="font-heading font-bold tabular-nums text-[#9EFF00]">₹{fullTotal}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-white/60">Pay at venue</span>
              <span className="font-semibold tabular-nums text-white">₹0</span>
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-testid={mode === 'review' ? 'stage-review-panel' : 'stage-combined-panel'}
      className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5"
    >
      <div className="lg:col-span-7 space-y-4">
        {mode === 'review' ? (
          <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
              <div>
                <div className="font-sans text-xs font-medium text-[#9EFF00]">
                  Player Details
                </div>
                <h3 className="mt-0.5 font-heading text-lg font-bold text-white">
                  Confirmed Contact Info
                </h3>
              </div>

              {onBackToDetails && (
                <button
                  type="button"
                  onClick={onBackToDetails}
                  data-testid="edit-details-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-1.5 font-heading text-xs font-semibold text-white/85 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>Edit Details</span>
                </button>
              )}
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-black p-3">
                <div className="flex items-center gap-1.5 font-sans text-xs font-medium text-white/60">
                  <User size={13} className="text-[#9EFF00]" aria-hidden="true" />
                  <span>Customer Name</span>
                </div>
                <div
                  data-testid="review-customer-name"
                  className="mt-1 font-sans text-sm sm:text-base font-semibold text-white break-words"
                >
                  {bookingDetails.name}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black p-3">
                <div className="flex items-center gap-1.5 font-sans text-xs font-medium text-white/60">
                  <Phone size={13} className="text-[#9EFF00]" aria-hidden="true" />
                  <span>WhatsApp Number</span>
                </div>
                <div
                  data-testid="review-customer-phone"
                  className="mt-1 font-sans text-sm sm:text-base font-semibold tabular-nums text-white break-all"
                >
                  {bookingDetails.phone}
                </div>
              </div>
            </div>

            {bookingDetails.notes && bookingDetails.notes.trim() && (
              <div className="mt-3 rounded-xl border border-white/10 bg-black p-3 text-sm text-white/80">
                <span className="font-sans text-xs font-medium text-white/60 block mb-1">
                  Notes
                </span>
                {bookingDetails.notes}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3 mb-4">
              <div>
                <div className="font-sans text-xs font-medium text-[#9EFF00]">
                  Your Details
                </div>
                <h3 className="mt-0.5 font-heading text-lg sm:text-xl font-bold text-white">
                  Player Information
                </h3>
              </div>

              {onBackToSlots && (
                <button
                  type="button"
                  onClick={onBackToSlots}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-1.5 font-heading text-xs font-semibold text-white/85 hover:border-[#9EFF00] hover:text-[#9EFF00]"
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>Edit Date / Slots</span>
                </button>
              )}
            </div>

            <form onSubmit={onProceedToPay} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="booking-name"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Customer Name *
                </label>
                <input
                  id="booking-name"
                  type="text"
                  autoComplete="name"
                  value={bookingDetails.name}
                  onChange={(e) => onChangeField('name', e.target.value)}
                  placeholder="e.g. Karthik R."
                  data-testid="input-name"
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'booking-name-error' : undefined}
                  className={`${inputBase} ${
                    fieldErrors.name ? 'border-red-500 focus:border-red-400' : 'border-white/20 focus:border-[#9EFF00]'
                  }`}
                  required
                />
                {fieldErrors.name && (
                  <p id="booking-name-error" role="alert" className="mt-1.5 text-xs font-medium text-red-400">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="booking-phone"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Mobile Number (WhatsApp) *
                </label>
                <input
                  id="booking-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={bookingDetails.phone}
                  onChange={(e) => onChangeField('phone', e.target.value)}
                  placeholder="e.g. 98765 43210"
                  data-testid="input-phone"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? 'booking-phone-error' : 'booking-phone-hint'}
                  className={`${inputBase} ${
                    fieldErrors.phone ? 'border-red-500 focus:border-red-400' : 'border-white/20 focus:border-[#9EFF00]'
                  }`}
                  required
                />
                <p id="booking-phone-hint" className="mt-1.5 text-xs text-white/55">
                  10-digit mobile number for Razorpay checkout &amp; WhatsApp confirmation.
                </p>
                {fieldErrors.phone && (
                  <p id="booking-phone-error" role="alert" className="mt-1 text-xs font-medium text-red-400">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block font-sans text-xs sm:text-sm font-medium text-white/85"
                >
                  Optional Notes
                </label>
                <textarea
                  id="booking-notes"
                  rows="2"
                  value={bookingDetails.notes}
                  onChange={(e) => onChangeField('notes', e.target.value)}
                  placeholder="e.g. 5v5 football, cricket net session, etc."
                  data-testid="input-notes"
                  className={`${inputBase} resize-none border-white/20 focus:border-[#9EFF00]`}
                />
              </div>
            </form>
          </div>
        )}

        {renderPaymentOptionsCard()}

        {error && (
          <div
            role="alert"
            data-testid="booking-error-inline"
            className="flex items-start gap-2.5 rounded-xl border border-red-500/50 bg-red-500/10 p-3.5 text-sm text-red-300"
          >
            <AlertCircle size={17} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Booking Summary + Razorpay Payment */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-[#9EFF00]/40 bg-[#0b0b0b] p-4 md:p-5">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="font-heading text-sm font-semibold text-[#9EFF00]">
              Review &amp; Confirm
            </div>
            <UserCheck size={15} className="text-[#9EFF00]" aria-hidden="true" />
          </div>

          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-white/60">Date</span>
              <span className="font-heading font-semibold tabular-nums text-white text-right">
                {format(selectedDate, 'EEE, dd MMM yyyy')}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-white/60">Schedule</span>
              <span className="font-semibold text-white text-right">
                {recurring ? `Weekly × ${weeks} weeks` : 'One-time'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-white/60">Payment Plan</span>
              <span className="font-semibold text-[#9EFF00] text-right">
                {isFull ? '100% Full Payment' : `${advancePercent}% Advance`}
              </span>
            </div>
          </div>

          {renderSlotList()}

          <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3.5">
            <div className="flex items-baseline justify-between">
              <span className="font-sans text-sm font-medium text-white/70">
                {recurring && weeks > 1 ? `Total (${weeks} weeks)` : 'Total Amount'}
              </span>
              <span data-testid="review-total-amount" className="font-heading text-2xl font-bold tabular-nums text-white">
                ₹{totalAllWeeks}
              </span>
            </div>

            <div className="rounded-xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-white">
                  {isFull ? 'Pay Now (100% Full)' : `Pay Now (${advancePercent}% Advance)`}
                </span>
                <span data-testid="review-advance-amount" className="font-heading text-lg font-bold tabular-nums text-[#9EFF00]">
                  ₹{payNowAmount}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm text-white/70">
                <span>Pay at venue</span>
                <span data-testid="review-balance-amount" className="font-semibold tabular-nums text-white/90">
                  ₹{payAtVenueAmount}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onProceedToPay}
            disabled={submitting || selectedSlots.length === 0}
            data-testid="proceed-to-pay-btn"
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-3 font-heading text-sm font-semibold text-black shadow-[0_0_20px_rgba(158,255,0,0.24)] transition-transform hover:scale-[1.01] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader size={15} className="animate-spin" aria-hidden="true" />
                <span>Opening Razorpay…</span>
              </>
            ) : selectedSlots.length === 0 ? (
              <span>Select a Slot to Pay</span>
            ) : (
              <span className="tabular-nums">Pay ₹{payNowAmount} via Razorpay →</span>
            )}
          </button>

          {onBackToDetails && (
            <button
              type="button"
              onClick={onBackToDetails}
              data-testid="back-to-details-btn"
              className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 py-2 font-heading text-xs font-semibold text-white/80 hover:border-white/35 hover:text-white"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Back to Your Details</span>
            </button>
          )}

          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center font-sans text-xs text-white/55">
            <ShieldCheck size={13} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
            <span>Verified Razorpay Checkout</span>
          </p>
        </div>
      </div>
    </div>
  );
}

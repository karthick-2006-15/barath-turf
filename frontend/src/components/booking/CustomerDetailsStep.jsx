import React from 'react';
import { format } from 'date-fns';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader, ShieldCheck, UserCheck, X } from 'lucide-react';

export default function CustomerDetailsStep({
  selectedDate,
  selectedSlots,
  recurring,
  weeks,
  advancePercent = 30,
  paymentOption = 'ADVANCE',
  onChangePaymentOption,
  bookingDetails,
  fieldErrors,
  onChangeField,
  onRemoveSlot,
  onBackToSlots,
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
    'mt-1 w-full min-h-[44px] rounded-xl border bg-black px-3.5 py-2.5 text-sm sm:text-base text-white placeholder:text-white/35 focus:outline-none transition-colors';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
      {/* Step 4: Customer details + Payment Option Selection */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3 mb-4">
            <div>
              <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00]">
                Step 04 · Customer Details
              </div>
              <h3 className="mt-0.5 font-display text-lg sm:text-xl font-black text-white">
                Player Information
              </h3>
            </div>

            {onBackToSlots && (
              <button
                type="button"
                onClick={onBackToSlots}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-1.5 font-display text-[10px] uppercase tracking-[0.14em] text-white/80 hover:border-[#9EFF00] hover:text-[#9EFF00]"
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
                className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/75"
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
                <p id="booking-name-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {fieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-phone"
                className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/75"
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
              <p id="booking-phone-hint" className="mt-1.5 text-xs text-white/45">
                10-digit mobile number for Razorpay checkout &amp; WhatsApp confirmation.
              </p>
              {fieldErrors.phone && (
                <p id="booking-phone-error" role="alert" className="mt-1 text-xs text-red-400">
                  {fieldErrors.phone}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-notes"
                className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/75"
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
          </form>
        </div>

        {/* Payment Option Cards */}
        <div className="rounded-2xl border border-white/15 bg-[#0a0a0a] p-4 md:p-5">
          <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00]">
            Choose Payment Option
          </div>
          <p className="mt-0.5 text-xs text-white/60">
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
                  <span className="font-display text-sm font-black text-white">
                    Pay {advancePercent}% Advance
                  </span>
                  <CheckCircle2
                    size={18}
                    aria-hidden="true"
                    className={!isFull ? 'text-[#9EFF00]' : 'text-white/20'}
                  />
                </div>
                <p className="mt-1 text-xs text-white/60">
                  Reserve your slot with an advance payment.
                </p>
              </div>

              <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-white/70">Pay now</span>
                  <span className="font-display font-bold text-[#9EFF00]">₹{advanceTotal}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/55">Pay at venue</span>
                  <span className="font-semibold text-white">₹{fullTotal - advanceTotal}</span>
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
                  <span className="font-display text-sm font-black text-white">
                    Pay Full Amount
                  </span>
                  <CheckCircle2
                    size={18}
                    aria-hidden="true"
                    className={isFull ? 'text-[#9EFF00]' : 'text-white/20'}
                  />
                </div>
                <p className="mt-1 text-xs text-white/60">
                  Complete your payment now.
                </p>
              </div>

              <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-white/70">Pay now</span>
                  <span className="font-display font-bold text-[#9EFF00]">₹{fullTotal}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/55">Pay at venue</span>
                  <span className="font-semibold text-white">₹0</span>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Step 5 & 6: Booking Summary + Razorpay Payment */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-[#9EFF00]/40 bg-[#0b0b0b] p-4 md:p-5">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="font-display text-[11px] uppercase tracking-[0.22em] text-[#9EFF00]">
              Step 05 · Booking Summary
            </div>
            <UserCheck size={15} className="text-[#9EFF00]" aria-hidden="true" />
          </div>

          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-white/55">Date</span>
              <span className="font-semibold text-white text-right">
                {format(selectedDate, 'EEE, dd MMM yyyy')}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-white/55">Schedule</span>
              <span className="font-semibold text-white text-right">
                {recurring ? `Weekly × ${weeks} weeks` : 'One-time'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-white/55">Payment Plan</span>
              <span className="font-semibold text-[#9EFF00] text-right">
                {isFull ? '100% Full Payment' : `${advancePercent}% Advance`}
              </span>
            </div>
          </div>

          <div className="mt-3.5 border-t border-white/10 pt-3.5">
            <div className="font-display text-[10px] uppercase tracking-[0.2em] text-white/50 mb-2">
              Selected Slots ({selectedSlots.length})
            </div>
            {selectedSlots.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 p-3 text-center text-xs text-white/50">
                No slots selected yet. Choose slots in Step 2.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-sm">
                {selectedSlots.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black px-3 py-1.5"
                  >
                    <span className="text-xs text-white/90">{s.time}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#9EFF00]">₹{s.price}</span>
                      {onRemoveSlot && (
                        <button
                          type="button"
                          onClick={() => onRemoveSlot(s.id)}
                          aria-label={`Remove ${s.time}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-white/45 hover:bg-white/10 hover:text-white"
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

          <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-[0.16em] text-white/60 font-display">
                {recurring && weeks > 1 ? `Total (${weeks} weeks)` : 'Total Amount'}
              </span>
              <span data-testid="review-total-amount" className="font-display text-2xl font-black text-white">
                ₹{totalAllWeeks}
              </span>
            </div>

            <div className="rounded-xl border border-[#9EFF00]/45 bg-[#9EFF00]/10 p-3 space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-white">
                  {isFull ? 'Pay Now (100% Full)' : `Pay Now (${advancePercent}% Advance)`}
                </span>
                <span data-testid="review-advance-amount" className="font-display text-base font-black text-[#9EFF00]">
                  ₹{payNowAmount}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-white/65">
                <span>Pay at venue</span>
                <span data-testid="review-balance-amount" className="font-semibold text-white/90">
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
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#9EFF00] px-5 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black shadow-[0_0_20px_rgba(158,255,0,0.24)] transition-transform hover:scale-[1.01] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader size={15} className="animate-spin" aria-hidden="true" />
                <span>Opening Razorpay…</span>
              </>
            ) : selectedSlots.length === 0 ? (
              <span>Select a Slot to Pay</span>
            ) : (
              <span>Pay ₹{payNowAmount} via Razorpay →</span>
            )}
          </button>

          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center font-display text-[10px] uppercase tracking-[0.14em] text-white/50">
            <ShieldCheck size={12} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
            <span>Step 06 · Verified Razorpay Checkout</span>
          </p>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import axios from 'axios';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import SiteLayout from '../components/layout/SiteLayout';
import { API } from '../lib/api';
import {
  APEX_ADDRESS_SHORT,
  getTurfDirectionsUrl,
  getTurfMapEmbedUrl,
} from '../lib/venue';

export default function ContactPage() {
  const directionsUrl = getTurfDirectionsUrl();
  const embedUrl = getTurfMapEmbedUrl();
  const [form, setForm] = useState({ name: '', phone: '', subject: '', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await axios.post(`${API}/contact`, form);
      setSubmitted(true);
      setForm({ name: '', phone: '', subject: '', message: '' });
      setTimeout(() => setSubmitted(false), 4500);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send message. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWhatsApp = () => {
    const msg = `Hi, I'd like to enquire about Apex Sports Arena.\n\nName: ${form.name}\nPhone: ${form.phone}\nSubject: ${form.subject}\nMessage: ${form.message}`;
    window.open(
      `https://wa.me/919361932501?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const inputCls =
    'mt-1 w-full min-h-[44px] rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-sm sm:text-base text-white placeholder:text-white/35 focus:border-[#9EFF00] focus:outline-none transition-colors';

  return (
    <SiteLayout>
      <section className="py-7 md:py-12">
        <div className="apex-container">
          <div className="border-b border-white/10 pb-4 md:pb-5">
            <div className="font-display text-[10px] uppercase tracking-[0.26em] text-[#9EFF00]">
              24/7 Arena Helpdesk
            </div>
            <h1
              className="mt-1.5 font-display font-black leading-[1.04] tracking-tight text-white"
              style={{ fontSize: 'clamp(1.55rem, 3.4vw, 2.5rem)' }}
            >
              Contact <span className="text-[#9EFF00]">Apex</span>
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-white/65">
              Call us, message on WhatsApp, or send an enquiry directly below.
            </p>
          </div>

          <div className="mt-5 md:mt-6 grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-12">
            {/* Left: Contact details + Map */}
            <div className="lg:col-span-6 space-y-3">
              <a
                href="tel:+919361932501"
                className="flex min-h-[56px] items-center justify-between gap-4 rounded-2xl border border-white/15 bg-[#080808] px-4 py-3 hover:border-[#9EFF00]/60 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Phone size={18} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-display text-[9px] uppercase tracking-[0.2em] text-white/50">
                      Phone
                    </div>
                    <div className="font-display text-base font-bold text-white">
                      +91 93619 32501
                    </div>
                  </div>
                </div>
                <span className="text-xs text-[#9EFF00]">Call ↗</span>
              </a>

              <a
                href="https://wa.me/919361932501"
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[56px] items-center justify-between gap-4 rounded-2xl border border-white/15 bg-[#080808] px-4 py-3 hover:border-[#9EFF00]/60 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <MessageCircle size={18} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-display text-[9px] uppercase tracking-[0.2em] text-white/50">
                      WhatsApp
                    </div>
                    <div className="font-display text-base font-bold text-white">
                      Chat on WhatsApp
                    </div>
                  </div>
                </div>
                <span className="text-xs text-[#9EFF00]">Open →</span>
              </a>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/15 bg-[#080808] p-4">
                  <MapPin size={16} className="text-[#9EFF00]" aria-hidden="true" />
                  <div className="mt-1.5 font-display text-[9px] uppercase tracking-[0.2em] text-white/50">
                    Address
                  </div>
                  <div className="mt-0.5 font-display text-xs sm:text-sm font-bold text-white leading-snug">
                    Maragatham Street, Guduvancheri, Maraimalai Nagar, Tamil Nadu 603202
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-[#080808] p-4">
                  <Clock size={16} className="text-[#9EFF00]" aria-hidden="true" />
                  <div className="mt-1.5 font-display text-[9px] uppercase tracking-[0.2em] text-white/50">
                    Operating Hours
                  </div>
                  <div className="mt-0.5 font-display text-sm font-bold text-white">
                    Open 24/7 · All Days
                  </div>
                </div>
              </div>

              {/* Google Maps card */}
              <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#080808]">
                {embedUrl ? (
                  <iframe
                    title="Apex Sports Arena Guduvancheri Map"
                    src={embedUrl}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="h-48 sm:h-52 w-full border-0 grayscale contrast-125 invert-[0.92]"
                  />
                ) : (
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open Apex Sports Arena in Google Maps"
                    data-testid="contact-map-preview"
                    className="group relative flex h-44 sm:h-48 w-full flex-col items-center justify-center overflow-hidden bg-[#060806] px-4 text-center"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-[0.14]"
                      style={{
                        backgroundImage:
                          'linear-gradient(#9EFF00 1px, transparent 1px), linear-gradient(90deg, #9EFF00 1px, transparent 1px)',
                        backgroundSize: '36px 36px',
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(158,255,0,0.18),transparent_65%)]"
                    />
                    <div className="relative z-10 flex flex-col items-center gap-2">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#9EFF00]/60 bg-[#9EFF00]/15 text-[#9EFF00] shadow-[0_0_24px_rgba(158,255,0,0.22)] transition-transform group-hover:scale-105">
                        <MapPin size={20} aria-hidden="true" />
                      </span>
                      <div className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.16em] text-white">
                        Apex Sports Arena
                      </div>
                      <div className="max-w-xs text-[11px] text-white/65 leading-snug">
                        Tap to open verified Google Maps pin &amp; turn-by-turn directions
                      </div>
                    </div>
                  </a>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/10 px-4 py-3 text-xs">
                  <span className="text-white/75">{APEX_ADDRESS_SHORT}</span>
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="contact-directions-link"
                    className="inline-flex min-h-[44px] w-full sm:w-auto shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-full border border-[#9EFF00]/60 bg-[#9EFF00]/10 px-4 py-2 font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#9EFF00] transition-colors hover:bg-[#9EFF00] hover:text-black"
                  >
                    <span>Get Directions</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>

            {/* Right: Enquiry form */}
            <div className="lg:col-span-6">
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl border border-white/15 bg-[#080808] p-4 md:p-5"
              >
                <div className="font-display text-[10px] uppercase tracking-[0.24em] text-[#9EFF00] mb-4">
                  Send an Enquiry
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/65"
                    >
                      Your Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Enter your full name"
                      data-testid="contact-name"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="contact-phone"
                      className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/65"
                    >
                      Mobile Number *
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      data-testid="contact-phone"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="contact-subject"
                      className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/65"
                    >
                      Subject (Optional)
                    </label>
                    <input
                      id="contact-subject"
                      type="text"
                      value={form.subject}
                      onChange={(e) => setForm({ ...form, subject: e.target.value })}
                      placeholder="Tournament, bulk booking, coaching..."
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="contact-message"
                      className="block font-display text-[10px] uppercase tracking-[0.22em] text-white/65"
                    >
                      Message *
                    </label>
                    <textarea
                      id="contact-message"
                      rows="4"
                      required
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                      placeholder="How can we help?"
                      data-testid="contact-message"
                      className={`${inputCls} resize-none`}
                    />
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300"
                  >
                    <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="mt-6 flex flex-col sm:flex-row gap-3">
                  <button
                    type="submit"
                    disabled={submitting || submitted}
                    data-testid="send-message-btn"
                    className="min-h-[48px] flex-1 rounded-full bg-[#9EFF00] px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-black disabled:opacity-50"
                  >
                    {submitting ? 'Sending…' : submitted ? '✓ Sent' : 'Send Message'}
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsApp}
                    data-testid="whatsapp-btn"
                    className="min-h-[48px] flex-1 rounded-full border border-white/25 px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.14em] text-white hover:border-[#9EFF00] hover:text-[#9EFF00]"
                  >
                    WhatsApp Instead
                  </button>
                </div>

                {submitted && (
                  <div
                    role="status"
                    data-testid="contact-success"
                    className="mt-4 flex items-center gap-2 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/10 px-4 py-3 text-sm text-[#9EFF00]"
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Message sent — our desk will reply shortly.</span>
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

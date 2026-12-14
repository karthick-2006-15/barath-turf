import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, CheckCircle2, MapPin, MessageCircle, Phone } from 'lucide-react';
import axios from 'axios';
import { API } from '../lib/api';

export default function Contact() {
  const prefersReducedMotion = useReducedMotion();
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
      setTimeout(() => {
        setSubmitted(false);
        setForm({ name: '', phone: '', subject: '', message: '' });
      }, 3500);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWhatsApp = () => {
    const msg = `Hi, I'd like to enquire about a slot at Apex Sports Arena.\n\nName: ${form.name}\nPhone: ${form.phone}\nSubject: ${form.subject}\nMessage: ${form.message}`;
    window.open(`https://wa.me/919361932501?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const inputCls =
    'mt-1.5 w-full min-h-[48px] rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-base text-white placeholder:text-white/35 focus:border-[#9EFF00] focus:bg-white/[0.05] focus:outline-none transition-colors';

  return (
    <section id="contact" className="relative bg-black py-16 sm:py-20 md:py-28 border-t border-white/10">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-10 lg:px-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-12 lg:gap-16">
          {/* Left: info */}
          <div className="md:col-span-6 flex flex-col justify-between">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
            >
              <div className="font-display text-[10px] uppercase tracking-[0.35em] text-white/45">
                § Reach out
              </div>
              <h2
                className="mt-3 font-display font-black leading-[0.95] tracking-tight text-white"
                style={{ fontSize: 'clamp(2rem, 5.2vw, 4.75rem)' }}
              >
                Ready to
                <br />
                <span className="text-[#9EFF00]">book in?</span>
              </h2>
              <p className="mt-4 max-w-md text-sm sm:text-base text-white/65 leading-relaxed">
                Prefer to talk? Call us — someone&apos;s always around. Or drop us a note and we&apos;ll reply within the hour.
              </p>
            </motion.div>

            <div className="mt-8 space-y-3 border-t border-white/10 pt-6">
              <a
                href="tel:+919361932501"
                className="group flex min-h-[56px] items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0a0a0a] px-4 py-3 transition-colors hover:border-[#9EFF00]/60"
              >
                <div className="flex items-center gap-3">
                  <Phone size={18} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-display text-[10px] uppercase tracking-[0.25em] text-white/45">
                      Call 24/7
                    </div>
                    <div className="font-display text-base sm:text-lg font-bold text-white group-hover:text-[#9EFF00] transition-colors">
                      +91 93619 32501
                    </div>
                  </div>
                </div>
                <span className="text-xs text-white/40 group-hover:text-[#9EFF00]">↗</span>
              </a>

              <a
                href="https://wa.me/919361932501"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-[56px] items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0a0a0a] px-4 py-3 transition-colors hover:border-[#9EFF00]/60"
              >
                <div className="flex items-center gap-3">
                  <MessageCircle size={18} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-display text-[10px] uppercase tracking-[0.25em] text-white/45">
                      WhatsApp
                    </div>
                    <div className="font-display text-base sm:text-lg font-bold text-white group-hover:text-[#9EFF00] transition-colors">
                      Chat with Apex Desk
                    </div>
                  </div>
                </div>
                <span className="text-xs text-white/40 group-hover:text-[#9EFF00]">→</span>
              </a>

              <a
                href="https://maps.app.goo.gl/XNDL1EtN2WNawEwu5"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-[56px] items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0a0a0a] px-4 py-3 transition-colors hover:border-[#9EFF00]/60"
              >
                <div className="flex items-center gap-3">
                  <MapPin size={18} className="text-[#9EFF00] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-display text-[10px] uppercase tracking-[0.25em] text-white/45">
                      Location
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-white group-hover:text-[#9EFF00] transition-colors">
                      Maragatham Street, Guduvancheri, Maraimalai Nagar, TN 603202 · Open 24/7
                    </div>
                  </div>
                </div>
                <span className="text-xs text-white/40 group-hover:text-[#9EFF00]">Map →</span>
              </a>
            </div>
          </div>

          {/* Right: form */}
          <motion.form
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            onSubmit={handleSubmit}
            className="md:col-span-6 rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 sm:p-8"
          >
            <div className="font-display text-[10px] uppercase tracking-[0.35em] text-[#9EFF00] mb-6">
              — Send a note
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="block font-display text-[10px] uppercase tracking-[0.25em] text-white/60">
                  Your Name *
                </label>
                <input
                  id="contact-name"
                  type="text"
                  autoComplete="name"
                  className={inputCls}
                  placeholder="Enter your name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  data-testid="contact-name"
                />
              </div>

              <div>
                <label htmlFor="contact-phone" className="block font-display text-[10px] uppercase tracking-[0.25em] text-white/60">
                  Mobile Number *
                </label>
                <input
                  id="contact-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className={inputCls}
                  placeholder="+91 98765 43210"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  data-testid="contact-phone"
                />
              </div>

              <div>
                <label htmlFor="contact-subject" className="block font-display text-[10px] uppercase tracking-[0.25em] text-white/60">
                  Subject (Optional)
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  className={inputCls}
                  placeholder="Tournament, bulk booking, coaching..."
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block font-display text-[10px] uppercase tracking-[0.25em] text-white/60">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  className={`${inputCls} resize-none`}
                  rows="3"
                  placeholder="Tell us what you need..."
                  required
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  data-testid="contact-message"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                disabled={submitting || submitted}
                data-testid="send-message-btn"
                className="min-h-[48px] flex-1 rounded-full bg-[#9EFF00] px-6 py-3.5 font-display text-xs font-bold uppercase tracking-[0.15em] text-black transition-transform hover:scale-[1.01] disabled:opacity-50"
              >
                {submitting ? 'Sending…' : submitted ? '✓ Sent' : 'Send Message'}
              </button>
              <button
                type="button"
                onClick={handleWhatsApp}
                data-testid="whatsapp-btn"
                className="min-h-[48px] flex-1 rounded-full border border-white/25 px-6 py-3.5 font-display text-xs font-bold uppercase tracking-[0.15em] text-white transition-colors hover:border-[#9EFF00] hover:text-[#9EFF00]"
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
                <span>Message sent — we&apos;ll get back to you within the hour.</span>
              </div>
            )}
          </motion.form>
        </div>
      </div>
    </section>
  );
}

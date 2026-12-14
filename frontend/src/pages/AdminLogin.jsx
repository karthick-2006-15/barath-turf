import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Lock, Mail, Loader2, AlertCircle, Download, WifiOff, RefreshCw } from 'lucide-react';
import { API } from '@/lib/api';
import { useAdminPwa } from '@/hooks/useAdminPwa';
import AdminInstallModal from '@/components/admin/AdminInstallModal';

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
export default function AdminLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const pwa = useAdminPwa();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [installOpen, setInstallOpen] = useState(false);

  const isExpired = new URLSearchParams(location.search).get('expired') === '1';

  useEffect(() => {
    if (!pwa.isOnline) return undefined;
    let active = true;
    axios
      .get(`${API}/auth/me`, { withCredentials: true })
      .then((res) => {
        if (active && res.data?.user_id) {
          navigate('/admin/dashboard', { replace: true });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [navigate, pwa.isOnline]);

  const handleLogin = () => {
    const redirectUrl = window.location.origin + '/admin';
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  const handleStaffLogin = async (e) => {
    e.preventDefault();
    setError('');
    if (!pwa.isOnline) {
      setError('You are offline. Connect to internet before signing in.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter your staff email and password.');
      return;
    }
    setLoading(true);
    try {
      await axios.post(
        `${API}/auth/staff-login`,
        { email: email.trim(), password },
        { withCredentials: true }
      );
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white relative overflow-hidden flex items-center justify-center px-4 py-8 pt-[calc(24px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(158,255,0,0.12),transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(#9EFF00 1px, transparent 1px), linear-gradient(90deg, #9EFF00 1px, transparent 1px)',
          backgroundSize: '80px 80px',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#0a0a0a]/95 p-6 sm:p-8 shadow-2xl"
      >
        <div className="text-center mb-6">
          <div className="mb-4 inline-block">
            <div className="relative mx-auto h-9 w-9">
              <div className="absolute inset-0 rotate-45 border-2 border-[#9EFF00]" />
              <div className="absolute inset-[9px] rotate-45 bg-[#9EFF00]" />
            </div>
          </div>

          <div
            className="text-[10px] uppercase tracking-[0.35em] text-white/40 mb-2"
            style={{ fontFamily: 'Orbitron, sans-serif' }}
          >
            Apex Sports Arena · Admin App
          </div>
          <h1
            className="font-black leading-tight tracking-tight text-white text-2xl sm:text-3xl"
            style={{ fontFamily: 'Orbitron, sans-serif' }}
          >
            Staff & Admin <span className="text-[#9EFF00]">Sign In</span>
          </h1>
          <p className="text-white/55 text-xs sm:text-sm mt-2">
            Role-based access for Owner, Arena Admin, and Venue Staff.
          </p>
        </div>

        {pwa.updateWaiting && (
          <div
            role="status"
            aria-live="polite"
            data-testid="login-pwa-update-banner"
            className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-[#9EFF00]/40 bg-[#9EFF00]/15 px-3.5 py-2.5 text-xs text-[#9EFF00]"
          >
            <span className="font-semibold">Update available</span>
            <button
              type="button"
              disabled={pwa.isUpdating || !pwa.isOnline}
              onClick={pwa.applySwUpdate}
              data-testid="login-pwa-update-btn"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#9EFF00] px-3 py-1 text-[11px] font-bold text-black disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${pwa.isUpdating ? 'animate-spin' : ''}`} />
              {pwa.isUpdating ? 'Updating...' : 'Update now'}
            </button>
          </div>
        )}

        {!pwa.isOnline && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>Offline detected. Live internet is required to authenticate securely.</span>
          </div>
        )}

        {isExpired && !error && (
          <div
            data-testid="session-expired-notice"
            className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>Your session expired or was signed out. Please sign in again.</span>
          </div>
        )}

        <form onSubmit={handleStaffLogin} className="space-y-4">
          {error && (
            <div
              data-testid="login-error"
              className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="staff-email"
              className="block text-[11px] uppercase tracking-wider text-white/55 mb-1.5"
            >
              Staff / Admin Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="staff-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@apexsportarena.online"
                data-testid="staff-email-input"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black/70 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="staff-password"
              className="block text-[11px] uppercase tracking-wider text-white/55 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="staff-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                data-testid="staff-password-input"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-black/70 pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-[#9EFF00]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !pwa.isOnline}
            data-testid="staff-login-btn"
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9EFF00] text-black px-5 py-3 text-xs sm:text-sm font-black uppercase tracking-wider hover:bg-[#b5ff47] transition-colors disabled:opacity-60"
            style={{ fontFamily: 'Orbitron, sans-serif' }}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {loading ? 'Signing In...' : 'Sign In with Credentials'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-[10px] uppercase tracking-widest text-white/35">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <button
          type="button"
          onClick={handleLogin}
          disabled={!pwa.isOnline}
          data-testid="google-login-btn"
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 rounded-xl border border-white/15 bg-white text-black px-5 py-3 text-xs sm:text-sm font-bold hover:bg-[#9EFF00] transition-colors disabled:opacity-50"
          style={{ fontFamily: 'Orbitron, sans-serif' }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.5 12.3c0-.9-.1-1.5-.2-2.2H12v4.2h6.1c-.1 1-.8 2.6-2.3 3.6l3.4 2.6c2-1.9 3.3-4.6 3.3-8.2z"/>
            <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.4-2.6c-.9.6-2.2 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7l-3.5 2.7C3.9 20.5 7.6 23 12 23z"/>
            <path fill="#FBBC05" d="M5.6 13.6c-.2-.6-.4-1.3-.4-2 0-.7.1-1.4.3-2l-3.5-2.7C1.3 8.4 1 10.1 1 12s.3 3.6 1 5.1l3.6-2.7z"/>
            <path fill="#EA4335" d="M12 5.4c2.2 0 3.6 1 4.5 1.8L19.6 4C17.5 2.1 14.9 1 12 1 7.6 1 3.9 3.5 2 7.1L5.6 9.6C6.5 6.9 9 5.4 12 5.4z"/>
          </svg>
          Whitelisted Admin Google Sign-In
        </button>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-white/55">
          <Link to="/" className="hover:text-[#9EFF00] transition-colors">
            ← Public Arena Site
          </Link>
          <button
            type="button"
            onClick={() => setInstallOpen(true)}
            data-testid="login-install-pwa-btn"
            className="inline-flex items-center gap-1.5 text-[#9EFF00] font-semibold hover:underline"
          >
            <Download className="w-3.5 h-3.5" />
            {pwa.isInstalled ? 'Installed App' : 'Install Apex Admin'}
          </button>
        </div>
      </motion.div>

      <AdminInstallModal
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        pwa={pwa}
      />
    </div>
  );
}

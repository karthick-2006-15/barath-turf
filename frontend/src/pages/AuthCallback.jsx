import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { Loader } from 'lucide-react';
import { API } from '../lib/api';

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
export default function AuthCallback() {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState('Signing you in…');
  const hasProcessed = useRef(false);

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const hash = location.hash;
    const match = hash.match(/session_id=([^&]+)/);
    if (!match) {
      navigate('/admin/login', { replace: true });
      return;
    }
    const sessionId = match[1];

    (async () => {
      try {
        const r = await axios.post(
          `${API}/auth/session`,
          {},
          {
            headers: { 'X-Session-ID': sessionId },
            withCredentials: true,
          }
        );
        // Clear hash and go to dashboard
        window.history.replaceState({}, '', '/admin');
        navigate('/admin', { replace: true, state: { user: r.data } });
      } catch (err) {
        const msg = err.response?.data?.detail || 'Sign-in failed';
        setStatus(msg);
        setTimeout(() => navigate('/admin/login', { replace: true }), 1800);
      }
    })();
  }, [location.hash, navigate]);

  return (
    <div className="min-h-screen bg-black flex flex-col items-center justify-center">
      <Loader className="animate-spin text-[#9EFF00]" size={32} />
      <p className="mt-4 text-white/60 text-sm" style={{ fontFamily: 'Orbitron, sans-serif' }}>
        {status}
      </p>
    </div>
  );
}

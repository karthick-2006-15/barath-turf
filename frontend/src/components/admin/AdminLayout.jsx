import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  LayoutDashboard,
  CalendarDays,
  ClipboardList,
  Wallet,
  Users,
  BarChart3,
  UserCog,
  Settings,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { API } from '@/lib/api';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard, roles: ['OWNER', 'ADMIN', 'STAFF'] },
  { to: '/admin/bookings', label: 'Daily Bookings', icon: ClipboardList, roles: ['OWNER', 'ADMIN', 'STAFF'] },
  { to: '/admin/calendar', label: 'Calendar & Slots', icon: CalendarDays, roles: ['OWNER', 'ADMIN', 'STAFF'] },
  { to: '/admin/payments', label: 'Payments', icon: Wallet, roles: ['OWNER', 'ADMIN', 'STAFF'] },
  { to: '/admin/reports', label: 'Reports & CSV', icon: BarChart3, roles: ['OWNER', 'ADMIN'] },
  { to: '/admin/customers', label: 'Customers', icon: Users, roles: ['OWNER', 'ADMIN'] },
  { to: '/admin/staff', label: 'Staff & Activity', icon: UserCog, roles: ['OWNER', 'ADMIN', 'STAFF'] },
  { to: '/admin/settings', label: 'Settings & Audit', icon: Settings, roles: ['OWNER', 'ADMIN'] },
];

export const ROLE_BADGE_COLORS = {
  OWNER: 'bg-[#9EFF00]/15 text-[#9EFF00] border-[#9EFF00]/40',
  ADMIN: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  STAFF: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
};

export function formatINR(value) {
  const num = Number(value || 0);
  return `₹${num.toLocaleString('en-IN')}`;
}

export default function AdminLayout({ title, subtitle, actions, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    axios
      .get(`${API}/auth/me`, { withCredentials: true })
      .then((res) => {
        if (!active) return;
        setUser(res.data);
        setCheckingAuth(false);
      })
      .catch(() => {
        if (!active) return;
        navigate('/admin/login', { replace: true });
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const role = (user?.role || 'STAFF').toUpperCase();

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(role)),
    [role]
  );

  const handleLogout = async () => {
    try {
      await axios.post(`${API}/auth/logout`, {}, { withCredentials: true });
    } catch {
      // Clear local navigation regardless
    }
    navigate('/admin/login', { replace: true });
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
        <div className="text-center">
          <div className="w-8 h-8 rounded-full border-2 border-[#9EFF00] border-t-transparent animate-spin mx-auto mb-3" />
          <p className="text-xs uppercase tracking-[0.25em] text-white/50">
            Verifying Staff Session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-white/10 bg-[#080808] sticky top-0 h-screen">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <Link to="/admin/dashboard" className="flex items-center gap-2.5">
            <div className="relative h-6 w-6">
              <div className="absolute inset-0 rotate-45 border-2 border-[#9EFF00]" />
              <div className="absolute inset-[6px] rotate-45 bg-[#9EFF00]" />
            </div>
            <div>
              <div
                className="text-xs font-black tracking-wider text-white"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                APEX ARENA
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/40">
                Control Room
              </div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isOverviewAlias =
              item.to === '/admin/dashboard' && location.pathname === '/admin';
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors min-h-[40px] ${
                    isActive || isOverviewAlias
                      ? 'bg-[#9EFF00]/15 text-[#9EFF00] border border-[#9EFF00]/30'
                      : 'text-white/65 hover:text-white hover:bg-white/5 border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-white truncate">
                {user?.name || user?.email}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  ROLE_BADGE_COLORS[role] || ROLE_BADGE_COLORS.STAFF
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                {role}
              </span>
            </div>
            <div className="text-[11px] text-white/45 truncate">{user?.email}</div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-[11px] text-white/70 hover:text-white hover:border-white/30 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Site
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              data-testid="admin-logout-btn"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-300 hover:bg-red-500/20 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-40 border-b border-white/10 bg-[#080808]/95 backdrop-blur-md px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open admin navigation"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div
              className="text-xs font-black tracking-wider text-white truncate"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              APEX CONTROL ROOM
            </div>
            <div className="text-[11px] text-[#9EFF00] truncate">{title}</div>
          </div>
        </div>
        <span
          className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
            ROLE_BADGE_COLORS[role] || ROLE_BADGE_COLORS.STAFF
          }`}
        >
          {role}
        </span>
      </header>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#0a0a0a] border-r border-white/15 flex flex-col h-full p-4">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
              <span
                className="text-xs font-black text-[#9EFF00]"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                NAVIGATION
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-white/60 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-3 rounded-xl text-xs font-medium min-h-[44px] ${
                        isActive
                          ? 'bg-[#9EFF00]/15 text-[#9EFF00] border border-[#9EFF00]/30'
                          : 'text-white/70 hover:bg-white/5'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-xs text-white/75 truncate">{user?.name || user?.email}</div>
              <div className="flex gap-2">
                <Link
                  to="/"
                  className="flex-1 text-center rounded-lg border border-white/15 py-2.5 text-xs text-white/70"
                >
                  Arena Site
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex-1 rounded-lg bg-red-500/15 border border-red-500/30 py-2.5 text-xs text-red-300"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 bg-black">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 mb-5 border-b border-white/10">
            <div>
              <h1
                className="text-xl sm:text-2xl font-black tracking-tight text-white"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                {title}
              </h1>
              {subtitle && <p className="text-xs sm:text-sm text-white/55 mt-1">{subtitle}</p>}
            </div>
            {actions && (
              <div className="flex flex-wrap items-center gap-2">
                {typeof actions === 'function' ? actions({ user, role }) : actions}
              </div>
            )}
          </div>

          {(Array.isArray(children) ? children : [children]).map((child, idx) => (
            <React.Fragment key={idx}>
              {typeof child === 'function' ? child({ user, role }) : child}
            </React.Fragment>
          ))}
        </div>
      </main>
    </div>
  );
}

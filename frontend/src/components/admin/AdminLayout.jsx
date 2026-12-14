import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  X,
  ArrowLeft,
  ShieldCheck,
  Bell,
  Download,
  WifiOff,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import { API } from '@/lib/api';
import { useAdminPwa } from '@/hooks/useAdminPwa';
import AdminInstallModal from './AdminInstallModal';
import AdminAlertsDrawer from './AdminAlertsDrawer';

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

const MOBILE_PRIMARY_TABS = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, matchPaths: ['/admin', '/admin/dashboard'] },
  { to: '/admin/bookings', label: 'Bookings', icon: ClipboardList },
  { to: '/admin/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/admin/payments', label: 'Payments', icon: Wallet },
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
  const pwa = useAdminPwa();

  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const seenAlertIdsRef = useRef(null);
  const isLoggingOutRef = useRef(false);
  const { showDeviceNotification } = pwa;

  const verifySession = useCallback(
    async ({ silent = false } = {}) => {
      if (!navigator.onLine || isLoggingOutRef.current) {
        if (!silent) setCheckingAuth(false);
        return;
      }
      try {
        const res = await axios.get(`${API}/auth/me`, { withCredentials: true });
        if (!isLoggingOutRef.current) {
          setUser(res.data);
          setCheckingAuth(false);
        }
      } catch (err) {
        if (isLoggingOutRef.current) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403 || !silent) {
          navigate('/admin/login?expired=1', { replace: true });
        }
      }
    },
    [navigate]
  );

  useEffect(() => {
    verifySession({ silent: false });
  }, [verifySession]);

  // Global 401 session expiration interceptor for all admin requests
  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (res) => res,
      (err) => {
        if (isLoggingOutRef.current) {
          return Promise.reject(err);
        }
        const status = err?.response?.status;
        const reqUrl = String(err?.config?.url || '');
        if (status === 401 && (reqUrl.includes('/admin') || reqUrl.includes('/auth/me'))) {
          navigate('/admin/login?expired=1', { replace: true });
        }
        return Promise.reject(err);
      }
    );
    return () => {
      axios.interceptors.response.eject(interceptorId);
    };
  }, [navigate]);

  // Re-validate session when PWA resumes from background
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && !isLoggingOutRef.current) {
        verifySession({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [verifySession]);

  useEffect(() => {
    setMoreSheetOpen(false);
  }, [location.pathname]);

  // Poll sanitized admin notifications while online and authenticated
  const fetchAlerts = useCallback(async () => {
    if (!navigator.onLine || checkingAuth || !user || isLoggingOutRef.current) return;
    try {
      const res = await axios.get(`${API}/admin/alerts`, {
        params: { limit: 25 },
        withCredentials: true,
      });
      if (isLoggingOutRef.current) return;
      const items = res.data?.items || [];
      setAlerts(items);
      setUnreadCount(res.data?.unread_count || 0);

      if (seenAlertIdsRef.current === null) {
        seenAlertIdsRef.current = new Set(items.map((a) => a.notif_id));
      } else {
        const unseen = items.filter((a) => !seenAlertIdsRef.current.has(a.notif_id));
        unseen.forEach((a) => seenAlertIdsRef.current.add(a.notif_id));
        if (unseen.length > 0) {
          const latest = unseen[0];
          showDeviceNotification({
            title: latest.title,
            body: latest.body,
            url: latest.target_route || '/admin/bookings',
            tag: latest.notif_id,
          });
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, [checkingAuth, user, showDeviceNotification]);

  useEffect(() => {
    if (checkingAuth || !user || !pwa.isOnline) return undefined;
    fetchAlerts();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        fetchAlerts();
      }
    }, 25000);
    return () => window.clearInterval(timer);
  }, [checkingAuth, user, pwa.isOnline, fetchAlerts]);

  const handleMarkAlertsRead = async () => {
    try {
      await axios.post(`${API}/admin/alerts/read`, {}, { withCredentials: true });
      setAlerts((prev) => prev.map((a) => ({ ...a, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore when offline
    }
  };

  const role = (user?.role || 'STAFF').toUpperCase();

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(role)),
    [role]
  );

  const secondaryNav = useMemo(
    () =>
      visibleNav.filter(
        (item) => !MOBILE_PRIMARY_TABS.some((tab) => tab.to === item.to)
      ),
    [visibleNav]
  );

  const isMoreRouteActive = secondaryNav.some((item) => item.to === location.pathname);

  const handleLogout = async () => {
    isLoggingOutRef.current = true;
    setUser(null);
    try {
      await axios.delete(`${API}/admin/push/subscribe`, { withCredentials: true }).catch(() => {});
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
                APEX ADMIN
              </div>
              <div className="text-[10px] uppercase tracking-widest text-white/40">
                Arena PWA
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setAlertsDrawerOpen(true)}
            aria-label="Open notifications"
            data-testid="desktop-alerts-btn"
            className="relative p-2 rounded-lg border border-white/10 bg-white/[0.03] text-white/75 hover:border-[#9EFF00]/45 hover:text-[#9EFF00]"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 rounded-full bg-[#9EFF00] text-black text-[9px] font-black flex items-center justify-center px-1">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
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

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={() => setInstallModalOpen(true)}
            data-testid="sidebar-install-btn"
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 px-3 py-2 text-xs font-bold text-[#9EFF00] hover:bg-[#9EFF00]/20 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {pwa.isInstalled ? 'App & Alerts' : 'Install Apex Admin'}
          </button>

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

      {/* Mobile Top Header with iPhone Safe-Area Top Inset */}
      <header className="lg:hidden sticky top-0 z-40 border-b border-white/10 bg-[#080808]/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative h-6 w-6 shrink-0" aria-hidden="true">
              <div className="absolute inset-0 rotate-45 border-2 border-[#9EFF00]" />
              <div className="absolute inset-[6px] rotate-45 bg-[#9EFF00]" />
            </div>
            <div className="min-w-0">
              <div
                className="text-xs font-black tracking-wider text-white truncate"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                APEX ADMIN
              </div>
              <div className="text-[11px] text-[#9EFF00] truncate">{title}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAlertsDrawerOpen(true)}
              aria-label="Notifications"
              data-testid="mobile-alerts-btn"
              className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 rounded-full bg-[#9EFF00] text-black text-[9px] font-black flex items-center justify-center px-1">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              aria-label="Install Apex Admin"
              data-testid="mobile-install-btn"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 text-[#9EFF00]"
            >
              <Download className="w-4 h-4" />
            </button>

            <span
              className={`text-[10px] font-bold px-2 py-1 rounded-full border ${
                ROLE_BADGE_COLORS[role] || ROLE_BADGE_COLORS.STAFF
              }`}
            >
              {role}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 bg-black pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-8">
        {/* Offline & Service Worker Update Banners */}
        {!pwa.isOnline && (
          <div
            role="status"
            data-testid="admin-offline-banner"
            className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-center gap-2 text-center"
          >
            <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
            <span>
              <strong>Offline Mode:</strong> Live backend required for payments, collections, and booking updates.
            </span>
          </div>
        )}

        {pwa.updateWaiting && (
          <div
            role="status"
            aria-live="polite"
            data-testid="admin-pwa-update-banner"
            className="border-b border-[#9EFF00]/45 bg-[#9EFF00]/15 px-4 py-2.5 text-xs text-[#9EFF00] flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <span className="font-semibold">
                Update available – New version of Apex Admin is ready.
              </span>
              {pwa.updateDeferredNotice && (
                <span className="text-[11px] text-amber-200">
                  Finish your active booking or payment submission before updating.
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={pwa.isUpdating || !pwa.isOnline}
              onClick={pwa.applySwUpdate}
              data-testid="admin-pwa-update-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#9EFF00] px-3 py-1.5 text-[11px] font-bold text-black hover:brightness-110 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pwa.isUpdating ? 'animate-spin' : ''}`} />
              {pwa.isUpdating ? 'Updating...' : 'Update now'}
            </button>
          </div>
        )}

        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 mb-5 border-b border-white/10">
            <div>
              <h1
                className="text-lg sm:text-2xl font-black tracking-tight text-white"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                {title}
              </h1>
              {subtitle && <p className="text-xs sm:text-sm text-white/55 mt-1">{subtitle}</p>}
            </div>
            {actions && (
              <div className="flex flex-wrap items-center gap-2">
                {typeof actions === 'function' ? actions({ user, role, isOnline: pwa.isOnline }) : actions}
              </div>
            )}
          </div>

          {(Array.isArray(children) ? children : [children]).map((child, idx) => (
            <React.Fragment key={idx}>
              {typeof child === 'function'
                ? child({ user, role, isOnline: pwa.isOnline })
                : child}
            </React.Fragment>
          ))}
        </div>
      </main>

      {/* Mobile Bottom 5-Tab Navigation (Dashboard, Bookings, Calendar, Payments, More) */}
      <nav
        aria-label="Apex Admin mobile navigation"
        data-testid="admin-mobile-bottom-nav"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-black/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-1">
          {MOBILE_PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.matchPaths
              ? tab.matchPaths.includes(location.pathname)
              : location.pathname === tab.to;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                data-testid={`admin-bottom-${tab.label.toLowerCase()}`}
                className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[10px] font-medium transition-colors ${
                  active ? 'text-[#9EFF00] font-bold' : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon size={18} aria-hidden="true" />
                <span className="mt-1 leading-none tracking-tight">{tab.label}</span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            data-testid="admin-bottom-more"
            className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[10px] font-medium transition-colors ${
              moreSheetOpen || isMoreRouteActive
                ? 'text-[#9EFF00] font-bold'
                : 'text-white/65 hover:text-white'
            }`}
          >
            <MoreHorizontal size={18} aria-hidden="true" />
            <span className="mt-1 leading-none tracking-tight">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer Sheet */}
      {moreSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/80 backdrop-blur-sm">
          <div className="fixed inset-0" onClick={() => setMoreSheetOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More Admin Sections"
            className="relative z-10 w-full rounded-t-3xl border-t border-white/15 bg-[#0b0b0b] p-5 pb-[calc(20px+env(safe-area-inset-bottom))] space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <div className="text-xs font-black text-white" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                  More Controls
                </div>
                <div className="text-[11px] text-white/50">
                  {user?.name || user?.email} · {role}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="p-2 rounded-lg text-white/60 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {secondaryNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl border px-3.5 py-3 text-xs font-semibold min-h-[46px] ${
                        isActive
                          ? 'border-[#9EFF00]/40 bg-[#9EFF00]/15 text-[#9EFF00]'
                          : 'border-white/10 bg-black/60 text-white/80'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  setInstallModalOpen(true);
                }}
                className="flex items-center justify-between rounded-xl border border-[#9EFF00]/35 bg-[#9EFF00]/10 px-3.5 py-3 text-xs font-bold text-[#9EFF00] min-h-[46px]"
              >
                <span className="flex items-center gap-3">
                  <Download className="w-4 h-4" />
                  <span>{pwa.isInstalled ? 'App Status & Push Alerts' : 'Install Apex Admin App'}</span>
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
              <Link
                to="/"
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 text-xs text-white/75"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Public Site
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/15 text-xs font-bold text-red-300"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        pwa={pwa}
      />

      <AdminAlertsDrawer
        open={alertsDrawerOpen}
        onClose={() => setAlertsDrawerOpen(false)}
        alerts={alerts}
        unreadCount={unreadCount}
        onMarkAllRead={handleMarkAlertsRead}
      />
    </div>
  );
}

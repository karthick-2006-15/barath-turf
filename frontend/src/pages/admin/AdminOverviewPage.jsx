import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  CalendarCheck,
  IndianRupee,
  CreditCard,
  Banknote,
  Clock,
  CheckCircle2,
  XCircle,
  Grid,
  RefreshCw,
  ArrowRight,
  Smartphone,
  Wallet,
  PlusCircle,
} from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import CreateManualBookingModal from '@/components/admin/CreateManualBookingModal';
import { API } from '@/lib/api';

const RANGE_OPTIONS = [
  { id: 'today', label: 'Daily (Today)' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
  { id: 'custom', label: 'Custom' },
];

export default function AdminOverviewPage() {
  const [range, setRange] = useState('today');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualOpen, setManualOpen] = useState(false);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { range };
      if (range === 'custom') {
        if (!startDate || !endDate) {
          setLoading(false);
          return;
        }
        params.start_date = startDate;
        params.end_date = endDate;
      }
      const res = await axios.get(`${API}/admin/overview`, {
        params,
        withCredentials: true,
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate]);

  useEffect(() => {
    if (range !== 'custom' || (startDate && endDate)) {
      fetchOverview();
    }
  }, [range, startDate, endDate, fetchOverview]);

  const kpis = [
    {
      label: range === 'today' ? "Today's Bookings" : 'Total Bookings',
      value: data?.total_bookings ?? 0,
      icon: CalendarCheck,
      tone: 'text-white',
    },
    {
      label: range === 'today' ? "Today's Booking Value" : 'Total Booking Value',
      value: formatINR(data?.total_revenue ?? 0),
      icon: IndianRupee,
      tone: 'text-[#9EFF00]',
    },
    {
      label: 'Online Advance (30%)',
      value: formatINR(data?.online_advance_collected ?? 0),
      icon: Wallet,
      tone: 'text-emerald-400',
    },
    {
      label: 'Full Online (100%)',
      value: formatINR(data?.full_online_payments ?? 0),
      icon: CreditCard,
      tone: 'text-emerald-300',
    },
    {
      label: 'Venue Balance Pending',
      value: formatINR(data?.pending_balance ?? 0),
      icon: Clock,
      tone: 'text-amber-400',
    },
    {
      label: 'Cash at Venue',
      value: formatINR(data?.cash_collected ?? 0),
      icon: Banknote,
      tone: 'text-sky-400',
    },
    {
      label: 'UPI at Venue',
      value: formatINR(data?.upi_collected ?? 0),
      icon: Smartphone,
      tone: 'text-cyan-300',
    },
    {
      label: 'Available Slots',
      value: data?.available_slots ?? 0,
      icon: Grid,
      tone: 'text-[#9EFF00]',
    },
    {
      label: 'Booked Slots',
      value: data?.booked_slots ?? 0,
      icon: CheckCircle2,
      tone: 'text-white',
    },
    {
      label: 'Cancelled Bookings',
      value: data?.cancelled_bookings ?? 0,
      icon: XCircle,
      tone: 'text-red-400',
    },
  ];

  const collectedTotal = Number(data?.online_collected ?? 0) + Number(data?.venue_collected ?? 0);

  return (
    <AdminLayout
      title="Operations & Financial Overview"
      subtitle={
        data
          ? `Showing ${data.start_date}${data.end_date !== data.start_date ? ` to ${data.end_date}` : ''} · Live MongoDB totals`
          : 'Live metrics across bookings, payments, and slot inventory'
      }
      actions={({ isOnline }) => (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            disabled={!isOnline}
            data-testid="overview-create-manual-booking-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-3.5 py-2 text-xs font-black uppercase tracking-wider hover:bg-[#b8ff47] transition-colors disabled:opacity-45"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Create Manual Booking
          </button>
          <button
            type="button"
            onClick={fetchOverview}
            disabled={!isOnline}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:border-[#9EFF00]/50 transition-colors disabled:opacity-45"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      )}
    >
      {({ role }) => (
        <div className="space-y-5">
          {/* Date Filters */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#0a0a0a] p-3">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                data-testid={`overview-range-${opt.id}`}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  range === opt.id
                    ? 'bg-[#9EFF00] text-black'
                    : 'bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {range === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white"
                />
                <span className="text-xs text-white/40">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          {/* 10 Complete KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {kpis.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-3.5 sm:p-4 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] sm:text-[11px] uppercase tracking-wider text-white/55 font-medium leading-tight">
                      {item.label}
                    </span>
                    <Icon className={`w-4 h-4 shrink-0 ${item.tone}`} />
                  </div>
                  <div
                    className={`text-lg sm:text-xl font-black tracking-tight ${item.tone}`}
                    style={{ fontFamily: 'Orbitron, sans-serif' }}
                  >
                    {loading && !data ? '—' : item.value}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Revenue Breakdown & Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 sm:p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2
                    className="text-sm font-bold text-white"
                    style={{ fontFamily: 'Orbitron, sans-serif' }}
                  >
                    Revenue & Collections Trend
                  </h2>
                  <p className="text-xs text-white/50">
                    Online collected vs venue collected vs pending balance
                  </p>
                </div>
              </div>
              <div className="h-64 w-full">
                {data?.revenue_trend?.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.revenue_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="date" stroke="rgba(255,255,255,0.45)" fontSize={11} />
                      <YAxis stroke="rgba(255,255,255,0.45)" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0c0c0c',
                          borderColor: 'rgba(255,255,255,0.15)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="online_collected" name="Online" fill="#9EFF00" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="venue_collected" name="Venue" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pending_balance" name="Pending" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-white/40">
                    No trend records for the selected period.
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div>
                <h2
                  className="text-sm font-bold text-white mb-3"
                  style={{ fontFamily: 'Orbitron, sans-serif' }}
                >
                  Quick Operations
                </h2>
                <div className="space-y-2.5">
                  <Link
                    to="/admin/bookings"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/60 px-3.5 py-3 text-xs font-medium text-white hover:border-[#9EFF00]/50 transition-colors"
                  >
                    <span>Daily 24-Slot Schedule & Arrivals</span>
                    <ArrowRight className="w-4 h-4 text-[#9EFF00]" />
                  </Link>
                  <Link
                    to="/admin/payments"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/60 px-3.5 py-3 text-xs font-medium text-white hover:border-[#9EFF00]/50 transition-colors"
                  >
                    <span>Collect Pending Venue Balances</span>
                    <ArrowRight className="w-4 h-4 text-[#9EFF00]" />
                  </Link>
                  <Link
                    to="/admin/calendar"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/60 px-3.5 py-3 text-xs font-medium text-white hover:border-[#9EFF00]/50 transition-colors"
                  >
                    <span>Booking Calendar & Blocked Slots</span>
                    <ArrowRight className="w-4 h-4 text-[#9EFF00]" />
                  </Link>
                  {['OWNER', 'ADMIN'].includes(role) && (
                    <Link
                      to="/admin/reports"
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-black/60 px-3.5 py-3 text-xs font-medium text-white hover:border-[#9EFF00]/50 transition-colors"
                    >
                      <span>Financial Reports & CSV Export</span>
                      <ArrowRight className="w-4 h-4 text-[#9EFF00]" />
                    </Link>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#9EFF00]/20 bg-[#9EFF00]/5 p-3 text-xs text-white/75">
                <div className="font-semibold text-[#9EFF00] mb-1">
                  Net Collected ({formatINR(collectedTotal)})
                </div>
                Pending dues of {formatINR(data?.pending_balance ?? 0)} remain excluded from collected revenue until settled at the venue.
              </div>
            </div>
          </div>
        </div>
      )}
      {manualOpen && (
        <CreateManualBookingModal
          onClose={() => setManualOpen(false)}
          onCreated={() => fetchOverview()}
        />
      )}
    </AdminLayout>
  );
}

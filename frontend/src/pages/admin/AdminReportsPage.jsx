import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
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
import { Download, RefreshCw } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import { API } from '@/lib/api';

export default function AdminReportsPage() {
  const [range, setRange] = useState('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [method, setMethod] = useState('');
  const [bookingStatus, setBookingStatus] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildParams = useCallback(() => {
    const params = { range };
    if (range === 'custom' && startDate && endDate) {
      params.start_date = startDate;
      params.end_date = endDate;
    }
    if (method) params.method = method;
    if (bookingStatus) params.booking_status = bookingStatus;
    return params;
  }, [range, startDate, endDate, method, bookingStatus]);

  const fetchReport = useCallback(async () => {
    if (range === 'custom' && (!startDate || !endDate)) return;
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/reports`, {
        params: buildParams(),
        withCredentials: true,
      });
      setReport(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load financial report.');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, buildParams]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleDownloadCsv = async () => {
    try {
      const res = await axios.get(`${API}/admin/reports/csv`, {
        params: buildParams(),
        withCredentials: true,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `apex_financial_report_${range}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to export CSV.');
    }
  };

  const summary = report || {};
  const cards = [
    { label: 'Total Booking Value', value: formatINR(summary.total_booking_value), tone: 'text-white' },
    { label: 'Net Collected Amount', value: formatINR(summary.net_collected_amount), tone: 'text-[#9EFF00]' },
    { label: 'Online Payments (Razorpay)', value: formatINR(summary.total_online_payments), tone: 'text-emerald-400' },
    { label: 'Advance Payments (30%)', value: formatINR(summary.total_advance_payments), tone: 'text-sky-300' },
    { label: 'Full Payments (100%)', value: formatINR(summary.total_full_payments), tone: 'text-sky-400' },
    { label: 'Venue Cash Collections', value: formatINR(summary.total_cash_collections), tone: 'text-emerald-300' },
    { label: 'Venue UPI Collections', value: formatINR(summary.total_upi_collections), tone: 'text-cyan-300' },
    { label: 'Venue Card / Other', value: formatINR(summary.total_card_other_collections), tone: 'text-sky-200' },
    { label: 'Outstanding Balance', value: formatINR(summary.total_outstanding_balance), tone: 'text-amber-400' },
    { label: 'Total Refunds', value: formatINR(summary.total_refunds), tone: 'text-purple-300' },
    {
      label: 'Manual vs Online Bookings',
      value: `${summary.manual_bookings_count ?? 0} / ${summary.online_bookings_count ?? 0}`,
      tone: 'text-white',
    },
  ];

  return (
    <AdminLayout
      title="Revenue & Financial Reports"
      subtitle="Distinguishes booking value, actual collected revenue (online + venue), outstanding dues, and refunds"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            data-testid="download-csv-btn"
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-3.5 text-xs font-black uppercase tracking-wider hover:bg-[#b5ff47]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={fetchReport}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#0a0a0a] p-3">
          {['daily', 'weekly', 'monthly', 'custom'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold capitalize ${
                range === r ? 'bg-[#9EFF00] text-black' : 'bg-white/5 text-white/70 hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}

          {range === 'custom' && (
            <div className="flex items-center gap-2">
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

          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="min-h-[36px] rounded-lg border border-white/15 bg-black px-3 text-xs text-white ml-auto"
          >
            <option value="">All Payment Methods</option>
            <option value="RAZORPAY">Razorpay Online</option>
            <option value="CASH">Cash (Venue)</option>
            <option value="UPI">UPI (Venue)</option>
            <option value="CARD">Card (Venue)</option>
            <option value="OTHER">Other (Venue)</option>
          </select>

          <select
            value={bookingStatus}
            onChange={(e) => setBookingStatus(e.target.value)}
            className="min-h-[36px] rounded-lg border border-white/15 bg-black px-3 text-xs text-white"
          >
            <option value="">All Booking Statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Financial Summary Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
          {cards.map((c) => (
            <div
              key={c.label}
              className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 flex flex-col gap-1.5"
            >
              <span className="text-[11px] uppercase tracking-wider text-white/50">{c.label}</span>
              <span
                className={`text-lg sm:text-xl font-black ${c.tone}`}
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                {loading && !report ? '—' : c.value}
              </span>
            </div>
          ))}
        </div>

        {/* Trend Chart */}
        <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 sm:p-5">
          <h2
            className="text-sm font-bold text-white mb-1"
            style={{ fontFamily: 'Orbitron, sans-serif' }}
          >
            Daily Cashflow & Outstanding Trend
          </h2>
          <p className="text-xs text-white/50 mb-4">
            Unpaid balances remain tracked separately from collected revenue.
          </p>
          <div className="h-64 w-full">
            {report?.daily_breakdown?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.daily_breakdown}>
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
                  <Bar dataKey="online_payments" name="Online" fill="#9EFF00" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="venue_collections" name="Venue" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="outstanding_balance" name="Outstanding" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-white/40">
                No transactions in selected date range.
              </div>
            )}
          </div>
        </div>

        {/* Staff-wise Venue & Manual Collections */}
        {report?.staff_collections?.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-x-auto">
            <div className="px-4 py-3 border-b border-white/10">
              <h2
                className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                Staff-Wise Offline Collections
              </h2>
            </div>
            <table className="w-full text-left min-w-[600px] text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-white/45 bg-black/50">
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4 text-right">Cash</th>
                  <th className="py-2.5 px-4 text-right">UPI</th>
                  <th className="py-2.5 px-4 text-right">Card / Other</th>
                  <th className="py-2.5 px-4 text-right">Transactions</th>
                  <th className="py-2.5 px-4 text-right">Total Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {report.staff_collections.map((st) => (
                  <tr key={st.user_id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-semibold text-white">{st.name}</td>
                    <td className="py-3 px-4 text-white/60">{st.role}</td>
                    <td className="py-3 px-4 text-right text-emerald-300">{formatINR(st.cash)}</td>
                    <td className="py-3 px-4 text-right text-cyan-300">{formatINR(st.upi)}</td>
                    <td className="py-3 px-4 text-right text-sky-300">{formatINR((st.card || 0) + (st.other || 0))}</td>
                    <td className="py-3 px-4 text-right text-white/70">{st.count}</td>
                    <td className="py-3 px-4 text-right font-black text-[#9EFF00]">{formatINR(st.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

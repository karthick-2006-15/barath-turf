import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Search, Users, RefreshCw, Phone, Calendar } from 'lucide-react';
import AdminLayout, { formatINR } from '@/components/admin/AdminLayout';
import { API } from '@/lib/api';

export default function AdminCustomersPage() {
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/customers`, {
        params: { search: search.trim() || undefined, limit: 100 },
        withCredentials: true,
      });
      setCustomers(res.data?.items || res.data?.customers || []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const openCustomerHistory = async (customer) => {
    setSelectedCustomer(customer);
    try {
      const res = await axios.get(
        `${API}/admin/customers/${encodeURIComponent(customer.phone)}`,
        { withCredentials: true }
      );
      setDetail({ customer, bookings: res.data?.bookings || [] });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load customer history.');
    }
  };

  return (
    <AdminLayout
      title="Customer Directory"
      subtitle="Booking totals, paid amounts, pending balances, and full per-customer history"
      actions={
        <button
          type="button"
          onClick={fetchCustomers}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name or phone number..."
              data-testid="customers-search-input"
              className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0a0a0a] pl-10 pr-4 text-xs text-white placeholder-white/35 focus:outline-none focus:border-[#9EFF00]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-x-auto">
            <table className="w-full text-left min-w-[600px]">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-white/45 bg-black/50">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4 text-right">Bookings</th>
                  <th className="py-2.5 px-4 text-right">Total Paid</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                  <th className="py-2.5 px-4">Last Booking</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {customers.map((c) => (
                  <tr
                    key={c.phone}
                    onClick={() => openCustomerHistory(c)}
                    className={`cursor-pointer transition-colors ${
                      selectedCustomer?.phone === c.phone
                        ? 'bg-[#9EFF00]/10'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{c.name || 'Customer'}</div>
                      <div className="text-[11px] text-white/50">{c.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">{c.total_bookings || 0}</td>
                    <td className="py-3 px-4 text-right text-emerald-400 font-semibold">
                      {formatINR(c.total_paid || 0)}
                    </td>
                    <td className="py-3 px-4 text-right text-amber-300 font-bold">
                      {formatINR(c.pending_balance || 0)}
                    </td>
                    <td className="py-3 px-4 text-white/60">{c.last_booking_date || '—'}</td>
                  </tr>
                ))}
                {customers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-white/40">
                      No customer profiles match your query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Customer History Detail */}
        <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 sm:p-5 h-fit">
          {detail?.customer ? (
            <div className="space-y-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#9EFF00]">
                  <Users className="w-3.5 h-3.5" />
                  Customer Profile
                </div>
                <h2
                  className="text-lg font-black text-white mt-1"
                  style={{ fontFamily: 'Orbitron, sans-serif' }}
                >
                  {detail.customer.name}
                </h2>
                <div className="flex items-center gap-1.5 text-xs text-white/60 mt-1">
                  <Phone className="w-3.5 h-3.5" />
                  {detail.customer.phone}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-black/60 p-3 text-center">
                <div>
                  <div className="text-[10px] text-white/45">Bookings</div>
                  <div className="text-sm font-bold text-white">
                    {detail.customer.total_bookings || 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/45">Paid</div>
                  <div className="text-sm font-bold text-emerald-400">
                    {formatINR(detail.customer.total_paid || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-white/45">Due</div>
                  <div className="text-sm font-bold text-[#9EFF00]">
                    {formatINR(detail.customer.pending_balance || 0)}
                  </div>
                </div>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                <div className="text-[11px] uppercase tracking-wider text-white/50">
                  Booking History ({detail.bookings?.length || 0})
                </div>
                {(detail.bookings || []).map((b) => (
                  <div
                    key={b.booking_id}
                    className="rounded-xl border border-white/10 bg-black/60 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#9EFF00]">{b.booking_id}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                        {b.settlement_status || b.payment_status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-white/75">
                      <Calendar className="w-3.5 h-3.5 text-white/40" />
                      {b.booking_date} · {(b.slots || []).map((s) => s.time).join(', ')}
                    </div>
                    <div className="text-white/55">
                      Total {formatINR(b.total_amount)} · Paid{' '}
                      {formatINR(b.amount_paid_total ?? b.online_amount_paid)} · Balance{' '}
                      {formatINR(b.remaining_balance)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-white/45">
              Select a customer from the directory to view their full booking and payment history.
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { UserPlus, KeyRound, Power, RefreshCw, ShieldCheck } from 'lucide-react';
import AdminLayout, { ROLE_BADGE_COLORS, formatINR } from '@/components/admin/AdminLayout';
import { API } from '@/lib/api';

export default function AdminStaffPage() {
  const [staff, setStaff] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'STAFF',
    password: '',
  });
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [activityRes, staffRes] = await Promise.all([
        axios.get(`${API}/admin/staff/activity`, { withCredentials: true }),
        axios
          .get(`${API}/admin/staff`, { withCredentials: true })
          .catch(() => ({ data: { staff: [] } })),
      ]);
      setActivity(activityRes.data?.collections || activityRes.data?.activity || []);
      const sList = Array.isArray(staffRes.data) ? staffRes.data : staffRes.data?.staff || [];
      setStaff(sList);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load staff information.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await axios.post(`${API}/admin/staff`, newStaff, { withCredentials: true });
      setMsg(`Created ${newStaff.role} account for ${newStaff.email}.`);
      setShowAdd(false);
      setNewStaff({ name: '', email: '', phone: '', role: 'STAFF', password: '' });
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create staff member.');
    }
  };

  const handleToggleActive = async (member) => {
    try {
      await axios.patch(
        `${API}/admin/staff/${member.user_id}`,
        { is_active: !(member.is_active !== false) },
        { withCredentials: true }
      );
      setMsg(`Updated active status for ${member.email}.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update status.');
    }
  };

  const handleChangeRole = async (member, role) => {
    try {
      await axios.patch(
        `${API}/admin/staff/${member.user_id}`,
        { role },
        { withCredentials: true }
      );
      setMsg(`Changed ${member.email} role to ${role}.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update role.');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await axios.post(
        `${API}/admin/staff/${resetTarget.user_id}/reset-password`,
        { new_password: resetPassword },
        { withCredentials: true }
      );
      setMsg(`Password reset completed for ${resetTarget.email}.`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reset password.');
    }
  };

  return (
    <AdminLayout
      title="Staff Management & Activity"
      subtitle="Role-based team accounts (Owner, Admin, Staff) and venue collection audit trail"
      actions={({ role, isOnline }) => (
        <div className="flex items-center gap-2">
          {role === 'OWNER' && (
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => setShowAdd(true)}
              data-testid="add-staff-btn"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#9EFF00] text-black px-3.5 text-xs font-black uppercase tracking-wider hover:bg-[#b5ff47] disabled:opacity-40"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Staff
            </button>
          )}
          <button
            type="button"
            disabled={!isOnline}
            onClick={loadData}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}
    >
      {({ role, isOnline }) => (
        <div className="space-y-6">
          {msg && (
            <div className="rounded-xl border border-[#9EFF00]/30 bg-[#9EFF00]/10 px-4 py-2.5 text-xs text-[#9EFF00]">
              {msg}
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          {['OWNER', 'ADMIN'].includes(role) && (
            <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                <h2
                  className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider"
                  style={{ fontFamily: 'Orbitron, sans-serif' }}
                >
                  Team Directory ({staff.length})
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[660px]">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-white/45 bg-black/50">
                      <th className="py-2.5 px-4">Member</th>
                      <th className="py-2.5 px-4">Role</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Phone</th>
                      <th className="py-2.5 px-4 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs">
                    {staff.map((m) => {
                      const active = m.is_active !== false;
                      const mRole = (m.role || 'STAFF').toUpperCase();
                      return (
                        <tr key={m.user_id || m.email}>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-white">{m.name}</div>
                            <div className="text-[11px] text-white/50">{m.email}</div>
                          </td>
                          <td className="py-3 px-4">
                            {role === 'OWNER' ? (
                              <select
                                value={mRole}
                                onChange={(e) => handleChangeRole(m, e.target.value)}
                                className="rounded-lg border border-white/15 bg-black px-2.5 py-1 text-xs text-white"
                              >
                                <option value="OWNER">OWNER</option>
                                <option value="ADMIN">ADMIN</option>
                                <option value="STAFF">STAFF</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  ROLE_BADGE_COLORS[mRole] || ROLE_BADGE_COLORS.STAFF
                                }`}
                              >
                                <ShieldCheck className="w-3 h-3" />
                                {mRole}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                active
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-red-500/30 bg-red-500/10 text-red-300'
                              }`}
                            >
                              {active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-white/60">{m.phone || '—'}</td>
                          <td className="py-3 px-4 text-right">
                            {role === 'OWNER' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setResetTarget(m)}
                                  title="Reset Password"
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white/75 hover:border-[#9EFF00]"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  Reset
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleActive(m)}
                                  title={active ? 'Deactivate' : 'Activate'}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
                                    active
                                      ? 'border-red-500/30 text-red-300 hover:bg-red-500/10'
                                      : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                                  }`}
                                >
                                  <Power className="w-3 h-3" />
                                  {active ? 'Disable' : 'Enable'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-white/30">Owner Only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Staff Collection Activity */}
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10">
              <h2
                className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider"
                style={{ fontFamily: 'Orbitron, sans-serif' }}
              >
                {role === 'STAFF' ? 'Your Collection History' : 'Recent Staff Collections & Actions'}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[640px]">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-white/45 bg-black/50">
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-4">Booking ID</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {activity.map((item) => (
                    <tr key={item.payment_record_id || item.payment_id}>
                      <td className="py-3 px-4 font-semibold text-white">
                        {item.collected_by_name || item.collected_by || 'Staff'}
                      </td>
                      <td className="py-3 px-4 text-[#9EFF00] font-bold">{item.booking_id}</td>
                      <td className="py-3 px-4">{item.customer_name}</td>
                      <td className="py-3 px-4">{item.method}</td>
                      <td className="py-3 px-4 text-right font-bold text-sky-400">
                        {formatINR(item.amount)}
                      </td>
                      <td className="py-3 px-4 text-white/50 text-[11px]">
                        {item.created_at ? new Date(item.created_at).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                  {activity.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-white/40">
                        No venue balance collections logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d0d0d] p-5 space-y-4">
            <h3
              className="text-base font-black text-white"
              style={{ fontFamily: 'Orbitron, sans-serif' }}
            >
              Create Staff / Admin Account
            </h3>
            <form onSubmit={handleCreateStaff} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newStaff.name}
                onChange={(e) => setNewStaff((p) => ({ ...p, name: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={newStaff.email}
                onChange={(e) => setNewStaff((p) => ({ ...p, email: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              />
              <input
                type="tel"
                placeholder="Phone Number (Optional)"
                value={newStaff.phone}
                onChange={(e) => setNewStaff((p) => ({ ...p, phone: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              />
              <select
                value={newStaff.role}
                onChange={(e) => setNewStaff((p) => ({ ...p, role: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              >
                <option value="STAFF">STAFF (Operations & Collections)</option>
                <option value="ADMIN">ADMIN (Bookings, Reports & Customers)</option>
                <option value="OWNER">OWNER (Full Access)</option>
              </select>
              <input
                type="password"
                required
                minLength={8}
                placeholder="Initial Password (min 8 characters)"
                value={newStaff.password}
                onChange={(e) => setNewStaff((p) => ({ ...p, password: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              />
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="flex-1 min-h-[42px] rounded-xl border border-white/15 text-xs text-white/70"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-create-staff"
                  className="flex-1 min-h-[42px] rounded-xl bg-[#9EFF00] text-black text-xs font-black"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d0d0d] p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              Reset Password · {resetTarget.email}
            </h3>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <input
                type="password"
                required
                minLength={8}
                placeholder="New password (min 8 chars)"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3 text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="flex-1 min-h-[40px] rounded-xl border border-white/15 text-xs text-white/70"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[40px] rounded-xl bg-[#9EFF00] text-black text-xs font-bold"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

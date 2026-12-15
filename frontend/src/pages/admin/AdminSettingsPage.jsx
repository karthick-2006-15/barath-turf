import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Settings, ShieldCheck, RefreshCw, Save } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { API } from '@/lib/api';

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    setError('');
    try {
      const logsRes = await axios.get(`${API}/admin/audit-logs`, {
        params: { action: actionFilter || undefined, limit: 80 },
        withCredentials: true,
      });
      setAuditLogs(logsRes.data?.items || logsRes.data?.logs || []);

      try {
        const settingsRes = await axios.get(`${API}/admin/settings`, {
          withCredentials: true,
        });
        setSettings(settingsRes.data);
      } catch {
        // Non-owner ADMIN users still see Audit Logs without OWNER settings access
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load settings or audit logs.');
    }
  }, [actionFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMsg('');
    setError('');
    try {
      const res = await axios.put(
        `${API}/admin/settings`,
        {
          arena_name: settings.arena_name,
          contact_phone: settings.contact_phone || '',
          address: settings.address || '',
          operating_hours: settings.operating_hours || '',
        },
        { withCredentials: true }
      );
      setSettings(res.data);
      setMsg('Arena settings saved.');
      fetchData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      title="Arena Settings & Audit Logs"
      subtitle="Owner-only system configuration and immutable financial/operational audit log trail"
      actions={
        <button
          type="button"
          onClick={fetchData}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      }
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

          {role === 'OWNER' && settings && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="flex items-center gap-2 font-heading text-sm font-semibold text-[#9EFF00]">
                <Settings className="w-4 h-4" />
                Arena &amp; Payment Configuration (Owner Only)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">Arena Name</label>
                  <input
                    type="text"
                    value={settings.arena_name || ''}
                    onChange={(e) => setSettings((p) => ({ ...p, arena_name: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3.5 text-sm sm:text-base text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">Contact Phone</label>
                  <input
                    type="text"
                    value={settings.contact_phone || ''}
                    onChange={(e) => setSettings((p) => ({ ...p, contact_phone: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3.5 text-sm sm:text-base text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">Operating Hours</label>
                  <input
                    type="text"
                    value={settings.operating_hours || ''}
                    onChange={(e) => setSettings((p) => ({ ...p, operating_hours: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3.5 text-sm sm:text-base text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">Arena Address</label>
                <input
                  type="text"
                  value={settings.address || ''}
                  onChange={(e) => setSettings((p) => ({ ...p, address: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-white/15 bg-black px-3.5 text-sm sm:text-base text-white"
                />
              </div>

              <button
                type="submit"
                disabled={saving || !isOnline}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#9EFF00] text-black px-4 text-xs sm:text-sm font-semibold hover:bg-[#b5ff47] disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </form>
          )}

          {/* Audit Logs */}
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-heading text-sm sm:text-base font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-[#9EFF00]" />
                Immutable Audit Log ({auditLogs.length})
              </div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="min-h-[38px] rounded-lg border border-white/15 bg-black px-3 text-xs sm:text-sm text-white"
              >
                <option value="">All Actions</option>
                <option value="BOOKING_CREATED">Booking Created</option>
                <option value="BOOKING_CONFIRMED">Booking Confirmed</option>
                <option value="BOOKING_CANCELLED">Booking Cancelled</option>
                <option value="PAYMENT_COLLECTED">Venue Payment Collected</option>
                <option value="BALANCE_UPDATED">Balance Updated</option>
                <option value="PAYMENT_ADJUSTMENT_MADE">Owner Adjustment</option>
                <option value="SLOT_BLOCKED">Slot Blocked</option>
                <option value="OWNER_BOOTSTRAPPED">Owner Bootstrapped</option>
                <option value="STAFF_ACCOUNT_CREATED">Staff Created</option>
                <option value="STAFF_PERMISSIONS_CHANGED">Staff Permissions Changed</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[740px]">
                <thead>
                  <tr className="border-b border-white/10 text-xs font-medium text-white/60 bg-black/50">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Booking / Target</th>
                    <th className="py-2.5 px-4">Reason / Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.audit_id || `${log.timestamp}-${log.action}`}>
                      <td className="py-2.5 px-4 text-white/50 text-[11px] whitespace-nowrap">
                        {(log.timestamp || log.created_at)
                          ? new Date(log.timestamp || log.created_at).toLocaleString('en-IN')
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-[#9EFF00]">{log.action}</td>
                      <td className="py-2.5 px-4">
                        <span className="text-white">{log.actor_name || log.actor_email || 'System'}</span>{' '}
                        <span className="text-[10px] text-white/45">({log.actor_role})</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-white/80">
                        {log.booking_id || log.target_id || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-white/65">
                        {log.reason || JSON.stringify(log.new_value || {})}
                      </td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-white/40">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

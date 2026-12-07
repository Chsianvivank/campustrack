import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Flag,
  PlusCircle,
  Shield,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ClaimRecord, ReportItem, UserProfile } from '../types';

interface AdminPanelProps {
  onRefreshGlobal: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onRefreshGlobal }) => {
  const { user } = useAuth();
  const [tab, setTab] = useState<'reports' | 'claims' | 'users' | 'buildings'>('reports');
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [error, setError] = useState<string | null>(null);

  // New building form
  const [bCode, setBCode] = useState('');
  const [bName, setBName] = useState('');
  const [bType, setBType] = useState('academic');
  const [bDesc, setBDesc] = useState('');
  const [bMsg, setBMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setError(null);
    try {
      const [r, c, u] = await Promise.all([
        apiRequest<ReportItem[]>('/api/admin/reports'),
        apiRequest<ClaimRecord[]>('/api/admin/claims'),
        apiRequest<UserProfile[]>('/api/admin/users'),
      ]);
      setReports(r);
      setClaims(c);
      setUsers(u);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin data.');
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-2">
        <ShieldAlert className="w-9 h-9 text-rose-600 mx-auto" />
        <h2 className="font-display font-bold text-lg text-slate-900">Administrator Access Required</h2>
        <p className="text-xs text-slate-600">
          Administrative actions are enforced by backend role-based authorization.
        </p>
      </div>
    );
  }

  const moderateReport = async (
    rep: ReportItem,
    patch: { status?: ReportItem['status']; moderation_status?: 'approved' | 'pending' | 'rejected'; is_flagged?: boolean }
  ) => {
    await apiRequest(`/api/admin/reports/${rep.report_type}/${rep.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: patch.status || rep.status,
        moderation_status: patch.moderation_status || rep.moderation_status,
        is_flagged: patch.is_flagged !== undefined ? patch.is_flagged : rep.is_flagged,
      }),
    });
    await loadAll();
    onRefreshGlobal();
  };

  const reviewClaim = async (claimId: number, status: ClaimRecord['status']) => {
    await apiRequest(`/api/claims/${claimId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewer_notes: `Reviewed by Admin (${user.full_name})` }),
    });
    await loadAll();
    onRefreshGlobal();
  };

  const toggleUserActive = async (target: UserProfile) => {
    await apiRequest(`/api/admin/users/${target.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !target.is_active }),
    });
    await loadAll();
  };

  const createBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    setBMsg(null);
    try {
      await apiRequest('/api/admin/buildings', {
        method: 'POST',
        body: JSON.stringify({
          code: bCode,
          name: bName,
          building_type: bType,
          description: bDesc,
          pos_x: 0,
          pos_y: 0,
          pos_z: -42,
        }),
      });
      setBCode('');
      setBName('');
      setBDesc('');
      setBMsg('Sample campus building added successfully.');
      onRefreshGlobal();
    } catch (err) {
      setBMsg(err instanceof Error ? err.message : 'Unable to add building.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-900 text-white mb-1.5">
            <Shield className="w-3.5 h-3.5" />
            Admin Control Console
          </span>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            CampusTrack Moderation &amp; Operations
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
          {[
            { id: 'reports' as const, label: `Reports (${reports.length})` },
            { id: 'claims' as const, label: `Claims (${claims.length})` },
            { id: 'users' as const, label: `Users (${users.length})` },
            { id: 'buildings' as const, label: 'Campus Locations' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {error}
        </div>
      )}

      {tab === 'reports' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Item</th>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3">Location</th>
                  <th className="py-2.5 pr-3">Moderation</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={`${rep.report_type}-${rep.id}`}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{rep.item_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {rep.reporter_display}
                        {rep.is_guest_report && !rep.reporter_display.includes('(Guest)') ? ' (Guest)' : ''} · {rep.incident_date}
                      </div>
                    </td>
                    <td className="py-3 pr-3 uppercase font-semibold">{rep.report_type}</td>
                    <td className="py-3 pr-3">{rep.building_name}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          rep.moderation_status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : rep.moderation_status === 'pending'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {rep.moderation_status}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        aria-label="Update report status"
                        value={rep.status}
                        onChange={(e) =>
                          moderateReport(rep, { status: e.target.value as ReportItem['status'] })
                        }
                        className="border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white"
                      >
                        {['Lost', 'Found', 'Potential Match', 'Under Verification', 'Returned', 'Closed'].map(
                          (st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          )
                        )}
                      </select>
                    </td>
                    <td className="py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => moderateReport(rep, { moderation_status: 'approved' })}
                        title="Approve report"
                        className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moderateReport(rep, { moderation_status: 'rejected' })}
                        title="Reject report"
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moderateReport(rep, { is_flagged: !rep.is_flagged })}
                        title="Flag suspicious report"
                        className={`p-1.5 rounded-lg ${
                          rep.is_flagged
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                        }`}
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'claims' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          {claims.length === 0 ? (
            <p className="text-xs text-slate-500">No claims submitted yet.</p>
          ) : (
            claims.map((c) => (
              <div key={c.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900">
                    {c.found_item_name} · <span className="text-indigo-700">{c.status}</span>
                  </div>
                  <div className="text-slate-500">
                    Claimant: {c.claimant_name} ({c.claimant_contact_private})
                  </div>
                </div>
                <p className="text-slate-600">
                  <strong>Marks:</strong> {c.distinctive_marks} · <strong>Hidden:</strong> {c.hidden_details}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['Under review', 'Approved', 'Returned', 'Rejected'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => reviewClaim(c.id, st)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-indigo-600 hover:text-white text-slate-700 transition-colors"
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2.5 pr-3">Name</th>
                <th className="py-2.5 pr-3">Email</th>
                <th className="py-2.5 pr-3">Role</th>
                <th className="py-2.5 pr-3">Score</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.full_name}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{u.email}</td>
                  <td className="py-2.5 pr-3 uppercase font-semibold">{u.role}</td>
                  <td className="py-2.5 pr-3">{u.good_samaritan_score}</td>
                  <td className="py-2.5 pr-3">
                    {u.is_active ? (
                      <span className="text-emerald-700 font-semibold">Active</span>
                    ) : (
                      <span className="text-rose-700 font-semibold">Disabled</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                      >
                        <Users className="w-3.5 h-3.5" />
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'buildings' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm max-w-xl space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <h2 className="font-display font-bold text-base text-slate-900">
              Add Sample Campus Building
            </h2>
          </div>
          <form onSubmit={createBuilding} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={bCode}
                onChange={(e) => setBCode(e.target.value)}
                placeholder="Code (e.g., HOSTEL)"
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <select
                aria-label="Building type"
                value={bType}
                onChange={(e) => setBType(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="academic">Academic</option>
                <option value="library">Library</option>
                <option value="dining">Dining</option>
                <option value="sports">Sports</option>
                <option value="admin">Administration</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder="Building Name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
            <textarea
              rows={2}
              value={bDesc}
              onChange={(e) => setBDesc(e.target.value)}
              placeholder="Description"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
            {bMsg && <p className="text-xs text-indigo-700 font-medium">{bMsg}</p>}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <PlusCircle className="w-4 h-4" />
              Add Campus Location
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

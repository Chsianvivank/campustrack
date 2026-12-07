import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Check,
  CheckCircle2,
  History,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  ClaimRecord,
  LeaderboardEntry,
  NotificationItem,
  ReportItem,
} from '../types';

interface ProfileViewProps {
  onOpenAuth: () => void;
  onRefreshGlobal: () => void;
  onInspectReport: (type: 'lost' | 'found', id: number) => void;
}

interface ContributionEntry {
  id: number;
  action_type: string;
  points: number;
  note: string;
  created_at: string;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  onOpenAuth,
  onRefreshGlobal,
  onInspectReport,
}) => {
  const { user, refreshProfile } = useAuth();
  const [myReports, setMyReports] = useState<ReportItem[]>([]);
  const [myClaims, setMyClaims] = useState<ClaimRecord[]>([]);
  const [claimsToReview, setClaimsToReview] = useState<ClaimRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [contributions, setContributions] = useState<ContributionEntry[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const lb = await apiRequest<LeaderboardEntry[]>('/api/community/leaderboard');
      setLeaderboard(lb);
      if (user) {
        const [reps, claims, review, notifs, contribs] = await Promise.all([
          apiRequest<ReportItem[]>('/api/reports?mine_only=true'),
          apiRequest<ClaimRecord[]>('/api/claims/mine'),
          apiRequest<ClaimRecord[]>('/api/claims/to-review'),
          apiRequest<NotificationItem[]>('/api/community/notifications'),
          apiRequest<ContributionEntry[]>('/api/community/contributions/mine'),
        ]);
        setMyReports(reps);
        setMyClaims(claims);
        setClaimsToReview(review);
        setNotifications(notifs);
        setContributions(contribs);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const markRead = async (id: number) => {
    await apiRequest(`/api/community/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const updateReportStatus = async (rep: ReportItem, status: ReportItem['status']) => {
    await apiRequest(`/api/reports/${rep.report_type}/${rep.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
    await refreshProfile();
    onRefreshGlobal();
  };

  const deleteReport = async (rep: ReportItem) => {
    await apiRequest(`/api/reports/${rep.report_type}/${rep.id}`, { method: 'DELETE' });
    await loadData();
    onRefreshGlobal();
  };

  const handleReviewClaim = async (claimId: number, status: ClaimRecord['status']) => {
    await apiRequest(`/api/claims/${claimId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        reviewer_notes: reviewNotes[claimId] || '',
      }),
    });
    await loadData();
    await refreshProfile();
    onRefreshGlobal();
  };

  const badgeCatalog = [
    { name: 'Community Contributor', min: 15, desc: 'Earned 15+ points helping the campus community' },
    { name: 'Helpful Finder', min: 50, desc: 'Earned 50+ points through verified found items & returns' },
    { name: 'Campus Hero', min: 120, desc: 'Earned 120+ points for outstanding item recovery integrity' },
  ];

  return (
    <div className="space-y-6">
      {!user ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
          <UserIcon className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="font-display font-bold text-xl text-slate-900">
            Guest Mode Active
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Sign in with a student account to view your personal reports, predictive match notifications, ownership claims, and Good Samaritan Score.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            Sign In or Register
          </button>
        </div>
      ) : (
        <>
          {/* Profile + Good Samaritan Score Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 uppercase">
                    {user.role}
                  </span>
                  <h1 className="font-display font-bold text-xl text-slate-900 mt-1.5">
                    {user.full_name}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {user.email}
                    {user.student_id ? ` · ${user.student_id}` : ''}
                    {user.department ? ` · ${user.department}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500 font-medium">Good Samaritan</div>
                  <div className="font-display font-extrabold text-3xl text-emerald-600">
                    {user.good_samaritan_score}
                  </div>
                  <div className="text-[11px] text-slate-400">points</div>
                </div>
              </div>

              {/* Badges */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Achievement Badges
                </h3>
                <div className="space-y-2">
                  {badgeCatalog.map((b) => {
                    const earned =
                      user.badges.includes(b.name) || user.good_samaritan_score >= b.min;
                    return (
                      <div
                        key={b.name}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          earned
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Award
                            className={`w-4 h-4 shrink-0 ${
                              earned ? 'text-emerald-600' : 'text-slate-400'
                            }`}
                          />
                          <div>
                            <div className="font-semibold">{b.name}</div>
                            <div className="text-[11px] opacity-80">{b.desc}</div>
                          </div>
                        </div>
                        <span className="font-semibold text-[11px] shrink-0">
                          {earned ? 'Earned' : `${b.min} pts`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Notifications */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-indigo-600" />
                  Predictive Match &amp; Claim Notifications ({notifications.filter((n) => !n.is_read).length} unread)
                </h2>
              </div>

              {notifications.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                  No notifications yet. You will be alerted in-app when a found item matches your lost report.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        n.is_read
                          ? 'bg-white border-slate-200'
                          : 'bg-indigo-50/70 border-indigo-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                          <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                          >
                            <Check className="w-3 h-3" />
                            Read
                          </button>
                        )}
                      </div>
                      {n.related_found_id && (
                        <button
                          type="button"
                          onClick={() => onInspectReport('found', n.related_found_id!)}
                          className="mt-2 text-[11px] font-semibold text-indigo-700 hover:underline"
                        >
                          View Potential Match &amp; Initiate Claim →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Claims to Review (for Found items reported by user) */}
          {claimsToReview.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Ownership Claims to Review ({claimsToReview.length})
              </h2>
              <div className="space-y-3">
                {claimsToReview.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900">
                          {c.found_item_name}
                        </span>
                        <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-800">
                          {c.status}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Claimant: {c.claimant_name} · Contact: {c.claimant_contact_private}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white p-3 rounded-lg border border-slate-200">
                      <div>
                        <span className="font-semibold text-slate-700">Distinctive Marks: </span>
                        <span className="text-slate-600">{c.distinctive_marks}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700">Hidden Details: </span>
                        <span className="text-slate-600">{c.hidden_details}</span>
                      </div>
                    </div>

                    <p className="text-[11px] text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-lg">
                      {c.ai_similarity_hint}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Reviewer note (optional)"
                        value={reviewNotes[c.id] ?? c.reviewer_notes ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      {(['Under review', 'Approved', 'Returned', 'Rejected'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleReviewClaim(c.id, st)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            st === 'Returned' || st === 'Approved'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : st === 'Rejected'
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* My Reports & My Submitted Claims */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h2 className="font-display font-bold text-base text-slate-900">
                My Submitted Reports ({myReports.length})
              </h2>
              {loading && myReports.length === 0 ? (
                <p className="text-xs text-slate-500">Loading your reports...</p>
              ) : myReports.length === 0 ? (
                <p className="text-xs text-slate-500">You have not submitted any reports yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {myReports.map((rep) => (
                    <div
                      key={`${rep.report_type}-${rep.id}`}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            {rep.report_type}
                          </span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                            {rep.status}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectReport(rep.report_type, rep.id)}
                          className="text-xs font-semibold text-slate-900 hover:text-indigo-600 truncate block mt-1"
                        >
                          {rep.item_name}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {rep.building_name} · {rep.incident_date}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rep.status !== 'Returned' && (
                          <button
                            type="button"
                            onClick={() => updateReportStatus(rep, 'Returned')}
                            title="Mark as Returned"
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteReport(rep)}
                          title="Delete Report"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h2 className="font-display font-bold text-base text-slate-900">
                My Ownership Claims ({myClaims.length})
              </h2>
              {myClaims.length === 0 ? (
                <p className="text-xs text-slate-500">No ownership claims submitted yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {myClaims.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl border border-slate-200 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {c.found_item_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">{c.ai_similarity_hint}</p>
                      {c.reviewer_notes && (
                        <p className="text-[11px] text-slate-500">
                          Reviewer note: {c.reviewer_notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Personal Contribution History */}
          {contributions.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" />
                Personal Good Samaritan History
              </h2>
              <div className="divide-y divide-slate-100">
                {contributions.map((entry) => (
                  <div key={entry.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-700">{entry.note}</span>
                    <span className="font-semibold text-emerald-700">+{entry.points} pts</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Campus Good Samaritan Leaderboard (Visible to all, privacy-preserving) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            Campus Good Samaritan Leaderboard
          </h2>
          <span className="text-[11px] text-slate-500">Privacy-safe public initials</span>
        </div>
        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-500">No community points recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {leaderboard.map((row) => (
              <div
                key={row.rank}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                    #{row.rank}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{row.display_name}</div>
                    <div className="text-[11px] text-slate-500">{row.department || 'Campus Member'}</div>
                    {row.badges.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {row.badges.map((b) => (
                          <span
                            key={b}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-medium"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            {b}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display font-bold text-base text-emerald-700">{row.score}</div>
                  <div className="text-[10px] text-slate-400">pts</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, CheckCircle2, ShieldAlert } from 'lucide-react';
import {
  confirmRecovery,
  fetchUserDashboard,
  markAllNotificationsRead,
  markNotificationRead,
  requestMatchVerification,
  updateProfile,
  type UserDashboardData,
} from '../lib/api';
import { ItemThumbnail } from './ItemThumbnail';
import { VerificationModal } from './VerificationModal';
import type { AppRoute } from './Navbar';
import type { UserProfile } from '../types/domain';

interface UserDashboardProps {
  user: UserProfile | null;
  onOpenAuth: () => void;
  onNavigate: (route: AppRoute) => void;
  onUserUpdated: (user: UserProfile) => void;
  onUnreadCountChange: (count: number) => void;
}

type DashTab =
  | 'overview'
  | 'lost'
  | 'found'
  | 'matches'
  | 'claims'
  | 'notifications'
  | 'profile';

export function UserDashboard({
  user,
  onOpenAuth,
  onNavigate,
  onUserUpdated,
  onUnreadCountChange,
}: UserDashboardProps) {
  const [tab, setTab] = useState<DashTab>('overview');
  const [data, setData] = useState<UserDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);

  // Profile form state
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [campusUnit, setCampusUnit] = useState(user?.campusUnit ?? '');
  const [phoneMasked, setPhoneMasked] = useState(user?.phoneMasked ?? '');
  const [profileSaved, setProfileSaved] = useState(false);

  const loadDashboard = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUserDashboard();
      setData(res);
      onUnreadCountChange(res.summary.unreadNotifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setCampusUnit(user.campusUnit);
      setPhoneMasked(user.phoneMasked ?? '');
      loadDashboard();
    } else {
      setData(null);
      setLoading(false);
    }
  }, [user?.id]);

  if (!user) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Sign in to access your Dashboard
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Track your lost and found reports, inspect AI match confidence scores, answer private verification questions, and confirm safe recoveries.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Sign In / Enter Demo Mode
          </button>
        </div>
      </main>
    );
  }

  const handleRequestVerification = async (matchId: string) => {
    setBusyMatchId(matchId);
    setError(null);
    try {
      const res = await requestMatchVerification(matchId);
      await loadDashboard();
      setActiveClaimId(res.claimId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate verification.');
    } finally {
      setBusyMatchId(null);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileSaved(false);
    setError(null);
    try {
      const res = await updateProfile({
        fullName,
        campusUnit,
        phoneMasked: phoneMasked || null,
      });
      onUserUpdated(res.user);
      setProfileSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  };

  const tabs: Array<{ id: DashTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'matches', label: `Potential Matches (${data?.potentialMatches.length ?? 0})` },
    { id: 'claims', label: `Verifications (${data?.claims.length ?? 0})` },
    { id: 'lost', label: `My Lost (${data?.myLostItems.length ?? 0})` },
    { id: 'found', label: `My Found (${data?.myFoundItems.length ?? 0})` },
    { id: 'notifications', label: `Notifications (${data?.summary.unreadNotifications ?? 0})` },
    { id: 'profile', label: 'Profile Settings' },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-blue-700 mb-1">Personal Workspace</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {user.fullName}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {user.campusUnit} · {user.email} · Role: <span className="capitalize">{user.role}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            Report Lost Item
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            Report Found Item
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="mt-6 flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-5 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-24 bg-white rounded-xl border border-slate-200" />
          ))}
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {/* KPI Summary Row */}
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Lost Reports</p>
                  <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                    {data.summary.totalLost}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Found Reports</p>
                  <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                    {data.summary.totalFound}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Potential Matches</p>
                  <p className="mt-1 font-display text-2xl font-bold text-blue-700 tabular-nums">
                    {data.summary.potentialMatches}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Pending Verifications</p>
                  <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
                    {data.summary.pendingVerifications}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Recovered Items</p>
                  <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                    {data.summary.recoveredItems}
                  </p>
                </div>
              </div>

              {/* Recent Matches + Recent Activity Split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Top Potential Matches
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('matches')}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800"
                    >
                      View all
                    </button>
                  </div>

                  {data.potentialMatches.length === 0 ? (
                    <p className="py-8 text-sm text-slate-500 text-center">
                      No AI matches found yet. As new reports arrive, Agent 2 scans automatically.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.potentialMatches.slice(0, 3).map((m) => (
                        <div key={m.id} className="py-4 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {m.foundItem?.title ?? m.lostItem?.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              AI Ranking Score: <strong className="text-blue-700">{m.overallScore}%</strong> ·{' '}
                              {m.foundItem?.foundLocation} · Status: {m.status.replace('_', ' ')}
                            </p>
                          </div>
                          {m.claimId ? (
                            <button
                              type="button"
                              onClick={() => setActiveClaimId(m.claimId!)}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
                            >
                              Open Verification
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyMatchId === m.id}
                              onClick={() => handleRequestVerification(m.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
                            >
                              {busyMatchId === m.id ? 'Starting...' : 'Request Verification'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6">
                  <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      Recent Activity &amp; Alerts
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('notifications')}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800"
                    >
                      All alerts
                    </button>
                  </div>
                  {data.notifications.length === 0 ? (
                    <p className="py-8 text-sm text-slate-500 text-center">No recent notifications.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {data.notifications.slice(0, 4).map((n) => (
                        <div key={n.id} className="py-3.5">
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Potential Matches Tab */}
          {tab === 'matches' && (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-blue-900">
                Confidence percentages represent weighted AI similarity ranking only—never automatic proof of ownership. Complete private verification questions to prove ownership.
              </div>

              {data.potentialMatches.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-600">
                  No candidate matches available yet.
                </div>
              ) : (
                data.potentialMatches.map((m) => (
                  <article
                    key={m.id}
                    className="bg-white rounded-xl border border-slate-200 p-6 space-y-5"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                      <div>
                        <p className="text-xs text-slate-500 tabular-nums">
                          Match ID: {m.id} · Category: {m.foundItem?.category} · Found{' '}
                          {m.foundItem ? new Date(m.foundItem.foundAt).toLocaleDateString() : ''}
                        </p>
                        <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
                          {m.foundItem?.title}
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Approximate Found Location: {m.foundItem?.foundLocation}
                        </p>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">AI Ranking Score</p>
                          <p className="font-display text-2xl font-bold text-blue-700 tabular-nums">
                            {m.overallScore}%
                          </p>
                        </div>
                        {m.claimId ? (
                          <button
                            type="button"
                            onClick={() => setActiveClaimId(m.claimId!)}
                            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                          >
                            View Verification ({m.claimStatus?.replace(/_/g, ' ')})
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyMatchId === m.id}
                            onClick={() => handleRequestVerification(m.id)}
                            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                          >
                            {busyMatchId === m.id ? 'Generating Questions...' : 'Request Ownership Verification'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Signal Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                      {[
                        { label: 'Image', val: m.imageScore },
                        { label: 'Semantics', val: m.descriptionScore },
                        { label: 'Category', val: m.categoryScore },
                        { label: 'Location', val: m.locationScore },
                        { label: 'Date/Time', val: m.datetimeScore },
                        { label: 'Brand/Color', val: m.brandColorScore },
                      ].map((s) => (
                        <div key={s.label} className="bg-slate-50 rounded-lg border border-slate-200 p-2.5">
                          <p className="text-slate-500">{s.label}</p>
                          <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                            {s.val}%
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800 mb-1.5">Matching Characteristics</p>
                        <ul className="space-y-1 text-slate-600 list-disc pl-4">
                          {m.matchingCharacteristics.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800 mb-1.5">
                          Differences &amp; Agent Notes
                        </p>
                        {m.differences.length === 0 && m.agentFlags.length === 0 ? (
                          <p className="text-slate-500">No conflicting attributes detected.</p>
                        ) : (
                          <ul className="space-y-1 text-slate-600 list-disc pl-4">
                            {m.differences.map((d) => (
                              <li key={d}>{d}</li>
                            ))}
                            {m.agentFlags.map((f) => (
                              <li key={f} className="text-amber-700 font-medium">
                                {f}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {/* Claims & Verifications Tab */}
          {tab === 'claims' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {data.claims.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-600">
                  No ownership verification claims yet. Select a potential match to begin verification.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Item</th>
                        <th className="py-3 px-4 font-semibold">Category</th>
                        <th className="py-3 px-4 font-semibold text-right">Verification Score</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold">Handover</th>
                        <th className="py-3 px-4 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.claims.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-medium text-slate-900">{c.foundItemTitle}</td>
                          <td className="py-3 px-4 text-xs text-slate-600">{c.category}</td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {c.verificationScore}%
                          </td>
                          <td className="py-3 px-4 text-xs capitalize text-slate-700">
                            {c.status.replace(/_/g, ' ')}
                            {c.isHighValue && (
                              <span className="ml-1.5 text-amber-700 inline-flex items-center gap-0.5">
                                <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                                High-value
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {c.recovery
                              ? `${c.recovery.handoverLocation} (${c.recovery.status.replace('_', ' ')})`
                              : 'Pending approval'}
                          </td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setActiveClaimId(c.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800"
                            >
                              {c.status === 'questions_pending' ? 'Answer Questions' : 'Inspect'}
                            </button>
                            {c.recovery && c.recovery.status !== 'completed' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await confirmRecovery(c.recovery!.id);
                                  loadDashboard();
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                              >
                                Confirm Handover
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* My Lost Items Tab */}
          {tab === 'lost' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.myLostItems.length === 0 ? (
                <div className="col-span-full bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-600">
                  You have not reported any lost items.
                </div>
              ) : (
                data.myLostItems.map((item) => (
                  <article key={item.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <ItemThumbnail src={item.imageUrl} alt={item.title} category={item.category} />
                    <div className="p-5 space-y-2">
                      <p className="text-xs text-slate-500">
                        {item.category} · <span className="capitalize font-medium">{item.status.replace('_', ' ')}</span>
                      </p>
                      <h3 className="font-display font-semibold text-slate-900">{item.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.lastSeenLocation} · {new Date(item.lastSeenAt).toLocaleDateString()}
                      </p>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {/* My Found Items Tab */}
          {tab === 'found' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.myFoundItems.length === 0 ? (
                <div className="col-span-full bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-600">
                  You have not submitted any found item reports.
                </div>
              ) : (
                data.myFoundItems.map((item) => (
                  <article key={item.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <ItemThumbnail
                      src={item.imageUrls[0] ?? null}
                      alt={item.title}
                      category={item.category}
                    />
                    <div className="p-5 space-y-2">
                      <p className="text-xs text-slate-500">
                        {item.category} · <span className="capitalize font-medium">{item.status.replace('_', ' ')}</span>
                      </p>
                      <h3 className="font-display font-semibold text-slate-900">{item.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.foundLocation} · {new Date(item.foundAt).toLocaleDateString()}
                      </p>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {/* Notifications Tab */}
          {tab === 'notifications' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Notification Center
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await markAllNotificationsRead();
                    loadDashboard();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark all as read
                </button>
              </div>
              {data.notifications.length === 0 ? (
                <p className="p-10 text-center text-sm text-slate-500">No notifications yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-6 py-4 flex items-start justify-between gap-4 ${
                        n.isRead ? 'bg-white' : 'bg-blue-50/40'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {n.title}
                          {!n.isRead && (
                            <span className="ml-2 text-[11px] font-medium text-blue-700">Unread</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                        <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                          {new Date(n.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={async () => {
                            await markNotificationRead(n.id);
                            loadDashboard();
                          }}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Profile Settings Tab */}
          {tab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="max-w-xl bg-white rounded-xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Account &amp; Profile Settings
              </h2>
              {profileSaved && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Profile updated.
                </div>
              )}
              <div>
                <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="prof-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                  Department / Community
                </label>
                <input
                  id="prof-unit"
                  type="text"
                  required
                  value={campusUnit}
                  onChange={(e) => setCampusUnit(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Coordinator Contact Hint (Optional, Never Public)
                </label>
                <input
                  id="prof-phone"
                  type="text"
                  value={phoneMasked}
                  onChange={(e) => setPhoneMasked(e.target.value)}
                  placeholder="e.g. ***-***-4821"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Save Changes
              </button>
            </form>
          )}
        </div>
      )}

      <VerificationModal
        claimId={activeClaimId}
        onClose={() => setActiveClaimId(null)}
        onUpdated={loadDashboard}
      />
    </main>
  );
}

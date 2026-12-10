import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, Sliders, XCircle } from 'lucide-react';
import {
  confirmRecovery,
  decideAdminClaim,
  fetchAdminOverview,
  updateAdminItemStatus,
  updateAdminMatchingWeights,
  updateAdminUserRole,
  type AdminOverviewData,
} from '../lib/api';
import type { MatchingWeights, UserProfile } from '../types/domain';

interface AdminDashboardProps {
  user: UserProfile | null;
  onWeightsUpdated: (weights: MatchingWeights) => void;
}

type AdminTab = 'claims' | 'items' | 'weights' | 'users' | 'audit' | 'agents';

export function AdminDashboard({ user, onWeightsUpdated }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('claims');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Claim Review State
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [handoverLocation, setHandoverLocation] = useState(
    'Campus Safety & Recovery Desk — Student Union Room 104',
  );
  const [weightsDraft, setWeightsDraft] = useState<MatchingWeights | null>(null);

  const loadAdmin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
      setWeightsDraft(res.weights);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAdmin();
    } else {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  if (!user || user.role !== 'admin') {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold text-slate-900">
            Administrator Access Required
          </h1>
          <p className="text-sm text-slate-600">
            Role-based access control is enforced on the backend. Sign in with an administrator account (or select Demo Admin in Sign In) to access this console.
          </p>
        </div>
      </main>
    );
  }

  const selectedClaim = data?.claims.find((c) => c.id === selectedClaimId) ?? null;

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!selectedClaim) return;
    setError(null);
    setStatusMessage(null);
    try {
      await decideAdminClaim(selectedClaim.id, {
        decision,
        adminNotes:
          adminNotes.trim() ||
          (decision === 'approve'
            ? 'Ownership verified against confidential finder records.'
            : 'Claim declined due to insufficient verification details.'),
        handoverLocation,
      });
      setSelectedClaimId(null);
      setAdminNotes('');
      setStatusMessage(
        decision === 'approve'
          ? 'Claim approved and safe handover scheduled.'
          : 'Claim declined and items returned to open pool.',
      );
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
    }
  };

  const handleSaveWeights = async (e: FormEvent) => {
    e.preventDefault();
    if (!weightsDraft) return;
    setError(null);
    setStatusMessage(null);
    try {
      const res = await updateAdminMatchingWeights(weightsDraft);
      setWeightsDraft(res.weights);
      onWeightsUpdated(res.weights);
      setStatusMessage('Matching weights normalized to 100%, saved, and pending matches recalculated.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save weights.');
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'claims', label: `Claims & Disputes (${data?.claims.length ?? 0})` },
    { id: 'items', label: 'Reported Items' },
    { id: 'weights', label: 'Matching Weights' },
    { id: 'users', label: `Users (${data?.users.length ?? 0})` },
    { id: 'audit', label: 'Audit Logs' },
    { id: 'agents', label: 'Agent Workflow Trace' },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700 mb-1">Coordinator Governance</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Admin Operations Console
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review flagged high-value claims, coordinate safe handovers, tune matching weights, and inspect audit logs.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500">Signed in as {user.email}</span>
      </div>

      {statusMessage && (
        <div className="mt-6 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          {statusMessage}
        </div>
      )}

      {error && (
        <div className="mt-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white rounded-xl border border-slate-200" />
          ))}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            {[
              { label: 'Users', value: data.kpis.totalUsers },
              { label: 'Lost Reports', value: data.kpis.totalLostReports },
              { label: 'Found Reports', value: data.kpis.totalFoundReports },
              { label: 'Recoveries', value: data.kpis.successfulRecoveries },
              { label: 'Pending Claims', value: data.kpis.pendingClaims },
              { label: 'Flagged Items', value: data.kpis.flaggedSubmissions },
              { label: 'AI Matches', value: data.kpis.totalMatches },
            ].map((k) => (
              <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-[11px] text-slate-500">{k.label}</p>
                <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          {/* Admin Sub-nav */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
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

          {/* Claims & Disputes */}
          {tab === 'claims' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Verification Claims Queue
                  </h2>
                </div>
                {data.claims.length === 0 ? (
                  <p className="p-8 text-sm text-slate-500 text-center">No claims submitted yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.claims.map((c) => (
                      <div
                        key={c.id}
                        className={`p-4 flex items-center justify-between gap-4 ${
                          selectedClaimId === c.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {c.foundItemTitle}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            Claimant: {c.claimantName} · Score: <strong>{c.verificationScore}%</strong> ·{' '}
                            <span className="capitalize">{c.status.replace(/_/g, ' ')}</span>
                            {c.isHighValue ? ' · High-Value' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {c.recovery && c.recovery.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await confirmRecovery(c.recovery!.id);
                                setStatusMessage('Physical handover completed and recorded.');
                                loadAdmin();
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                            >
                              Complete Handover
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClaimId(c.id);
                              setAdminNotes(c.adminNotes ?? '');
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                          >
                            Review
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6">
                {!selectedClaim ? (
                  <div className="py-12 text-center text-sm text-slate-500">
                    Select a claim from the queue to inspect private finder ground truth alongside claimant answers.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {selectedClaim.foundItemTitle}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Claim {selectedClaim.id} · AI Verification Score: {selectedClaim.verificationScore}%
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                      <p className="font-semibold text-slate-800">Confidential Finder Ground Truth</p>
                      <p className="mt-1 text-slate-700">
                        {selectedClaim.privateGroundTruth || 'No confidential notes provided.'}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-800">Claimant Q&amp;A</p>
                      {selectedClaim.answers.length === 0 ? (
                        <p className="text-xs text-slate-500">Awaiting claimant answer submission.</p>
                      ) : (
                        selectedClaim.answers.map((a) => (
                          <div key={a.id} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                            <p className="font-medium text-slate-900">{a.questionText}</p>
                            <p className="text-slate-700">Answer: {a.answerText}</p>
                            <p className="text-slate-500 tabular-nums">
                              AI Match: {a.aiSimilarityScore}% · {a.aiEvaluationNotes}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    {['submitted', 'ai_passed', 'flagged_for_admin'].includes(selectedClaim.status) && (
                      <div className="pt-3 border-t border-slate-200 space-y-3">
                        <div>
                          <label htmlFor="admin-handover-loc" className="block text-xs font-medium text-slate-700 mb-1">
                            Safe Collection Location
                          </label>
                          <input
                            id="admin-handover-loc"
                            type="text"
                            value={handoverLocation}
                            onChange={(e) => setHandoverLocation(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                        <div>
                          <label htmlFor="admin-notes" className="block text-xs font-medium text-slate-700 mb-1">
                            Administrator Decision Notes
                          </label>
                          <textarea
                            id="admin-notes"
                            rows={2}
                            value={adminNotes}
                            onChange={(e) => setAdminNotes(e.target.value)}
                            placeholder="Document verification reasoning..."
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecision('approve')}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Approve &amp; Schedule
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision('reject')}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Reject Claim
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Reported Items Management */}
          {tab === 'items' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Type</th>
                      <th className="py-3 px-4 font-semibold">Item Name</th>
                      <th className="py-3 px-4 font-semibold">Category</th>
                      <th className="py-3 px-4 font-semibold">Location</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Update Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.lostItems.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 px-4 font-semibold text-amber-700">Lost</td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{i.title}</td>
                        <td className="py-2.5 px-4 text-slate-600">{i.category}</td>
                        <td className="py-2.5 px-4 text-slate-600">{i.lastSeenLocation}</td>
                        <td className="py-2.5 px-4 capitalize text-slate-700">{i.status.replace('_', ' ')}</td>
                        <td className="py-2.5 px-4 text-right">
                          <select
                            aria-label={`Change status for ${i.title}`}
                            value={i.status}
                            onChange={async (e) => {
                              await updateAdminItemStatus('lost', i.id, e.target.value);
                              loadAdmin();
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="open">Open</option>
                            <option value="matched">Matched</option>
                            <option value="in_verification">In Verification</option>
                            <option value="recovered">Recovered</option>
                            <option value="archived">Archived</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                    {data.foundItems.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5 px-4 font-semibold text-blue-700">Found</td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{i.title}</td>
                        <td className="py-2.5 px-4 text-slate-600">{i.category}</td>
                        <td className="py-2.5 px-4 text-slate-600">{i.foundLocation}</td>
                        <td className="py-2.5 px-4 capitalize text-slate-700">{i.status.replace('_', ' ')}</td>
                        <td className="py-2.5 px-4 text-right">
                          <select
                            aria-label={`Change status for ${i.title}`}
                            value={i.status}
                            onChange={async (e) => {
                              await updateAdminItemStatus('found', i.id, e.target.value);
                              loadAdmin();
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="open">Open</option>
                            <option value="matched">Matched</option>
                            <option value="in_verification">In Verification</option>
                            <option value="recovered">Recovered</option>
                            <option value="archived">Archived</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Configurable Matching Weights */}
          {tab === 'weights' && weightsDraft && (
            <form
              onSubmit={handleSaveWeights}
              className="max-w-2xl bg-white rounded-xl border border-slate-200 p-6 space-y-5"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Configure Weighted Matching Algorithm
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                Adjust relative importance across the 6 matching signals. Values automatically normalize to 100% upon saving and recalculate open matches.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    ['imageWeight', 'Image Similarity (%)'],
                    ['descriptionWeight', 'Description Semantics (%)'],
                    ['categoryWeight', 'Category Alignment (%)'],
                    ['locationWeight', 'Location Proximity (%)'],
                    ['datetimeWeight', 'Date & Time Proximity (%)'],
                    ['brandColorWeight', 'Brand & Color Match (%)'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label htmlFor={`w-${key}`} className="block text-xs font-medium text-slate-700 mb-1">
                      {label}
                    </label>
                    <input
                      id={`w-${key}`}
                      type="number"
                      min={0}
                      max={100}
                      value={weightsDraft[key]}
                      onChange={(e) =>
                        setWeightsDraft((prev) =>
                          prev ? { ...prev, [key]: Number(e.target.value) } : prev,
                        )
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Save &amp; Recalculate Pending Matches
              </button>
            </form>
          )}

          {/* Users & Roles */}
          {tab === 'users' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Name</th>
                      <th className="py-3 px-4 font-semibold">Email</th>
                      <th className="py-3 px-4 font-semibold">Unit</th>
                      <th className="py-3 px-4 font-semibold">Role</th>
                      <th className="py-3 px-4 font-semibold text-right">Permissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{u.fullName}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-600">{u.email}</td>
                        <td className="py-2.5 px-4 text-slate-600">{u.campusUnit}</td>
                        <td className="py-2.5 px-4 capitalize font-medium">{u.role}</td>
                        <td className="py-2.5 px-4 text-right">
                          <select
                            aria-label={`Change role for ${u.fullName}`}
                            value={u.role}
                            disabled={u.id === user.id}
                            onChange={async (e) => {
                              await updateAdminUserRole(u.id, e.target.value as 'user' | 'admin');
                              loadAdmin();
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white disabled:opacity-50"
                          >
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Audit Logs */}
          {tab === 'audit' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Timestamp</th>
                      <th className="py-3 px-4 font-semibold">Actor</th>
                      <th className="py-3 px-4 font-semibold">Action</th>
                      <th className="py-3 px-4 font-semibold">Target</th>
                      <th className="py-3 px-4 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {log.actorId} ({log.actorRole})
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600">
                          {log.targetType}:{log.targetId}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-500 max-w-xs truncate">
                          {JSON.stringify(log.details)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6-Agent Workflow Trace */}
          {tab === 'agents' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  6-Agent Deterministic Execution Log
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.agentRuns.map((run) => (
                  <div key={run.id} className="px-5 py-3.5 flex items-start justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        Agent {run.step} — {run.agentName}{' '}
                        <span className="font-normal text-slate-500">
                          ({run.triggerType} · {run.targetId})
                        </span>
                      </p>
                      <p className="text-slate-600 mt-0.5">{run.summary}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono uppercase text-[11px] font-semibold ${
                          run.status === 'flagged'
                            ? 'text-amber-700'
                            : run.status === 'error'
                              ? 'text-red-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {run.status}
                      </span>
                      <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {new Date(run.timestamp).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

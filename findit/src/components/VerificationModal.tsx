import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, LockKeyhole, ShieldAlert, X } from 'lucide-react';
import {
  confirmRecovery,
  fetchClaimDetails,
  submitVerificationAnswers,
} from '../lib/api';
import type {
  ClaimRecord,
  RecoveryRecord,
  VerificationAnswer,
  VerificationQuestion,
} from '../types/domain';

interface VerificationModalProps {
  claimId: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function VerificationModal({ claimId, onClose, onUpdated }: VerificationModalProps) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claim, setClaim] = useState<ClaimRecord | null>(null);
  const [questions, setQuestions] = useState<VerificationQuestion[]>([]);
  const [answers, setAnswers] = useState<VerificationAnswer[]>([]);
  const [recovery, setRecovery] = useState<RecoveryRecord | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [routingMessage, setRoutingMessage] = useState<string | null>(null);

  const load = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchClaimDetails(id);
      setClaim(data.claim);
      setQuestions(data.questions);
      setAnswers(data.answers);
      setRecovery(data.recovery);
      const initial: Record<string, string> = {};
      for (const q of data.questions) {
        initial[q.id] = '';
      }
      setDrafts(initial);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification session.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (claimId) {
      setRoutingMessage(null);
      load(claimId);
    }
  }, [claimId]);

  if (!claimId) return null;

  const handleSubmitAnswers = async (e: FormEvent) => {
    e.preventDefault();
    if (!claim) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = questions.map((q) => ({
        questionId: q.id,
        answerText: drafts[q.id] ?? '',
      }));
      const res = await submitVerificationAnswers(claim.id, payload);
      setRoutingMessage(res.routingReason);
      await load(claim.id);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit answers.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmHandover = async () => {
    if (!recovery) return;
    setSubmitting(true);
    setError(null);
    try {
      await confirmRecovery(recovery.id);
      await load(claimId);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm handover.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verification-modal-title"
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="verification-modal-title" className="font-display text-base font-bold text-slate-900">
              AI Ownership Verification
            </h2>
            {claim && (
              <p className="text-xs text-slate-500 mt-0.5">
                {claim.foundItemTitle} · Status:{' '}
                <span className="font-medium capitalize">{claim.status.replace(/_/g, ' ')}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close verification dialog"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700" role="alert">
              {error}
            </div>
          )}

          {routingMessage && (
            <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              {routingMessage}
            </div>
          )}

          {loading || !claim ? (
            <div className="space-y-3 animate-pulse py-4">
              <div className="h-4 bg-slate-200 rounded w-1/2" />
              <div className="h-20 bg-slate-100 rounded" />
              <div className="h-20 bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex items-start gap-3">
                <LockKeyhole className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-slate-600 leading-relaxed">
                  Questions are generated dynamically from undisclosed finder details. Expected answers are never sent to claimants, and high-value categories require human coordinator approval.
                </p>
              </div>

              {claim.status === 'questions_pending' ? (
                <form onSubmit={handleSubmitAnswers} className="space-y-4">
                  {questions.map((q, idx) => (
                    <div key={q.id}>
                      <label
                        htmlFor={`vq-${q.id}`}
                        className="block text-sm font-medium text-slate-900 mb-1.5"
                      >
                        {idx + 1}. {q.questionText}
                      </label>
                      <textarea
                        id={`vq-${q.id}`}
                        rows={2}
                        required
                        value={drafts[q.id] ?? ''}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Enter specific private details..."
                        className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ))}
                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
                    >
                      {submitting ? 'Evaluating Answers...' : 'Submit Verification Answers'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200 bg-white">
                    <div>
                      <p className="text-xs text-slate-500">AI Verification Confidence</p>
                      <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                        {claim.verificationScore}%
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-slate-900 capitalize">
                        {claim.status.replace(/_/g, ' ')}
                      </p>
                      {claim.isHighValue && (
                        <p className="text-[11px] text-amber-700 mt-0.5 flex items-center justify-end gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                          High-value review policy
                        </p>
                      )}
                    </div>
                  </div>

                  {answers.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold text-slate-700">Submitted Responses</h3>
                      {questions.map((q, idx) => {
                        const ans = answers.find((a) => a.questionId === q.id);
                        return (
                          <div key={q.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
                            <p className="font-medium text-slate-900">
                              {idx + 1}. {q.questionText}
                            </p>
                            <p className="text-slate-700">Your answer: {ans?.answerText ?? '—'}</p>
                            {ans && (
                              <p className="text-slate-500 tabular-nums">
                                Alignment: {ans.aiSimilarityScore}% · {ans.aiEvaluationNotes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {claim.adminNotes && (
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                      <p className="font-semibold text-slate-900">Coordinator Review Notes</p>
                      <p className="mt-1 text-slate-700">{claim.adminNotes}</p>
                    </div>
                  )}

                  {recovery && (
                    <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-semibold text-blue-900">
                            Safe Collection Coordination
                          </p>
                          <p className="text-sm font-medium text-slate-900 mt-0.5">
                            {recovery.handoverLocation}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                            Scheduled: {new Date(recovery.scheduledTime).toLocaleString()}
                          </p>
                        </div>
                        {recovery.status === 'completed' && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            Recovered
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-700 flex flex-wrap gap-4">
                        <span>Claimant: {recovery.claimantConfirmed ? 'Confirmed' : 'Pending'}</span>
                        <span>Finder/Desk: {recovery.finderConfirmed ? 'Confirmed' : 'Pending'}</span>
                        <span>Admin: {recovery.adminConfirmed ? 'Authorized' : 'Pending'}</span>
                      </div>

                      {recovery.status !== 'completed' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleConfirmHandover}
                          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                        >
                          {submitting ? 'Confirming...' : 'Confirm Physical Handover'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

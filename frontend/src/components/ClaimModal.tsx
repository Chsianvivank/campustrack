import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ClaimRecord, ReportItem } from '../types';

interface ClaimModalProps {
  report: ReportItem | null;
  onClose: () => void;
  onClaimSubmitted?: (claim: ClaimRecord) => void;
}

export const ClaimModal: React.FC<ClaimModalProps> = ({ report, onClose, onClaimSubmitted }) => {
  const { user } = useAuth();
  const [claimantName, setClaimantName] = useState(user?.full_name || '');
  const [contactPrivate, setContactPrivate] = useState(user?.email || '');
  const [distinctiveMarks, setDistinctiveMarks] = useState('');
  const [hiddenDetails, setHiddenDetails] = useState('');
  const [purchaseDetails, setPurchaseDetails] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');

  const [challengeA] = useState(() => Math.floor(Math.random() * 5) + 3);
  const [challengeB] = useState(() => Math.floor(Math.random() * 5) + 1);
  const [humanAnswer, setHumanAnswer] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedClaim, setSubmittedClaim] = useState<ClaimRecord | null>(null);

  if (!report) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user && Number(humanAnswer) !== challengeA + challengeB) {
      setError('Please answer the verification math challenge.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<ClaimRecord>('/api/claims', {
        method: 'POST',
        body: JSON.stringify({
          found_report_id: report.id,
          claimant_name: user ? user.full_name : claimantName.trim(),
          claimant_contact_private: contactPrivate.trim(),
          distinctive_marks: distinctiveMarks.trim(),
          hidden_details: hiddenDetails.trim(),
          purchase_details: purchaseDetails.trim(),
          evidence_note: evidenceNote.trim(),
          human_check_answer: user ? undefined : Number(humanAnswer),
          human_check_expected: user ? undefined : challengeA + challengeB,
        }),
      });
      setSubmittedClaim(res);
      onClaimSubmitted?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit claim.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Submit Ownership Claim"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="font-display font-bold text-slate-900 text-base">
              Smart Claim Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close claim modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {submittedClaim ? (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
              <h3 className="font-display font-bold text-slate-900">
                Claim Submitted ({submittedClaim.status})
              </h3>
              <p className="text-xs text-slate-700">
                Your private ownership proof is visible only to the original finder and campus administrators.
                Final approval requires human verification.
              </p>
              <div className="p-3 rounded-xl bg-white border border-emerald-100 text-left text-xs text-slate-600">
                {submittedClaim.ai_similarity_hint}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Claiming Found Item</div>
                <div className="font-semibold text-sm text-slate-900">{report.item_name}</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Reported at {report.building_name} ({report.incident_date})
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900 flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
                <span>
                  Provide private details not shown on the public listing. AI generates a non-binding similarity hint, and a human reviewer must verify ownership.
                </span>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!user && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Your Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={claimantName}
                    onChange={(e) => setClaimantName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Private Contact (Email or Phone) *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={contactPrivate}
                  onChange={(e) => setContactPrivate(e.target.value)}
                  placeholder="Only visible to finder/admin"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Distinctive Marks / Scratches / Stickers *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={distinctiveMarks}
                  onChange={(e) => setDistinctiveMarks(e.target.value)}
                  placeholder="Describe unique marks or wear not visible publicly"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hidden Contents / Lockscreen / Serial Hint *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={hiddenDetails}
                  onChange={(e) => setHiddenDetails(e.target.value)}
                  placeholder="What is inside the wallet/bag, wallpaper, or engraving?"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Approx. Purchase Details
                  </label>
                  <input
                    type="text"
                    value={purchaseDetails}
                    onChange={(e) => setPurchaseDetails(e.target.value)}
                    placeholder="Store or month/year"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Additional Proof Note
                  </label>
                  <input
                    type="text"
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    placeholder="Receipt / box available"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {!user && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Guest Check: What is {challengeA} + {challengeB}? *
                  </label>
                  <input
                    type="number"
                    required
                    value={humanAnswer}
                    onChange={(e) => setHumanAnswer(e.target.value)}
                    className="w-36 px-3 py-1.5 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
                >
                  {submitting ? 'Submitting Claim...' : 'Submit Private Claim'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  ImagePlus,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, resolveMediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { CampusBuilding, Category, DuplicateCandidate, ReportItem } from '../types';

interface ReportFormModalProps {
  isOpen: boolean;
  reportType: 'lost' | 'found';
  buildings: CampusBuilding[];
  categories: Category[];
  initialBuildingId?: number | null;
  onClose: () => void;
  onSubmitted: (report: ReportItem) => void;
  onInspectExisting?: (type: 'lost' | 'found', id: number) => void;
}

export const ReportFormModal: React.FC<ReportFormModalProps> = ({
  isOpen,
  reportType,
  buildings,
  categories,
  initialBuildingId,
  onClose,
  onSubmitted,
  onInspectExisting,
}) => {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [itemName, setItemName] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [identifyingMarks, setIdentifyingMarks] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [buildingId, setBuildingId] = useState<string>('');
  const [locationId, setLocationId] = useState<string>('');
  const [locationNote, setLocationNote] = useState('');
  const [incidentDate, setIncidentDate] = useState(today);
  const [incidentTime, setIncidentTime] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // Guest anti-spam & private contact fields
  const [reporterName, setReporterName] = useState('');
  const [reporterContactPrivate, setReporterContactPrivate] = useState('');
  const [challengeA] = useState(() => Math.floor(Math.random() * 6) + 2);
  const [challengeB] = useState(() => Math.floor(Math.random() * 5) + 1);
  const [humanCheckAnswer, setHumanCheckAnswer] = useState('');
  const [honeypot, setHoneypot] = useState('');

  // Duplicate & Quality state
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[] | null>(null);
  const [qualityResult, setQualityResult] = useState<{
    quality_score: number;
    status: string;
    suggestions: string[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (categories.length > 0 && !categoryId) {
      setCategoryId(String(categories[0].id));
    }
    if (initialBuildingId) {
      setBuildingId(String(initialBuildingId));
    } else if (buildings.length > 0 && !buildingId) {
      setBuildingId(String(buildings[0].id));
    }
  }, [isOpen, categories, buildings, initialBuildingId, categoryId, buildingId]);

  useEffect(() => {
    if (initialBuildingId) {
      setBuildingId(String(initialBuildingId));
      setLocationId('');
    }
  }, [initialBuildingId]);

  const selectedBuilding = useMemo(
    () => buildings.find((b) => b.id === Number(buildingId)) || null,
    [buildings, buildingId]
  );

  if (!isOpen) return null;

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    setError(null);
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  const runQualityCheck = async () => {
    try {
      const res = await apiRequest<{
        quality_score: number;
        status: string;
        suggestions: string[];
      }>('/api/ai/quality-check', {
        method: 'POST',
        body: JSON.stringify({
          item_name: itemName,
          description,
          color,
          location_note: locationNote,
          has_image: Boolean(imageFile),
        }),
      });
      setQualityResult(res);
    } catch {
      // Non-blocking
    }
  };

  const performActualSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('item_name', itemName.trim());
      fd.append('category_id', categoryId);
      fd.append('description', description.trim());
      if (reportType === 'lost') {
        fd.append('identifying_marks', identifyingMarks.trim());
      }
      fd.append('color', color.trim());
      fd.append('brand', brand.trim());
      fd.append('building_id', buildingId);
      if (locationId) fd.append('location_id', locationId);
      fd.append('location_note', locationNote.trim());
      fd.append('incident_date', incidentDate);
      fd.append('incident_time', incidentTime);

      if (!user) {
        fd.append('reporter_name', reporterName.trim());
        fd.append('reporter_contact_private', reporterContactPrivate.trim());
        fd.append('human_check_answer', String(Number(humanCheckAnswer)));
        fd.append('human_check_expected', String(challengeA + challengeB));
        fd.append('honeypot', honeypot);
      }

      if (imageFile) {
        fd.append('image', imageFile);
      }

      const created = await apiRequest<ReportItem>(`/api/reports/${reportType}`, {
        method: 'POST',
        body: fd,
      });

      onSubmitted(created);
      if (created.moderation_status === 'pending') {
        setSubmittedNotice(
          'Your guest report was submitted safely. An administrator will review it before public listing to prevent spam.'
        );
      } else {
        resetAndClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user) {
      if (Number(humanCheckAnswer) !== challengeA + challengeB) {
        setError('Please answer the anti-spam verification question correctly.');
        return;
      }
    }

    // Step 1: AI Duplicate Report Detection before submitting
    setSubmitting(true);
    try {
      const dupRes = await apiRequest<{
        has_potential_duplicate: boolean;
        candidates: DuplicateCandidate[];
      }>('/api/reports/check-duplicates', {
        method: 'POST',
        body: JSON.stringify({
          report_type: reportType,
          item_name: itemName.trim(),
          category_id: Number(categoryId),
          description: description.trim(),
          color: color.trim(),
          building_id: Number(buildingId),
          incident_date: incidentDate,
        }),
      });

      if (dupRes.has_potential_duplicate && dupRes.candidates.length > 0) {
        setDuplicates(dupRes.candidates);
        setSubmitting(false);
        return;
      }
    } catch {
      // If duplicate check fails, proceed cleanly
    }

    await performActualSubmit();
  };

  const resetAndClose = () => {
    setItemName('');
    setDescription('');
    setIdentifyingMarks('');
    setColor('');
    setBrand('');
    setLocationId('');
    setLocationNote('');
    setIncidentTime('');
    setImageFile(null);
    setImagePreview(null);
    setDuplicates(null);
    setQualityResult(null);
    setError(null);
    setSubmittedNotice(null);
    setHumanCheckAnswer('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={reportType === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                reportType === 'lost'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {reportType === 'lost' ? 'I Lost Something' : 'I Found Something'}
            </span>
            <h2 className="font-display font-bold text-slate-900 text-lg">
              {reportType === 'lost' ? 'Report a Lost Item' : 'Register a Found Item'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close report form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {submittedNotice ? (
            <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="font-display font-bold text-slate-900 text-lg">Report Submitted</h3>
              <p className="text-sm text-slate-700">{submittedNotice}</p>
              <button
                type="button"
                onClick={resetAndClose}
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          ) : duplicates ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-sm text-amber-950">
                    We found a potentially similar report. Would you like to review it before submitting?
                  </h3>
                  <p className="text-xs text-amber-800 mt-1">
                    CampusTrack AI checks existing reports to prevent duplicates. Nothing is deleted automatically.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {duplicates.map((cand) => (
                  <div
                    key={cand.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {cand.image_url && (
                        <img
                          src={resolveMediaUrl(cand.image_url) || ''}
                          alt={cand.item_name}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {cand.item_name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-800">
                            {Math.round(cand.similarity_score * 100)}% similar
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          {cand.building_name} · {cand.incident_date} · {cand.reason}
                        </p>
                      </div>
                    </div>
                    {onInspectExisting && (
                      <button
                        type="button"
                        onClick={() => {
                          resetAndClose();
                          onInspectExisting(cand.report_type, cand.id);
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Report
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDuplicates(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel Submission
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={performActualSubmit}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {submitting ? 'Submitting...' : 'Continue Submitting (Different Item)'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder={
                      reportType === 'lost'
                        ? 'e.g., Black Leather Wallet'
                        : 'e.g., Blue Steel Water Bottle'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Description *
                  </label>
                  <button
                    type="button"
                    onClick={runQualityCheck}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    <Sparkles className="w-3 h-3" />
                    Check Report Quality
                  </button>
                </div>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe appearance, size, stickers, or circumstances (no sensitive passwords/ID numbers)."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {qualityResult && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs space-y-1">
                  <div className="flex items-center justify-between font-semibold text-indigo-900">
                    <span>Report Clarity Score: {qualityResult.quality_score}/100</span>
                    <span>{qualityResult.status}</span>
                  </div>
                  {qualityResult.suggestions.length > 0 && (
                    <ul className="list-disc pl-4 text-indigo-800 space-y-0.5">
                      {qualityResult.suggestions.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Color</label>
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g., Black, Blue, Silver"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Brand / Model</label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="e.g., JBL, Casio, Dell"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {reportType === 'lost' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Identifying Characteristics (Optional)
                  </label>
                  <input
                    type="text"
                    value={identifyingMarks}
                    onChange={(e) => setIdentifyingMarks(e.target.value)}
                    placeholder="e.g., Small scratch on corner, blue keychain attached"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {reportType === 'lost' ? 'Last Known Campus Building *' : 'Found at Campus Building *'}
                  </label>
                  <select
                    required
                    value={buildingId}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      setLocationId('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Specific Floor / Zone
                  </label>
                  <select
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">General building area</option>
                    {selectedBuilding?.locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} ({loc.floor_or_zone})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Location Note
                  </label>
                  <input
                    type="text"
                    value={locationNote}
                    onChange={(e) => setLocationNote(e.target.value)}
                    placeholder="e.g., Near table 4"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Approx. Time
                  </label>
                  <input
                    type="time"
                    value={incidentTime}
                    onChange={(e) => setIncidentTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Image Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Photograph {reportType === 'found' ? '(Recommended for AI Visual Matching)' : '(Optional)'}
                </label>
                <div className="flex items-center gap-4 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70">
                  {imagePreview ? (
                    <img
                      src={imagePreview}
                      alt="Upload preview"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400">
                      <ImagePlus className="w-6 h-6" />
                    </div>
                  )}
                  <div className="flex-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {imageFile ? 'Change Image' : 'Upload Photo (PNG/JPG/WEBP, max 5MB)'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageChange}
                        className="hidden"
                      />
                    </label>
                    {imageFile && (
                      <p className="text-[11px] text-slate-500 mt-1 truncate">{imageFile.name}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Guest Contact & Anti-Spam */}
              {!user && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <ShieldAlert className="w-4 h-4 text-indigo-600" />
                    Guest Submission Verification (Private Contact Never Shown Publicly)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Visitor / Parent name"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Private Email or Phone *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={4}
                        value={reporterContactPrivate}
                        onChange={(e) => setReporterContactPrivate(e.target.value)}
                        placeholder="Private contact for admin/claim"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Human Check: What is {challengeA} + {challengeB}? *
                    </label>
                    <input
                      type="number"
                      required
                      value={humanCheckAnswer}
                      onChange={(e) => setHumanCheckAnswer(e.target.value)}
                      placeholder="Enter sum"
                      className="w-36 px-3 py-1.5 text-sm border border-slate-200 rounded-xl bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    className="hidden"
                    aria-hidden="true"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-5 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors ${
                    reportType === 'lost'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  } disabled:opacity-50`}
                >
                  {submitting
                    ? 'Checking & Submitting...'
                    : reportType === 'lost'
                      ? 'Submit Lost Report'
                      : 'Submit Found Report'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

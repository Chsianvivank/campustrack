import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  Compass,
  FileSearch,
  ImagePlus,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import {
  AnalyticsData,
  CampusBuilding,
  Category,
  DuplicateCandidate,
  ReportItem,
  SmartSearchResponse,
  VisualMatchResponse,
} from '../types';
import { Campus3DMap } from './Campus3DMap';
import { ReportCard } from './ReportCard';

interface AICommandCentreProps {
  buildings: CampusBuilding[];
  categories: Category[];
  reports: ReportItem[];
  selectedBuildingId: number | null;
  onSelectBuilding: (id: number | null) => void;
  onFocusOnMap: (buildingId: number) => void;
  onNavigate: (buildingId: number) => void;
  onClaim: (report: ReportItem) => void;
  onReportHere: (type: 'lost' | 'found', buildingId: number) => void;
}

interface StoredAIMatch {
  id: number;
  confidence_score: number;
  match_type: string;
  reasoning: string;
  matching_attributes: string[];
  status: string;
  lost_report: ReportItem;
  found_report: ReportItem;
  disclaimer: string;
}

export const AICommandCentre: React.FC<AICommandCentreProps> = ({
  buildings,
  categories,
  reports,
  selectedBuildingId,
  onSelectBuilding,
  onFocusOnMap,
  onNavigate,
  onClaim,
  onReportHere,
}) => {
  const [section, setSection] = useState<'discovery' | 'intelligence' | 'verification' | 'analytics'>('discovery');

  // A. Smart Search state
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'lost' | 'found'>('all');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterBuildingId, setFilterBuildingId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchRes, setSearchRes] = useState<SmartSearchResponse | null>(null);

  // A. Visual Matching state
  const [visualFile, setVisualFile] = useState<File | null>(null);
  const [visualPreview, setVisualPreview] = useState<string | null>(null);
  const [visualHint, setVisualHint] = useState('');
  const [visualTarget, setVisualTarget] = useState<'all' | 'found' | 'lost'>('found');
  const [visualLoading, setVisualLoading] = useState(false);
  const [visualRes, setVisualRes] = useState<VisualMatchResponse | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);

  // A. Stored matches
  const [storedMatches, setStoredMatches] = useState<StoredAIMatch[]>([]);

  // C. Verification tools state
  const [dupType, setDupType] = useState<'lost' | 'found'>('lost');
  const [dupName, setDupName] = useState('');
  const [dupCategoryId, setDupCategoryId] = useState('');
  const [dupDesc, setDupDesc] = useState('');
  const [dupColor, setDupColor] = useState('');
  const [dupBuildingId, setDupBuildingId] = useState('');
  const [dupResults, setDupResults] = useState<{
    has_potential_duplicate: boolean;
    message: string;
    candidates: DuplicateCandidate[];
  } | null>(null);
  const [qualityRes, setQualityRes] = useState<{
    quality_score: number;
    status: string;
    suggestions: string[];
  } | null>(null);

  // D. Live Analytics state
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  useEffect(() => {
    if (categories.length > 0 && !dupCategoryId) {
      setDupCategoryId(String(categories[0].id));
    }
  }, [categories, dupCategoryId]);

  useEffect(() => {
    apiRequest<StoredAIMatch[]>('/api/ai/matches')
      .then(setStoredMatches)
      .catch(() => {});
  }, [reports]);

  useEffect(() => {
    if (section === 'analytics' || !analytics) {
      setAnalyticsLoading(true);
      apiRequest<AnalyticsData>('/api/community/analytics')
        .then(setAnalytics)
        .catch(() => {})
        .finally(() => setAnalyticsLoading(false));
    }
  }, [section, reports.length]);

  const runSmartSearch = async (e?: React.FormEvent, overrideQuery?: string) => {
    e?.preventDefault();
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setSearchLoading(true);
    try {
      const res = await apiRequest<SmartSearchResponse>('/api/ai/smart-search', {
        method: 'POST',
        body: JSON.stringify({
          query: q,
          report_type: filterType,
          category_id: filterCategoryId ? Number(filterCategoryId) : null,
          building_id: filterBuildingId ? Number(filterBuildingId) : null,
          status: filterStatus || null,
        }),
      });
      setSearchRes(res);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleVisualFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setVisualError('Image must be 5 MB or smaller.');
      return;
    }
    setVisualError(null);
    setVisualFile(f);
    const reader = new FileReader();
    reader.onload = () => setVisualPreview(String(reader.result));
    reader.readAsDataURL(f);
  };

  const runVisualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visualFile) {
      setVisualError('Please upload an image to match.');
      return;
    }
    setVisualLoading(true);
    setVisualError(null);
    try {
      const fd = new FormData();
      fd.append('image', visualFile);
      fd.append('hint_text', visualHint.trim());
      fd.append('target_type', visualTarget);
      const res = await apiRequest<VisualMatchResponse>('/api/ai/visual-match', {
        method: 'POST',
        body: fd,
      });
      setVisualRes(res);
    } catch (err) {
      setVisualError(err instanceof Error ? err.message : 'Visual match failed.');
    } finally {
      setVisualLoading(false);
    }
  };

  const runVerificationCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dupName.trim() || !dupDesc.trim() || !dupCategoryId) return;
    const [dRes, qRes] = await Promise.all([
      apiRequest<{
        has_potential_duplicate: boolean;
        message: string;
        candidates: DuplicateCandidate[];
      }>('/api/reports/check-duplicates', {
        method: 'POST',
        body: JSON.stringify({
          report_type: dupType,
          item_name: dupName.trim(),
          category_id: Number(dupCategoryId),
          description: dupDesc.trim(),
          color: dupColor.trim(),
          building_id: dupBuildingId ? Number(dupBuildingId) : null,
        }),
      }),
      apiRequest<{
        quality_score: number;
        status: string;
        suggestions: string[];
      }>('/api/ai/quality-check', {
        method: 'POST',
        body: JSON.stringify({
          item_name: dupName.trim(),
          description: dupDesc.trim(),
          color: dupColor.trim(),
          location_note: dupBuildingId ? 'Building selected' : '',
          has_image: false,
        }),
      }),
    ]);
    setDupResults(dRes);
    setQualityRes(qRes);
  };

  const tabs = [
    { id: 'discovery' as const, label: 'A. AI Discovery', icon: Search },
    { id: 'intelligence' as const, label: 'B. 3D Intelligence', icon: Compass },
    { id: 'verification' as const, label: 'C. Smart Verification', icon: ShieldCheck },
    { id: 'analytics' as const, label: 'D. Campus Analytics', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Central Intelligence Hub
            </span>
            <h1 className="font-display font-bold text-2xl text-slate-900">
              CampusTrack AI Command Centre
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Natural-language search, visual item matching, 3D campus intelligence, smart verification, and real-time database analytics.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSection(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    section === t.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SECTION A: AI DISCOVERY */}
      {section === 'discovery' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Smart Natural Language Search */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div>
                <h2 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                  <Search className="w-4 h-4 text-indigo-600" />
                  Natural-Language Smart Search
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Searches actual database records only. Never invents reports.
                </p>
              </div>

              <form onSubmit={runSmartSearch} className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder='Try: "I lost my black wallet near the library"'
                    className="flex-1 px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={searchLoading}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                  >
                    {searchLoading ? 'Searching...' : 'Smart Search'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    'I lost my black wallet near the library.',
                    'Has anyone found a blue water bottle?',
                    'Show me electronics reported near academic block',
                  ].map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        setQuery(ex);
                        runSmartSearch(undefined, ex);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600"
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <select
                    aria-label="Filter type"
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value as 'all' | 'lost' | 'found')}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="all">Lost &amp; Found</option>
                    <option value="lost">Lost Only</option>
                    <option value="found">Found Only</option>
                  </select>
                  <select
                    aria-label="Filter category"
                    value={filterCategoryId}
                    onChange={(e) => setFilterCategoryId(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter building"
                    value={filterBuildingId}
                    onChange={(e) => setFilterBuildingId(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="">All Buildings</option>
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter status"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="">Any Status</option>
                    <option value="Lost">Lost</option>
                    <option value="Found">Found</option>
                    <option value="Potential Match">Potential Match</option>
                    <option value="Under Verification">Under Verification</option>
                    <option value="Returned">Returned</option>
                  </select>
                </div>
              </form>

              {searchRes && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">{searchRes.summary}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                      Mode: {searchRes.ai_mode === 'gemini' ? 'Gemini AI' : 'Rule-based Fallback'}
                    </span>
                  </div>
                  {searchRes.results.length === 0 ? (
                    <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      No matching reports in the database. Try broader keywords or clear filters.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {searchRes.results.map((hit) => (
                        <ReportCard
                          key={`${hit.report.report_type}-${hit.report.id}`}
                          report={hit.report}
                          highlightNote={`${Math.round(hit.relevance_score * 100)}% relevance · ${hit.match_reason}`}
                          onFocusOnMap={onFocusOnMap}
                          onNavigate={onNavigate}
                          onClaim={onClaim}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Visual Image Matching */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div>
                <h2 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
                  <Camera className="w-4 h-4 text-emerald-600" />
                  AI Visual Item Matching
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload a photo to compare color, shape, category, and metadata against database reports.
                </p>
              </div>

              <form onSubmit={runVisualMatch} className="space-y-3">
                <div className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  {visualPreview ? (
                    <img
                      src={visualPreview}
                      alt="Query item"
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
                      {visualFile ? 'Change Photo' : 'Select Item Image'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleVisualFile}
                        className="hidden"
                      />
                    </label>
                    {visualFile && (
                      <p className="text-[11px] text-slate-500 mt-1 truncate">{visualFile.name}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={visualHint}
                    onChange={(e) => setVisualHint(e.target.value)}
                    placeholder="Optional hint (e.g., blue bottle)"
                    className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                  <select
                    aria-label="Target report type"
                    value={visualTarget}
                    onChange={(e) => setVisualTarget(e.target.value as 'all' | 'found' | 'lost')}
                    className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="found">Match Found Items</option>
                    <option value="lost">Match Lost Reports</option>
                    <option value="all">Search Both</option>
                  </select>
                </div>

                {visualError && (
                  <p className="text-xs text-rose-600">{visualError}</p>
                )}

                <button
                  type="submit"
                  disabled={visualLoading || !visualFile}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
                >
                  {visualLoading ? 'Analyzing Image...' : 'Find Visually Similar Items'}
                </button>
              </form>

              {visualRes && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
                    <div className="font-semibold">{visualRes.disclaimer}</div>
                    <div className="text-[11px] text-indigo-700 mt-1">
                      Mode: {visualRes.ai_mode === 'gemini_vision' ? 'Gemini Vision' : 'Color & Metadata Fallback'}
                    </div>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {visualRes.matches.map((m) => (
                      <ReportCard
                        key={`${m.report.report_type}-${m.report.id}`}
                        report={m.report}
                        highlightNote={`${Math.round(m.confidence_score * 100)}% visual confidence · ${m.match_reasons.join(', ')}`}
                        onFocusOnMap={onFocusOnMap}
                        onNavigate={onNavigate}
                        onClaim={onClaim}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Predictive Match Discovery Feed */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-slate-900 text-base">
                Recent AI Potential Match Pairs ({storedMatches.length})
              </h2>
              <span className="text-xs text-slate-500">
                Potential match found. Please verify the item details.
              </span>
            </div>
            {storedMatches.length === 0 ? (
              <p className="text-xs text-slate-500">No active AI match pairs recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {storedMatches.slice(0, 6).map((m) => (
                  <div
                    key={m.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">
                        {Math.round(m.confidence_score * 100)}% Confidence · {m.status}
                      </span>
                      <span className="text-[11px] text-slate-500">{m.lost_report.building_name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-white border border-amber-200">
                        <div className="text-[10px] font-semibold text-amber-700 uppercase">Lost</div>
                        <div className="font-semibold text-slate-900 truncate">{m.lost_report.item_name}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-emerald-200">
                        <div className="text-[10px] font-semibold text-emerald-700 uppercase">Found</div>
                        <div className="font-semibold text-slate-900 truncate">{m.found_report.item_name}</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600">{m.reasoning}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onFocusOnMap(m.found_report.building_id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
                      >
                        Inspect 3D Location
                      </button>
                      {m.found_report.status !== 'Returned' && (
                        <button
                          type="button"
                          onClick={() => onClaim(m.found_report)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Claim Found Item
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION B: 3D INTELLIGENCE */}
      {section === 'intelligence' && (
        <Campus3DMap
          buildings={buildings}
          categories={categories}
          reports={reports}
          selectedBuildingId={selectedBuildingId}
          onSelectBuilding={onSelectBuilding}
          onReportHere={onReportHere}
          onClaimReport={onClaim}
        />
      )}

      {/* SECTION C: SMART VERIFICATION */}
      {section === 'verification' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div>
            <h2 className="font-display font-bold text-slate-900 text-base flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-indigo-600" />
              Duplicate Report &amp; Quality Pre-Check Lab
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Test similarity against existing campus reports and inspect clarity suggestions before filing.
            </p>
          </div>

          <form onSubmit={runVerificationCheck} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Report type"
                  value={dupType}
                  onChange={(e) => setDupType(e.target.value as 'lost' | 'found')}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="lost">Check Against Lost Reports</option>
                  <option value="found">Check Against Found Reports</option>
                </select>
                <select
                  aria-label="Category"
                  value={dupCategoryId}
                  onChange={(e) => setDupCategoryId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={dupName}
                onChange={(e) => setDupName(e.target.value)}
                placeholder="Item name (e.g., Black Leather Wallet)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={dupColor}
                  onChange={(e) => setDupColor(e.target.value)}
                  placeholder="Color (optional)"
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <select
                  aria-label="Building"
                  value={dupBuildingId}
                  onChange={(e) => setDupBuildingId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Any Building</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={3}
                value={dupDesc}
                onChange={(e) => setDupDesc(e.target.value)}
                placeholder="Describe the item and where it was last seen..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Run Duplicate &amp; Quality Analysis
              </button>
            </div>

            <div className="space-y-3">
              {qualityRes && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-900">Report Quality Score</span>
                    <span className="text-indigo-700">
                      {qualityRes.quality_score}/100 ({qualityRes.status})
                    </span>
                  </div>
                  {qualityRes.suggestions.length === 0 ? (
                    <p className="text-xs text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Clear, complete description ready for submission.
                    </p>
                  ) : (
                    <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                      {qualityRes.suggestions.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {dupResults && (
                <div className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs">
                    {dupResults.has_potential_duplicate ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    )}
                    <span className="font-semibold text-slate-900">{dupResults.message}</span>
                  </div>
                  {dupResults.candidates.map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{c.item_name}</div>
                        <div className="text-slate-500">
                          {c.building_name} · {c.reason}
                        </div>
                      </div>
                      <span className="font-semibold text-indigo-700">
                        {Math.round(c.similarity_score * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {!qualityRes && !dupResults && (
                <div className="p-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Enter item details on the left to test duplicate detection and report clarity scoring.
                </div>
              )}
            </div>
          </form>
        </div>
      )}

      {/* SECTION D: CAMPUS ANALYTICS */}
      {section === 'analytics' && (
        <div className="space-y-6">
          {analyticsLoading && !analytics ? (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
              Loading live database analytics...
            </div>
          ) : analytics ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Total Approved Reports', value: analytics.total_reports, tone: 'text-slate-900' },
                  { label: 'Lost Items Reported', value: analytics.lost_reports, tone: 'text-amber-700' },
                  { label: 'Found Items Registered', value: analytics.found_reports, tone: 'text-emerald-700' },
                  { label: 'Items Returned', value: analytics.returned_items, tone: 'text-indigo-700' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"
                  >
                    <div className="text-xs font-medium text-slate-500">{stat.label}</div>
                    <div className={`font-display font-bold text-3xl mt-1 ${stat.tone}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Most Active Buildings */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                  <h3 className="font-display font-bold text-slate-900 text-base">
                    Activity by Campus Building (Live DB)
                  </h3>
                  <div className="space-y-2.5">
                    {analytics.by_building.map((b) => {
                      const maxTotal = Math.max(1, ...analytics.by_building.map((x) => x.total));
                      const pct = Math.round((b.total / maxTotal) * 100);
                      return (
                        <div key={b.building_id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">
                              <span className="font-mono text-indigo-600 mr-1.5">{b.code}</span>
                              {b.name}
                            </span>
                            <span className="text-slate-500">
                              {b.lost}L · {b.found}F ({b.total})
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Category Trends */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                  <h3 className="font-display font-bold text-slate-900 text-base">
                    Item Category Breakdown (Live DB)
                  </h3>
                  <div className="space-y-2.5">
                    {analytics.by_category.map((c) => {
                      const maxTotal = Math.max(1, ...analytics.by_category.map((x) => x.total));
                      const pct = Math.round((c.total / maxTotal) * 100);
                      return (
                        <div key={c.category_id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">{c.name}</span>
                            <span className="text-slate-500">
                              {c.lost} Lost · {c.found} Found
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  All metrics reflect actual SQL database records ({analytics.potential_matches} suggested AI match pairs, {analytics.active_claims} active claims, {analytics.pending_moderation} pending moderation).
                </span>
                {analytics.demo_records_included > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 font-medium text-slate-700">
                    Includes {analytics.demo_records_included} labeled sample demo records
                  </span>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
};

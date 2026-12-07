import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Bot,
  Box,
  Compass,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  Search,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { apiRequest } from './api/client';
import { AICommandCentre } from './components/AICommandCentre';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { Campus3DMap } from './components/Campus3DMap';
import { ClaimModal } from './components/ClaimModal';
import { CampusTrackLogo } from './components/Logo';
import { ProfileView } from './components/ProfileView';
import { ReportCard } from './components/ReportCard';
import { ReportDetailModal } from './components/ReportDetailModal';
import { ReportFormModal } from './components/ReportFormModal';
import { VoiceAssistantModal } from './components/VoiceAssistantModal';
import { useAuth } from './context/AuthContext';
import {
  AnalyticsData,
  CampusBuilding,
  Category,
  NotificationItem,
  ReportItem,
} from './types';

type ActiveTab = 'home' | 'map' | 'browse' | 'ai' | 'profile' | 'admin';

export default function App() {
  const { user, isGuest, continueAsGuest, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Core Data from Backend
  const [buildings, setBuildings] = useState<CampusBuilding[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // 3D Map Selection & External Route
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | null>(null);
  const [externalRouteTargetId, setExternalRouteTargetId] = useState<number | null>(null);

  // Browse Filters
  const [browseQuery, setBrowseQuery] = useState('');
  const [browseType, setBrowseType] = useState<'all' | 'lost' | 'found'>('all');
  const [browseCategoryId, setBrowseCategoryId] = useState('');
  const [browseBuildingId, setBrowseBuildingId] = useState('');
  const [browseStatus, setBrowseStatus] = useState('');

  // Modals
  const [authOpen, setAuthOpen] = useState(false);
  const [reportModal, setReportModal] = useState<{
    open: boolean;
    type: 'lost' | 'found';
    buildingId?: number | null;
  }>({ open: false, type: 'lost', buildingId: null });
  const [detailReport, setDetailReport] = useState<ReportItem | null>(null);
  const [claimReport, setClaimReport] = useState<ReportItem | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const loadCoreData = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
    try {
      const [bldgs, cats, reps, stats] = await Promise.all([
        apiRequest<CampusBuilding[]>('/api/campus/buildings'),
        apiRequest<Category[]>('/api/campus/categories'),
        apiRequest<ReportItem[]>('/api/reports'),
        apiRequest<AnalyticsData>('/api/community/analytics'),
      ]);
      setBuildings(bldgs);
      setCategories(cats);
      setReports(reps);
      setAnalytics(stats);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to the CampusTrack backend service.'
      );
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      return;
    }
    apiRequest<NotificationItem[]>('/api/community/notifications')
      .then((list) => setUnreadNotifications(list.filter((n) => !n.is_read).length))
      .catch(() => {});
  }, [user, reports.length]);

  const filteredBrowseReports = useMemo(() => {
    const q = browseQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (browseType !== 'all' && r.report_type !== browseType) return false;
      if (browseCategoryId && r.category_id !== Number(browseCategoryId)) return false;
      if (browseBuildingId && r.building_id !== Number(browseBuildingId)) return false;
      if (browseStatus && r.status !== browseStatus) return false;
      if (q) {
        const blob = `${r.item_name} ${r.description} ${r.color} ${r.brand} ${r.building_name} ${r.category_name}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [reports, browseQuery, browseType, browseCategoryId, browseBuildingId, browseStatus]);

  const handleFocusOnMap = (buildingId: number) => {
    setSelectedBuildingId(buildingId);
    setExternalRouteTargetId(null);
    setActiveTab('map');
  };

  const handleNavigateOnMap = (buildingId: number) => {
    setSelectedBuildingId(buildingId);
    setExternalRouteTargetId(buildingId);
    setActiveTab('map');
  };

  const handleInspectReportById = async (type: 'lost' | 'found', id: number) => {
    const existing = reports.find((r) => r.report_type === type && r.id === id);
    if (existing) {
      setDetailReport(existing);
      return;
    }
    try {
      const fetched = await apiRequest<ReportItem>(`/api/reports/${type}/${id}`);
      setDetailReport(fetched);
    } catch {
      // Ignore if unavailable
    }
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'map', label: '3D Campus' },
    { id: 'browse', label: 'Browse Reports' },
    { id: 'ai', label: 'AI Command Centre' },
    ...(user?.role === 'admin' ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-left focus:outline-none"
          >
            <CampusTrackLogo size="md" showSubtitle />
          </button>

          {/* Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary Navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeTab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* User / Guest / Notification Controls */}
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  aria-label="Notifications and Profile"
                  className="relative p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-800"
                >
                  <UserIcon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="max-w-[110px] truncate">{user.full_name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px]">
                    {user.good_samaritan_score} pts
                  </span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  title="Log out"
                  aria-label="Log out"
                  className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-600"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                {isGuest && (
                  <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                    Guest Mode
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In / Guest
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle mobile menu"
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold ${
                  activeTab === item.id ? 'bg-slate-900 text-white' : 'text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
            {user && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setMobileMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50"
              >
                My Profile &amp; Notifications
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {dataError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{dataError}</span>
            </div>
            <button
              type="button"
              onClick={loadCoreData}
              className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* HOME VIEW */}
        {activeTab === 'home' && (
          <div className="space-y-8">
            {/* Hero + 4 Primary Actions */}
            <section className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-10 shadow-sm">
              <div className="max-w-3xl space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                  <Box className="w-3.5 h-3.5 text-indigo-600" />
                  RNSIT Channasandra, Bengaluru · Reported Locations (Not Live GPS)
                </div>
                <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-slate-900">
                  Find what was lost. Return what was found.
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  CampusTrack helps students, parents, faculty, and campus visitors report lost or found belongings, discover AI-assisted matches, and explore reported campus locations on an interactive 3D map.
                </p>
              </div>

              {/* 4 Primary Action Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-7">
                <button
                  type="button"
                  onClick={() => setReportModal({ open: true, type: 'lost', buildingId: null })}
                  className="group text-left p-5 rounded-2xl border border-amber-200 bg-amber-50/70 hover:bg-amber-50 hover:shadow-md transition-all"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center mb-3">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="font-display font-bold text-slate-900 text-base">
                    I Lost Something
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    File a lost item report with building, date, and duplicate check.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setReportModal({ open: true, type: 'found', buildingId: null })}
                  className="group text-left p-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 hover:shadow-md transition-all"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center mb-3">
                    <PackageCheck className="w-5 h-5" />
                  </div>
                  <div className="font-display font-bold text-slate-900 text-base">
                    I Found Something
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Register a found item, notify potential owners, and earn Good Samaritan points.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className="group text-left p-5 rounded-2xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-50 hover:shadow-md transition-all"
                >
                  <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center mb-3">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div className="font-display font-bold text-slate-900 text-base">
                    Explore 3D Campus
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Inspect buildings, view report heatmaps, and find walking routes.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setAssistantOpen(true)}
                  className="group text-left p-5 rounded-2xl border border-slate-800 bg-slate-900 hover:bg-slate-800 hover:shadow-md transition-all text-white"
                >
                  <div className="w-10 h-10 rounded-xl bg-indigo-500 text-white flex items-center justify-center mb-3">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="font-display font-bold text-base">Ask CampusTrack AI</div>
                  <p className="text-xs text-slate-300 mt-1">
                    Voice &amp; text assistant in English, Hindi, and Kannada.
                  </p>
                </button>
              </div>

              {/* Guest / Auth quick bar */}
              {!user && (
                <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Visiting campus as a parent, guest, or delivery partner? No college login is required to browse or use AI search.
                  </div>
                  <div className="flex items-center gap-2">
                    {!isGuest && (
                      <button
                        type="button"
                        onClick={continueAsGuest}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 hover:bg-slate-100 text-slate-700"
                      >
                        Continue as Guest
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAuthOpen(true)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white"
                    >
                      Student / Admin Sign In
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Live Database Stats Bar */}
            {analytics && (
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {[
                  { label: 'Approved Reports', val: analytics.total_reports, sub: 'Live SQL database' },
                  { label: 'Lost Items', val: analytics.lost_reports, sub: 'Active searches' },
                  { label: 'Found Items', val: analytics.found_reports, sub: 'Ready for claim' },
                  { label: 'Returned to Owners', val: analytics.returned_items, sub: 'Verified handovers' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"
                  >
                    <div className="text-xs font-medium text-slate-500">{item.label}</div>
                    <div className="font-display font-bold text-2xl text-slate-900 mt-1">
                      {item.val}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.sub}</div>
                  </div>
                ))}
              </section>
            )}

            {/* Embedded Quick Preview of 3D Campus */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-xl text-slate-900">
                    Interactive 3D Campus Intelligence Map
                  </h2>
                  <p className="text-xs text-slate-500">
                    Click any building to inspect reported lost &amp; found items or calculate a walking route.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('ai')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Open AI Command Centre
                </button>
              </div>

              <Campus3DMap
                buildings={buildings}
                categories={categories}
                reports={reports}
                selectedBuildingId={selectedBuildingId}
                onSelectBuilding={setSelectedBuildingId}
                onReportHere={(type, bid) =>
                  setReportModal({ open: true, type, buildingId: bid })
                }
                onClaimReport={(rep) => setClaimReport(rep)}
                externalRouteTargetId={externalRouteTargetId}
              />
            </section>

            {/* Recent Approved Reports */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-xl text-slate-900">
                    Recent Campus Reports
                  </h2>
                  <p className="text-xs text-slate-500">
                    Verified items currently listed in the CampusTrack database.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('browse')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Browse All Reports →
                </button>
              </div>

              {dataLoading ? (
                <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
                  Loading campus reports...
                </div>
              ) : reports.length === 0 ? (
                <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-200 text-center text-sm text-slate-500">
                  No reports yet. Use “I Lost Something” or “I Found Something” to create the first report.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {reports.slice(0, 6).map((rep) => (
                    <div
                      key={`${rep.report_type}-${rep.id}`}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        setDetailReport(rep);
                      }}
                      className="cursor-pointer"
                    >
                      <ReportCard
                        report={rep}
                        onFocusOnMap={handleFocusOnMap}
                        onNavigate={handleNavigateOnMap}
                        onClaim={(r) => setClaimReport(r)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 3D CAMPUS VIEW */}
        {activeTab === 'map' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display font-bold text-2xl text-slate-900">
                  3D Campus Map &amp; Route Finder
                </h1>
                <p className="text-xs text-slate-500">
                  RNSIT Bengaluru (Channasandra) campus model connected to real lost-and-found database markers.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setReportModal({ open: true, type: 'lost', buildingId: selectedBuildingId })
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                >
                  + Report Lost
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setReportModal({ open: true, type: 'found', buildingId: selectedBuildingId })
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  + Report Found
                </button>
              </div>
            </div>

            <Campus3DMap
              buildings={buildings}
              categories={categories}
              reports={reports}
              selectedBuildingId={selectedBuildingId}
              onSelectBuilding={setSelectedBuildingId}
              onReportHere={(type, bid) =>
                setReportModal({ open: true, type, buildingId: bid })
              }
              onClaimReport={(rep) => setClaimReport(rep)}
              externalRouteTargetId={externalRouteTargetId}
            />
          </div>
        )}

        {/* BROWSE REPORTS VIEW */}
        {activeTab === 'browse' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display font-bold text-2xl text-slate-900">
                    Browse Lost &amp; Found Reports
                  </h1>
                  <p className="text-xs text-slate-500">
                    Filter verified campus reports by item type, category, building, or status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistantOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                >
                  <Bot className="w-4 h-4" />
                  Try Natural AI Search
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  value={browseQuery}
                  onChange={(e) => setBrowseQuery(e.target.value)}
                  placeholder="Keyword (wallet, blue, JBL...)"
                  className="lg:col-span-2 px-3.5 py-2 text-xs border border-slate-200 rounded-xl"
                />
                <select
                  aria-label="Filter report type"
                  value={browseType}
                  onChange={(e) => setBrowseType(e.target.value as 'all' | 'lost' | 'found')}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="all">All Types</option>
                  <option value="lost">Lost Reports</option>
                  <option value="found">Found Reports</option>
                </select>
                <select
                  aria-label="Filter category"
                  value={browseCategoryId}
                  onChange={(e) => setBrowseCategoryId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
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
                  value={browseBuildingId}
                  onChange={(e) => setBrowseBuildingId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">All Buildings</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>Showing {filteredBrowseReports.length} report(s)</span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Filter status"
                    value={browseStatus}
                    onChange={(e) => setBrowseStatus(e.target.value)}
                    className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">All Statuses</option>
                    {['Lost', 'Found', 'Potential Match', 'Under Verification', 'Returned', 'Closed'].map(
                      (st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      )
                    )}
                  </select>
                  {(browseQuery || browseType !== 'all' || browseCategoryId || browseBuildingId || browseStatus) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBrowseQuery('');
                        setBrowseType('all');
                        setBrowseCategoryId('');
                        setBrowseBuildingId('');
                        setBrowseStatus('');
                      }}
                      className="text-indigo-600 font-semibold hover:underline"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </div>
            </div>

            {filteredBrowseReports.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-12 text-center space-y-2">
                <MapPin className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">No reports match these filters</p>
                <p className="text-xs text-slate-500">
                  Try clearing filters or use the CampusTrack AI Command Centre for fuzzy natural-language search.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBrowseReports.map((rep) => (
                  <div
                    key={`${rep.report_type}-${rep.id}`}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      setDetailReport(rep);
                    }}
                    className="cursor-pointer"
                  >
                    <ReportCard
                      report={rep}
                      onFocusOnMap={handleFocusOnMap}
                      onNavigate={handleNavigateOnMap}
                      onClaim={(r) => setClaimReport(r)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* AI COMMAND CENTRE */}
        {activeTab === 'ai' && (
          <AICommandCentre
            buildings={buildings}
            categories={categories}
            reports={reports}
            selectedBuildingId={selectedBuildingId}
            onSelectBuilding={setSelectedBuildingId}
            onFocusOnMap={handleFocusOnMap}
            onNavigate={handleNavigateOnMap}
            onClaim={(rep) => setClaimReport(rep)}
            onReportHere={(type, bid) =>
              setReportModal({ open: true, type, buildingId: bid })
            }
          />
        )}

        {/* PROFILE & COMMUNITY */}
        {activeTab === 'profile' && (
          <ProfileView
            onOpenAuth={() => setAuthOpen(true)}
            onRefreshGlobal={loadCoreData}
            onInspectReport={handleInspectReportById}
          />
        )}

        {/* ADMIN PANEL */}
        {activeTab === 'admin' && (
          <AdminPanel onRefreshGlobal={loadCoreData} />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">CampusTrack</span>
            <span>· AI-Powered 3D Campus Lost &amp; Found Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="hover:text-slate-900"
            >
              Good Samaritan Leaderboard
            </button>
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="hover:text-slate-900"
            >
              Multilingual AI Help (EN/HI/KN)
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="inline-flex items-center gap-1 text-slate-700 font-semibold"
              >
                <Shield className="w-3.5 h-3.5" />
                Admin Console
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modals */}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />

      <ReportFormModal
        isOpen={reportModal.open}
        reportType={reportModal.type}
        buildings={buildings}
        categories={categories}
        initialBuildingId={reportModal.buildingId}
        onClose={() => setReportModal((prev) => ({ ...prev, open: false }))}
        onSubmitted={() => {
          loadCoreData();
        }}
        onInspectExisting={handleInspectReportById}
      />

      <ReportDetailModal
        report={detailReport}
        onClose={() => setDetailReport(null)}
        onFocusOnMap={handleFocusOnMap}
        onNavigate={handleNavigateOnMap}
        onClaim={(rep) => setClaimReport(rep)}
      />

      <ClaimModal
        report={claimReport}
        onClose={() => setClaimReport(null)}
        onClaimSubmitted={() => loadCoreData()}
      />

      <VoiceAssistantModal
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onAction={(action) => {
          if (action === 'report_lost') setReportModal({ open: true, type: 'lost' });
          else if (action === 'report_found') setReportModal({ open: true, type: 'found' });
          else setActiveTab('map');
        }}
        onFocusOnMap={handleFocusOnMap}
        onNavigate={handleNavigateOnMap}
        onClaim={(rep) => setClaimReport(rep)}
      />
    </div>
  );
}

import React from 'react';
import { Calendar, Clock, MapPin, Navigation, ShieldCheck, Tag, User, X } from 'lucide-react';
import { ReportItem } from '../types';
import { resolveMediaUrl } from '../api/client';

interface ReportDetailModalProps {
  report: ReportItem | null;
  onClose: () => void;
  onFocusOnMap?: (buildingId: number) => void;
  onNavigate?: (buildingId: number) => void;
  onClaim?: (report: ReportItem) => void;
}

export const ReportDetailModal: React.FC<ReportDetailModalProps> = ({
  report,
  onClose,
  onFocusOnMap,
  onNavigate,
  onClaim,
}) => {
  if (!report) return null;
  const imgUrl = resolveMediaUrl(report.image_url);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Report Details"
    >
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                report.report_type === 'lost'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {report.report_type === 'lost' ? 'Lost Item' : 'Found Item'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
              {report.status}
            </span>
            {report.is_demo && (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-500">
                Sample Demo
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {imgUrl && (
          <div className="h-60 w-full bg-slate-100 border-b border-slate-100">
            <img src={imgUrl} alt={report.item_name} className="w-full h-full object-contain" />
          </div>
        )}

        <div className="p-6 space-y-4">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-900">{report.item_name}</h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{report.description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-slate-400 font-medium">Reported Location</div>
                <div className="font-semibold text-slate-800">
                  {report.building_code} — {report.building_name}
                </div>
                {(report.location_name || report.location_note) && (
                  <div className="text-slate-600">
                    {report.location_name || report.location_note}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Tag className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-slate-400 font-medium">Attributes</div>
                <div className="font-semibold text-slate-800">{report.category_name}</div>
                <div className="text-slate-600">
                  {[report.color && `Color: ${report.color}`, report.brand && `Brand: ${report.brand}`]
                    .filter(Boolean)
                    .join(' · ') || 'No color/brand specified'}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-slate-400 font-medium">Date &amp; Time</div>
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  {report.incident_date}
                  {report.incident_time && (
                    <span className="inline-flex items-center gap-1 text-slate-500 font-normal">
                      <Clock className="w-3 h-3" />
                      {report.incident_time}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <User className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-slate-400 font-medium">Reported By</div>
                <div className="font-semibold text-slate-800">{report.reporter_display}</div>
                <div className="text-slate-500">Private contact protected</div>
              </div>
            </div>
          </div>

          {report.identifying_marks_hint && (
            <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900">
              <span className="font-semibold">Identifying Note: </span>
              {report.identifying_marks_hint}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            {onFocusOnMap && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFocusOnMap(report.building_id);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800"
              >
                <MapPin className="w-4 h-4" />
                View Building in 3D
              </button>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate(report.building_id);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
              >
                <Navigation className="w-4 h-4" />
                3D Walking Route
              </button>
            )}
            {onClaim &&
              report.report_type === 'found' &&
              report.status !== 'Returned' &&
              report.status !== 'Closed' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onClaim(report);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Claim This Item
                </button>
              )}
          </div>
        </div>
      </div>
    </div>
  );
};

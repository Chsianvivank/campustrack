import React from 'react';
import { Calendar, MapPin, Navigation, ShieldCheck, Tag } from 'lucide-react';
import { ReportItem } from '../types';
import { resolveMediaUrl } from '../api/client';

const STATUS_BADGE: Record<string, string> = {
  Lost: 'bg-amber-50 text-amber-800 border-amber-200',
  Found: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Potential Match': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Under Verification': 'bg-sky-50 text-sky-800 border-sky-200',
  Returned: 'bg-slate-100 text-slate-700 border-slate-200',
  Closed: 'bg-slate-100 text-slate-500 border-slate-200',
};

interface ReportCardProps {
  report: ReportItem;
  onFocusOnMap?: (buildingId: number) => void;
  onNavigate?: (buildingId: number) => void;
  onClaim?: (report: ReportItem) => void;
  highlightNote?: string;
}

export const ReportCard: React.FC<ReportCardProps> = ({
  report,
  onFocusOnMap,
  onNavigate,
  onClaim,
  highlightNote,
}) => {
  const imgUrl = resolveMediaUrl(report.image_url);

  return (
    <article className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col">
      {imgUrl && (
        <div className="h-44 w-full bg-slate-100 overflow-hidden border-b border-slate-100">
          <img src={imgUrl} alt={report.item_name} className="w-full h-full object-cover" loading="lazy" />
        </div>
      )}

      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                report.report_type === 'lost'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {report.report_type === 'lost' ? 'Lost Item' : 'Found Item'}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                STATUS_BADGE[report.status] || 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {report.status}
            </span>
            {report.is_demo && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                Sample Demo
              </span>
            )}
          </div>
        </div>

        <h3 className="font-display font-semibold text-slate-900 text-base leading-snug mb-1">
          {report.item_name}
        </h3>

        <p className="text-sm text-slate-600 line-clamp-2 mb-3">{report.description}</p>

        {highlightNote && (
          <div className="mb-3 px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-100 text-xs text-indigo-800">
            {highlightNote}
          </div>
        )}

        <div className="mt-auto space-y-1.5 text-xs text-slate-500 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate font-medium text-slate-700">
              {report.building_name}
              {report.location_note ? ` — ${report.location_note}` : ''}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              {report.category_name}
              {report.color ? ` · ${report.color}` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {report.incident_date}
            </span>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
          {onFocusOnMap && (
            <button
              type="button"
              onClick={() => onFocusOnMap(report.building_id)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" />
              3D Location
            </button>
          )}
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(report.building_id)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              Route
            </button>
          )}
          {onClaim &&
            report.report_type === 'found' &&
            report.status !== 'Returned' &&
            report.status !== 'Closed' && (
              <button
                type="button"
                onClick={() => onClaim(report)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Claim Item
              </button>
            )}
        </div>
      </div>
    </article>
  );
};

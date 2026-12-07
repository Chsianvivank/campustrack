import React from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
}

export const CampusTrackLogo: React.FC<LogoProps> = ({ size = 'md', showSubtitle = false }) => {
  const dims = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const titleSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`${dims} rounded-xl bg-slate-900 flex items-center justify-center shadow-sm ring-1 ring-slate-900/10`}>
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" aria-hidden="true">
          {/* Isometric 3D campus block + location pin motif */}
          <path
            d="M18 4L29 10.2V22.8L18 29L7 22.8V10.2L18 4Z"
            stroke="#818CF8"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M18 16.5L29 10.2M18 16.5L7 10.2M18 16.5V29" stroke="#E2E8F0" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="18" cy="11.2" r="2.6" fill="#10B981" />
        </svg>
      </div>
      <div className="flex flex-col leading-tight">
        <span className={`${titleSize} font-display font-bold tracking-tight text-slate-900`}>
          Campus<span className="text-indigo-600">Track</span>
        </span>
        {showSubtitle && (
          <span className="text-[11px] font-medium text-slate-500 tracking-wide">
            3D AI Lost &amp; Found
          </span>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

/**
 * Unified framed "Coming Soon" display with company profile branding and right-to-left animation.
 * Used across all restricted routes and deactivated modules.
 */
export default function ComingSoonNotice({ moduleName = '', showDashboardLink = true }) {
  const { companyInfo, canSeeNav } = useAuth();
  const [logoFailed, setLogoFailed] = useState(false);

  const companyName = companyInfo?.companyName || 'Sharp Plus';
  const tradeName = companyInfo?.tradeName && companyInfo.tradeName !== companyName ? companyInfo.tradeName : '';
  const logoSrc = !logoFailed && companyInfo?.companyLogo ? companyInfo.companyLogo : '/logo.png';

  return (
    <div className="flex min-h-[64vh] items-center justify-center px-4 py-8 overflow-hidden">
      <div className="animate-coming-soon-enter w-full max-w-2xl rounded-3xl border-2 border-indigo-200/90 bg-gradient-to-br from-white via-slate-50 to-indigo-50/70 shadow-2xl overflow-hidden">
        {/* Top Colorful Accent Frame Bar */}
        <div className="h-2 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-amber-500" />

        <div className="p-6 sm:p-10 text-center space-y-6">
          {/* Company Profile Logo & Name Frame */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-blue-200 bg-white p-2 shadow-md ring-4 ring-indigo-50">
              <img
                src={logoSrc}
                alt={companyName}
                onError={() => setLogoFailed(true)}
                className="h-full w-full object-contain rounded-xl"
              />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-black tracking-wide text-slate-800 uppercase">
                {companyName}
              </p>
              {tradeName && (
                <p className="text-[11px] font-semibold text-indigo-600 uppercase tracking-wider">
                  {tradeName}
                </p>
              )}
            </div>
          </div>

          {/* Right-to-Left Animated Bold "Coming Soon" Banner */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-blue-500/40 bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-700 py-3.5 px-4 shadow-lg">
            <div className="animate-coming-soon-rtl flex items-center gap-10 whitespace-nowrap w-max">
              <span className="inline-flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-[0.22em] text-white drop-shadow-sm">
                <Sparkles size={18} className="text-amber-300 shrink-0" />
                Coming Soon
              </span>
              <span className="text-amber-300 font-black text-base">•</span>
              <span className="text-sm sm:text-base font-extrabold uppercase tracking-[0.16em] text-blue-100">
                {companyName}
              </span>
              <span className="text-amber-300 font-black text-base">•</span>
              <span className="inline-flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-[0.22em] text-white drop-shadow-sm">
                <Sparkles size={18} className="text-amber-300 shrink-0" />
                Coming Soon
              </span>
              <span className="text-amber-300 font-black text-base">•</span>
              <span className="text-sm sm:text-base font-extrabold uppercase tracking-[0.16em] text-blue-100">
                {companyName}
              </span>
            </div>
          </div>

          {/* Bold Primary Visible Heading & Module Frame */}
          <div className="space-y-2.5">
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
              Coming Soon
            </h2>
            {moduleName && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/90 px-3.5 py-1.5 shadow-2xs">
                <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                  {moduleName}
                </span>
              </div>
            )}
            <p className="mx-auto max-w-md text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
              This section is currently unavailable for your account. Contact your System Administrator or System Owner for updates.
            </p>
          </div>

          {/* Dashboard Return Action */}
          {showDashboardLink && canSeeNav('dashboard') && (
            <div className="pt-1">
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-xl border-2 border-blue-700 bg-gradient-to-b from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 px-5 py-2.5 text-xs font-extrabold text-white shadow-md hover:shadow-lg active:scale-95 transition"
              >
                <ArrowLeft size={15} strokeWidth={2.5} />
                <span>Back to Dashboard</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

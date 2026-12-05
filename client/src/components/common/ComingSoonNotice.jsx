import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

/**
 * Unified framed "Coming Soon" display with dimlight glow, company profile branding, and right-to-left animation.
 * Used across all restricted routes, denied role privileges, and deactivated modules.
 */
export default function ComingSoonNotice({ moduleName = '', showDashboardLink = true }) {
  const { companyInfo, canSeeNav } = useAuth();
  const [logoFailed, setLogoFailed] = useState(false);

  const companyName = companyInfo?.companyName || 'Sharp Plus';
  const tradeName = companyInfo?.tradeName && companyInfo.tradeName !== companyName ? companyInfo.tradeName : '';
  const logoSrc = !logoFailed && companyInfo?.companyLogo ? companyInfo.companyLogo : '/logo.png';

  return (
    <div className="flex min-h-[68vh] items-center justify-center px-4 py-8 overflow-hidden">
      {/* Outer Illuminated Gradient Frame */}
      <div className="animate-coming-soon-enter w-full max-w-2xl rounded-[28px] p-[1.5px] bg-gradient-to-br from-indigo-400/60 via-amber-300/45 to-sky-400/60 shadow-[0_25px_70px_-15px_rgba(2,6,23,0.75),0_0_52px_-12px_rgba(99,102,241,0.45)]">
        {/* Inner Dimlight Surface */}
        <div className="relative rounded-[26.5px] bg-gradient-to-br from-[#090f21] via-[#101a36] to-[#0a1228] overflow-hidden">
          {/* Ambient Deemlight Halos */}
          <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-52 w-80 rounded-full bg-indigo-500/25 blur-3xl animate-coming-soon-deemlight" />
          <div className="pointer-events-none absolute -bottom-20 -right-12 h-48 w-64 rounded-full bg-amber-400/20 blur-3xl animate-coming-soon-deemlight" />
          <div className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-56 rounded-full bg-sky-400/15 blur-3xl" />

          {/* Top & Bottom Luminous Accent Frame Bars */}
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-500 via-amber-300 to-sky-400" />

          <div className="relative z-10 p-6 sm:p-10 text-center space-y-6">
            {/* Company Profile Logo & Name Frame */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-300/45 bg-white/95 p-2 shadow-[0_0_28px_rgba(251,191,36,0.28)] ring-4 ring-indigo-400/25">
                <img
                  src={logoSrc}
                  alt={companyName}
                  onError={() => setLogoFailed(true)}
                  className="h-full w-full object-contain rounded-xl"
                />
              </div>
              <div className="space-y-0.5">
                <p className="text-sm font-black tracking-widest text-slate-100 uppercase drop-shadow-[0_0_10px_rgba(226,232,240,0.25)]">
                  {companyName}
                </p>
                {tradeName && (
                  <p className="text-[11px] font-bold text-amber-200/90 uppercase tracking-wider">
                    {tradeName}
                  </p>
                )}
              </div>
            </div>

            {/* Right-to-Left Animated Glowing "Coming Soon" Banner with Dimlight Sweep */}
            <div className="relative overflow-hidden rounded-2xl border border-indigo-300/35 bg-slate-950/75 py-3.5 px-4 shadow-[inset_0_0_26px_rgba(79,70,229,0.32),0_0_24px_rgba(99,102,241,0.22)]">
              <div className="pointer-events-none absolute inset-y-0 w-36 bg-gradient-to-r from-transparent via-amber-200/20 to-transparent animate-coming-soon-deem-sweep" />
              <div className="animate-coming-soon-rtl flex items-center gap-10 whitespace-nowrap w-max">
                <span className="inline-flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-[0.24em] text-amber-200 drop-shadow-[0_0_14px_rgba(251,191,36,0.75)]">
                  <Sparkles size={18} className="text-amber-300 shrink-0" />
                  Coming Soon
                </span>
                <span className="text-indigo-300 font-black text-base">•</span>
                <span className="text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-indigo-100 drop-shadow-[0_0_10px_rgba(165,180,252,0.55)]">
                  {companyName}
                </span>
                <span className="text-indigo-300 font-black text-base">•</span>
                <span className="inline-flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-[0.24em] text-amber-200 drop-shadow-[0_0_14px_rgba(251,191,36,0.75)]">
                  <Sparkles size={18} className="text-amber-300 shrink-0" />
                  Coming Soon
                </span>
                <span className="text-indigo-300 font-black text-base">•</span>
                <span className="text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-indigo-100 drop-shadow-[0_0_10px_rgba(165,180,252,0.55)]">
                  {companyName}
                </span>
              </div>
            </div>

            {/* Bold Illuminated Heading & Module Frame */}
            <div className="space-y-3">
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-100 via-white to-indigo-200 bg-clip-text text-transparent drop-shadow-[0_0_22px_rgba(251,191,36,0.35)]">
                Coming Soon
              </h2>
              {moduleName && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300/35 bg-amber-400/10 px-4 py-1.5 shadow-[0_0_18px_rgba(251,191,36,0.14)]">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    {moduleName}
                  </span>
                </div>
              )}
              <p className="mx-auto max-w-md text-xs sm:text-sm font-medium text-slate-300 leading-relaxed">
                Access to this menu is currently restricted by your System Administrator.
              </p>
            </div>

            {/* Dashboard Return Action */}
            {showDashboardLink && canSeeNav('dashboard') && (
              <div className="pt-1">
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-300/40 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_0_22px_rgba(79,70,229,0.45)] active:scale-95 transition"
                >
                  <ArrowLeft size={15} strokeWidth={2.5} />
                  <span>Back to Dashboard</span>
                </Link>
              </div>
            )}
          </div>

          <div className="h-1 w-full bg-gradient-to-r from-sky-400/70 via-amber-300/70 to-indigo-500/70" />
        </div>
      </div>
    </div>
  );
}

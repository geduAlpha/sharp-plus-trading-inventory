import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowLeft, Clock } from 'lucide-react';

/**
 * Attractive framed "Coming Soon" notice with right-to-left sliding animation
 * shown when a section or module is restricted for the current user.
 */
export default function ComingSoonNotice({ showBackToDashboard = false, compact = false }) {
  return (
    <div
      className={`flex items-center justify-center px-4 ${
        compact ? 'py-6' : 'min-h-[60vh] py-10'
      }`}
    >
      <div className="animate-slide-in-right w-full max-w-xl rounded-3xl border-2 border-indigo-300/90 bg-gradient-to-br from-white via-indigo-50/50 to-amber-50/50 p-6 sm:p-8 shadow-xl text-center space-y-5 relative overflow-hidden">
        {/* Top Decorative Accent Frame Strip */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-amber-500" />

        {/* Icon Badge */}
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md ring-4 ring-indigo-100">
          <Sparkles size={30} strokeWidth={2.2} />
        </div>

        {/* Continuous Right-to-Left Animated Banner Track */}
        <div className="rounded-2xl border-2 border-indigo-500 bg-gradient-to-r from-blue-700 via-indigo-600 to-sky-600 py-2.5 shadow-sm overflow-hidden">
          <div className="animate-coming-soon-rtl whitespace-nowrap inline-flex items-center gap-8 text-sm sm:text-base font-black uppercase tracking-widest text-white">
            <span>COMING SOON</span>
            <span className="text-amber-300">✦</span>
            <span>COMING SOON</span>
            <span className="text-amber-300">✦</span>
            <span>COMING SOON</span>
          </div>
        </div>

        {/* Bold Visible Framed Heading */}
        <div className="rounded-2xl border border-indigo-200/80 bg-white/90 px-5 py-4 shadow-2xs space-y-2">
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
            Coming Soon
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed max-w-md mx-auto">
            This section is not currently available for your account. Stay tuned or reach out to your System Administrator when ready.
          </p>
        </div>

        {/* Bottom Status Pill & Optional Back Action */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-amber-900 shadow-2xs">
            <Clock size={14} className="text-amber-600 shrink-0" />
            <span>Status: Coming Soon</span>
          </div>

          {showBackToDashboard && (
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm transition"
            >
              <ArrowLeft size={14} />
              <span>Back to Dashboard</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

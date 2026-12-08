import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  AlertTriangle,
  ShieldAlert,
  CreditCard,
  RefreshCw,
  X,
  Phone,
  Send,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const formatShortDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
};

export default function TrialLicenseNotice() {
  const { user, companyInfo, refreshPermissions, logout } = useAuth();
  const licenseStatus = companyInfo?.licenseStatus || null;
  const companyId = companyInfo?.companyId || user?.company || 'default';
  const isDeveloper = user?.role === 'developer';

  const [modalOpen, setModalOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  const todayKey = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `sharp_plus_trial_notice_${companyId}_${y}-${m}-${day}`;
  }, [companyId]);

  useEffect(() => {
    if (!licenseStatus?.isFreeTrial || licenseStatus?.isExpired || isDeveloper) return;
    if (!licenseStatus.shouldShowPaymentNotice) return;

    try {
      const dismissedToday = localStorage.getItem(todayKey);
      if (!dismissedToday) {
        setModalOpen(true);
      }
    } catch {
      setModalOpen(true);
    }
  }, [licenseStatus?.isFreeTrial, licenseStatus?.isExpired, licenseStatus?.shouldShowPaymentNotice, isDeveloper, todayKey]);

  if (!licenseStatus?.isFreeTrial) return null;

  const {
    trialDays = 5,
    daysLeft = 0,
    currentDay = 1,
    trialExpiresAt,
    shouldShowPaymentNotice,
    isExpired,
  } = licenseStatus;

  const dismissForToday = () => {
    try {
      localStorage.setItem(todayKey, new Date().toISOString());
    } catch {}
    setModalOpen(false);
  };

  const handleCheckActivation = async () => {
    setChecking(true);
    try {
      await refreshPermissions?.(null, companyId !== 'default' ? companyId : null);
    } finally {
      setChecking(false);
    }
  };

  // Full lock screen once the 5-day trial has expired (Developers retain console override)
  if (isExpired && !isDeveloper) {
    return (
      <div className="fixed inset-0 z-[100] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
        <div className="max-w-lg w-full rounded-3xl bg-white border border-rose-200 shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                <ShieldAlert size={26} />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-0.5 rounded-full">
                  Free Trial Ended
                </span>
                <h2 className="text-xl font-black mt-1">
                  {trialDays}-Day Free Trial Expired
                </h2>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4 text-sm text-slate-700">
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-1.5 text-xs">
              <p className="font-bold text-rose-900">
                {companyInfo?.companyName || 'Your Company'} — Payment Required
              </p>
              <p className="text-rose-700">
                Expired on <strong>{formatShortDate(trialExpiresAt)}</strong>. Complete license payment to unlock full access immediately.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <p className="font-black text-slate-900 uppercase tracking-wider text-[11px]">
                Billing &amp; Activation Desk
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="tel:0912627366"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-800 font-bold hover:border-blue-400"
                >
                  <Phone size={13} className="text-blue-600" />
                  <span>0912627366</span>
                </a>
                <a
                  href="https://t.me/+251918592028"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-bold hover:bg-sky-100"
                >
                  <Send size={13} />
                  <span>Telegram Billing</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={handleCheckActivation}
                disabled={checking}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-sm disabled:opacity-60"
              >
                <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                <span>{checking ? 'Checking…' : 'Check Payment Activation'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Persistent Top Free-Trial Countdown Strip */}
      <div
        className={`mb-4 rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs ${
          isExpired
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : shouldShowPaymentNotice
              ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border-amber-300 text-amber-950'
              : 'bg-gradient-to-r from-indigo-50 via-blue-50 to-sky-50 border-indigo-200 text-indigo-950'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`h-7 w-7 rounded-xl flex items-center justify-center shrink-0 ${
              isExpired
                ? 'bg-rose-600 text-white'
                : shouldShowPaymentNotice
                  ? 'bg-amber-500 text-white'
                  : 'bg-indigo-600 text-white'
            }`}
          >
            {shouldShowPaymentNotice || isExpired ? <AlertTriangle size={14} /> : <Clock size={14} />}
          </span>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-black">
              {isExpired
                ? `${trialDays}-Day Free Trial Expired (Developer Preview)`
                : shouldShowPaymentNotice
                  ? `Payment Notice · ${daysLeft} ${daysLeft === 1 ? 'Day' : 'Days'} Left`
                  : `Free Trial · Day ${currentDay} of ${trialDays}`}
            </span>
            <span className="opacity-75 font-semibold">
              {isExpired
                ? `Ended ${formatShortDate(trialExpiresAt)}`
                : `(${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} remaining · Expires ${formatShortDate(trialExpiresAt)})`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition text-[11px] shadow-2xs ${
              shouldShowPaymentNotice || isExpired
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
            }`}
          >
            <CreditCard size={12} />
            <span>{shouldShowPaymentNotice || isExpired ? 'Pay / Upgrade License' : 'Trial Details'}</span>
          </button>
        </div>
      </div>

      {/* Daily Payment Reminder Popup Modal (shows daily during the final 3 days before expiry) */}
      {modalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                shouldShowPaymentNotice || isExpired
                  ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600'
                  : 'bg-gradient-to-r from-indigo-600 to-blue-600'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-white/20 flex items-center justify-center">
                  <CreditCard size={18} />
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                    Free Licensing ({trialDays}-Day Trial)
                  </p>
                  <h3 className="text-base font-black leading-tight">
                    {isExpired
                      ? 'Trial Expired — Payment Due'
                      : shouldShowPaymentNotice
                        ? 'Daily Payment Reminder'
                        : 'Active Trial Status'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissForToday}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                aria-label="Close notice"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              {/* 5-Day Trial Visual Timeline */}
              <div className="space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Day {currentDay} of {trialDays}</span>
                  <span className={shouldShowPaymentNotice ? 'text-rose-600' : 'text-indigo-600'}>
                    {isExpired ? 'Expired' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {Array.from({ length: trialDays }, (_, idx) => {
                    const dayNum = idx + 1;
                    const passed = dayNum < currentDay;
                    const active = dayNum === currentDay && !isExpired;
                    const warningZone = dayNum > trialDays - 3;
                    return (
                      <div
                        key={dayNum}
                        className={`h-2.5 rounded-full transition-all ${
                          isExpired
                            ? 'bg-rose-500'
                            : active
                              ? warningZone
                                ? 'bg-amber-500 ring-2 ring-amber-200'
                                : 'bg-indigo-600 ring-2 ring-indigo-200'
                              : passed
                                ? 'bg-emerald-500'
                                : warningZone
                                  ? 'bg-amber-200'
                                  : 'bg-slate-200'
                        }`}
                        title={`Day ${dayNum}`}
                      />
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                  <span>Day 1</span>
                  <span>Daily Paid Notice (Final 3 Days)</span>
                  <span>Day {trialDays}</span>
                </div>
              </div>

              <div
                className={`rounded-2xl border p-3.5 space-y-1 ${
                  shouldShowPaymentNotice || isExpired
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-indigo-50/70 border-indigo-200 text-indigo-900'
                }`}
              >
                <p className="font-bold">
                  {companyInfo?.companyName || 'Company'} · Ends {formatShortDate(trialExpiresAt)}
                </p>
                <p className="text-[11px] leading-relaxed">
                  {shouldShowPaymentNotice
                    ? `Please complete payment within ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to upgrade from Free Trial to a Paid License.`
                    : `Full system test time is active for ${trialDays} days. Daily payment reminders begin 3 days before expiration.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href="tel:0912627366"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
                >
                  <Phone size={12} className="text-blue-600" />
                  <span>0912627366</span>
                </a>
                <a
                  href="https://t.me/+251918592028"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-bold hover:bg-sky-100"
                >
                  <Send size={12} />
                  <span>Contact Billing</span>
                </a>
                <button
                  type="button"
                  onClick={handleCheckActivation}
                  disabled={checking}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-100 ml-auto"
                >
                  <CheckCircle2 size={12} />
                  <span>{checking ? 'Checking…' : 'Verify Payment'}</span>
                </button>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={dismissForToday}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
                >
                  {shouldShowPaymentNotice ? 'Remind Me Tomorrow' : 'Got It'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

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
  Receipt,
  KeyRound,
  Printer,
  CalendarPlus,
} from 'lucide-react';
import api from '../../api/axios';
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
  const isAdminOrDev = isDeveloper || user?.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [showBillingPanel, setShowBillingPanel] = useState(false);
  const [extDays, setExtDays] = useState(30);
  const [extPlanType, setExtPlanType] = useState('paid');
  const [billAmount, setBillAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Telebirr');
  const [paymentReference, setPaymentReference] = useState('');
  const [verificationCodeInput, setVerificationCodeInput] = useState('');
  const [generatedBill, setGeneratedBill] = useState(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingMsg, setBillingMsg] = useState('');
  const [billingErr, setBillingErr] = useState('');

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
    } catch { }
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

  const targetCompanyId = companyInfo?.companyId || (typeof user?.company === 'object' ? user?.company?._id : user?.company);

  const openPrintLicenseBill = (billObj) => {
    const w = window.open('', '_blank', 'width=720,height=780');
    if (!w) return;
    const bNo = billObj?.billNo || `LIC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
    const prevExp = formatShortDate(billObj?.previousExpiresAt || trialExpiresAt);
    const newExp = billObj?.newExpiresAt ? formatShortDate(billObj.newExpiresAt) : (extDays > 0 ? `+${extDays} Days` : 'Permanent Paid');
    w.document.write(`
      <html><head><title>License Bill ${bNo}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 32px; color: #0f172a; }
        .box { border: 1px solid #cbd5e1; border-radius: 12px; padding: 24px; max-width: 640px; margin: 0 auto; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
        .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
        .code { background: #eef2ff; border: 1px solid #c7d2fe; padding: 10px 14px; border-radius: 8px; margin-top: 14px; font-family: monospace; font-size: 14px; font-weight: bold; color: #3730a3; }
      </style></head><body>
      <div class="box">
        <div class="hdr">
          <div><h2 style="margin:0;">LICENSE RENEWAL BILL</h2><small>Sharp Plus ERP Licensing Desk</small></div>
          <div style="text-align:right;"><strong>${bNo}</strong><br/><small>${new Date().toLocaleDateString()}</small></div>
        </div>
        <div class="row"><span>Customer Company</span><strong>${companyInfo?.companyName || 'Company'}</strong></div>
        <div class="row"><span>TIN Number</span><strong>${companyInfo?.tinNumber || '—'}</strong></div>
        <div class="row"><span>Current / Expired Date</span><strong style="color:#be123c;">${prevExp}</strong></div>
        <div class="row"><span>Extension Plan</span><strong>${billObj?.planLabel || `${extPlanType === 'paid' ? 'Paid License' : 'Trial Extension'} (+${extDays} Days)`}</strong></div>
        <div class="row"><span>New Expiry / Validity</span><strong style="color:#047857;">${newExp}</strong></div>
        <div class="row"><span>Payment Method</span><strong>${billObj?.paymentMethod || paymentMethod}</strong></div>
        <div class="row"><span>Payment Reference</span><strong>${billObj?.paymentReference || paymentReference || 'Pending'}</strong></div>
        <div class="row"><span>Bill Amount</span><strong>ETB ${Number(billObj?.amount ?? billAmount ?? 0).toLocaleString()}</strong></div>
        ${billObj?.verificationCode ? `<div class="code">Verification Code: ${billObj.verificationCode}</div>` : ''}
        <p style="margin-top:18px;font-size:12px;color:#475569;">Billing Desk: 0912627366 · Telegram: @SharpPlusBot</p>
      </div>
      <script>setTimeout(() => window.print(), 250);</script>
      </body></html>
    `);
    w.document.close();
  };

  const handleCreateLicenseBill = async () => {
    if (!targetCompanyId) return setBillingErr('Company ID not found.');
    setBillingLoading(true);
    setBillingErr('');
    setBillingMsg('');
    try {
      const res = await api.post(`/companies/${targetCompanyId}/license-bill`, {
        extensionDays: Number(extDays) || 0,
        licenseType: extPlanType,
        amount: Number(billAmount) || 0,
        paymentMethod,
        paymentReference,
      });
      setGeneratedBill(res.data?.bill || null);
      setBillingMsg(res.data?.message || 'License bill created.');
      if (res.data?.verificationCode) {
        setVerificationCodeInput(res.data.verificationCode);
      }
    } catch (err) {
      setBillingErr(err.response?.data?.message || 'Failed to create license bill.');
    } finally {
      setBillingLoading(false);
    }
  };

  const handleVerifyAndLengthen = async () => {
    if (!targetCompanyId) return setBillingErr('Company ID not found.');
    setBillingLoading(true);
    setBillingErr('');
    setBillingMsg('');
    try {
      const res = await api.post(`/companies/${targetCompanyId}/verify-license`, {
        billNo: generatedBill?.billNo || '',
        verificationCode: verificationCodeInput,
        extensionDays: Number(extDays) || 0,
        licenseType: extPlanType,
        amount: Number(billAmount) || 0,
        paymentMethod,
        paymentReference,
      });
      setBillingMsg(res.data?.message || 'License verified and extended.');
      await refreshPermissions?.(null, targetCompanyId);
    } catch (err) {
      setBillingErr(err.response?.data?.message || 'Verification failed.');
    } finally {
      setBillingLoading(false);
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
                  href="https://t.me/+251912627366"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-bold hover:bg-sky-100"
                >
                  <Send size={13} />
                  <span>Telegram Billing</span>
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
              <div className="flex items-center gap-2">
                {isAdminOrDev && (
                  <button
                    type="button"
                    onClick={() => setShowBillingPanel((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-sm"
                  >
                    <Receipt size={14} />
                    <span>{showBillingPanel ? 'Hide Billing' : 'Bill & Verify Code'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCheckActivation}
                  disabled={checking}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-sm disabled:opacity-60"
                >
                  <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                  <span>{checking ? 'Checking…' : 'Check Activation'}</span>
                </button>
              </div>
            </div>

            {showBillingPanel && isAdminOrDev && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound size={14} className="text-indigo-600" />
                  <span>Create Bill or Enter Verification Code</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={`${extPlanType}:${extDays}`}
                    onChange={(e) => {
                      const [pt, d] = e.target.value.split(':');
                      setExtPlanType(pt);
                      setExtDays(Number(d));
                    }}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="free_trial:5">+5 Days Trial Extension</option>
                    <option value="free_trial:15">+15 Days Trial Extension</option>
                    <option value="free_trial:30">+30 Days Trial Extension</option>
                    <option value="paid:30">Paid · 1 Month (+30d)</option>
                    <option value="paid:90">Paid · 3 Months (+90d)</option>
                    <option value="paid:365">Paid · 1 Year (+365d)</option>
                    <option value="paid:0">Paid Full License (Unlimited)</option>
                  </select>
                  <input
                    type="text"
                    value={verificationCodeInput}
                    onChange={(e) => setVerificationCodeInput(e.target.value.toUpperCase())}
                    placeholder="Verification Code (KEY-...)"
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Payment Ref / Receipt #"
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="number"
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    placeholder="Amount (ETB)"
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                {billingErr && <p className="text-rose-600 font-semibold">{billingErr}</p>}
                {billingMsg && <p className="text-emerald-700 font-semibold">{billingMsg}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCreateLicenseBill}
                    disabled={billingLoading}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    Create Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => openPrintLicenseBill(generatedBill)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1"
                  >
                    <Printer size={12} /> Print Bill
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyAndLengthen}
                    disabled={billingLoading}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold ml-auto"
                  >
                    Verify &amp; Lengthen
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Persistent Top Free-Trial Countdown Strip */}
      <div
        className={`mb-4 rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs ${isExpired
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : shouldShowPaymentNotice
              ? 'bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border-amber-300 text-amber-950'
              : 'bg-gradient-to-r from-indigo-50 via-blue-50 to-sky-50 border-indigo-200 text-indigo-950'
          }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`h-7 w-7 rounded-xl flex items-center justify-center shrink-0 ${isExpired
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition text-[11px] shadow-2xs ${shouldShowPaymentNotice || isExpired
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
              className={`px-5 py-4 text-white flex items-center justify-between ${shouldShowPaymentNotice || isExpired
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
                        className={`h-2.5 rounded-full transition-all ${isExpired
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
                className={`rounded-2xl border p-3.5 space-y-1 ${shouldShowPaymentNotice || isExpired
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
                  href="https://t.me/+251912627366"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 font-bold hover:bg-sky-100"
                >
                  <Send size={12} />
                  <span>Contact Billing</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (isAdminOrDev) {
                      setShowBillingPanel((prev) => !prev);
                      setBillingErr('');
                      setBillingMsg('');
                    } else {
                      handleCheckActivation();
                    }
                  }}
                  disabled={checking}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-100 ml-auto cursor-pointer"
                >
                  <CheckCircle2 size={12} />
                  <span>{checking ? 'Checking…' : (showBillingPanel ? 'Hide Billing' : 'Verify Payment')}</span>
                </button>
              </div>

              {showBillingPanel && isAdminOrDev && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <CalendarPlus size={14} className="text-indigo-600" />
                      License Bill &amp; Extension Verification
                    </span>
                    <span className="text-[10px] font-mono font-bold text-rose-600">
                      {isExpired ? `Expired ${formatShortDate(trialExpiresAt)}` : `Ends ${formatShortDate(trialExpiresAt)}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Extension / License Plan</label>
                      <select
                        value={`${extPlanType}:${extDays}`}
                        onChange={(e) => {
                          const [pt, d] = e.target.value.split(':');
                          setExtPlanType(pt);
                          setExtDays(Number(d));
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="free_trial:5">+5 Days Trial Extension</option>
                        <option value="free_trial:15">+15 Days Trial Extension</option>
                        <option value="free_trial:30">+30 Days Trial Extension</option>
                        <option value="paid:30">Paid · 1 Month (+30 Days)</option>
                        <option value="paid:90">Paid · 3 Months (+90 Days)</option>
                        <option value="paid:365">Paid · 1 Year (+365 Days)</option>
                        <option value="paid:0">Paid Full License (Unlimited)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Bill Amount (ETB)</label>
                      <input
                        type="number"
                        value={billAmount}
                        onChange={(e) => setBillAmount(e.target.value)}
                        placeholder="e.g. 5000"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Payment Method &amp; Ref</label>
                      <div className="flex gap-1">
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px]"
                        >
                          <option value="Telebirr">Telebirr</option>
                          <option value="CBE Birr">CBE</option>
                          <option value="Bank Transfer">Bank</option>
                          <option value="Cash">Cash</option>
                        </select>
                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder="Ref / Txn #"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        {isDeveloper ? 'Verification Code (Optional for Dev)' : 'Developer Verification Code *'}
                      </label>
                      <input
                        type="text"
                        value={verificationCodeInput}
                        onChange={(e) => setVerificationCodeInput(e.target.value.toUpperCase())}
                        placeholder="KEY-XXXX-XXXX"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  {billingErr && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                      {billingErr}
                    </div>
                  )}
                  {billingMsg && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                      {billingMsg}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCreateLicenseBill}
                      disabled={billingLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] disabled:opacity-50"
                    >
                      <Receipt size={12} />
                      <span>{isDeveloper ? 'Create Bill & Key' : 'Create Bill'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintLicenseBill(generatedBill)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px]"
                    >
                      <Printer size={12} />
                      <span>Print Bill</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleVerifyAndLengthen}
                      disabled={billingLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] ml-auto disabled:opacity-50"
                    >
                      <CheckCircle2 size={12} />
                      <span>{isDeveloper ? 'Verify & Lengthen License' : 'Verify & Activate'}</span>
                    </button>
                  </div>
                </div>
              )}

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

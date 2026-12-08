import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff, Phone, ArrowRight, Building2, KeyRound, Smartphone, ShieldCheck, CheckCircle2, Lock, Send, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

/* ─── role quick-fill data ─────────────────────────────────────── */
const ROLES = [
  { label: 'Developer', email: 'developer@company.com' },
  { label: 'Admin', email: 'admin@company.com' },
  { label: 'Manager', email: 'manager@company.com' },
  { label: 'Cashier', email: 'cashier@company.com' },
  { label: 'Store Keeper', email: 'storekeeper@company.com' },
];

/* ─── Starburst / asterisk SVG logo mark ───────────────────────── */
function Starburst() {
  return (
    <svg
      width="64" height="64" viewBox="0 0 64 64"
      fill="none" xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* 3 crossing rounded strokes */}
      <line x1="32" y1="4" x2="32" y2="60" stroke="white" strokeWidth="7" strokeLinecap="round" />
      <line x1="4" y1="32" x2="60" y2="32" stroke="white" strokeWidth="7" strokeLinecap="round" />
      <line x1="10" y1="10" x2="54" y2="54" stroke="white" strokeWidth="7" strokeLinecap="round" />
      <line x1="54" y1="10" x2="10" y2="54" stroke="white" strokeWidth="7" strokeLinecap="round" />
      <line x1="5" y1="20" x2="59" y2="44" stroke="white" strokeWidth="5" strokeLinecap="round" opacity="0.5" />
      <line x1="5" y1="44" x2="59" y2="20" stroke="white" strokeWidth="5" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}

/* ─── Decorative curved SVG lines for left panel ───────────────── */
function CurvedLines() {
  return (
    <svg
      className="absolute inset-0 h-full w-full pointer-events-none"
      viewBox="0 0 600 700" preserveAspectRatio="xMidYMid slice"
      fill="none" xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <ellipse cx="580" cy="80" rx="340" ry="340" stroke="white" strokeWidth="1.2" opacity="0.14" />
      <ellipse cx="580" cy="80" rx="260" ry="260" stroke="white" strokeWidth="1.2" opacity="0.14" />
      <ellipse cx="580" cy="80" rx="180" ry="180" stroke="white" strokeWidth="1.2" opacity="0.14" />
      <ellipse cx="580" cy="80" rx="100" ry="100" stroke="white" strokeWidth="1.2" opacity="0.14" />
    </svg>
  );
}
/* ─── Floating-label input ──────────────────────────────────────── */
const FloatingInput = React.forwardRef(function FloatingInput({
  id, label, type = 'text', value = '', onChange,
  autoComplete, required, hasError, errorMsg,
  suffix, disabled = false,
}, ref) {
  const filled = Boolean(value && String(value).length > 0);
  return (
    <div className="login-field">
      <div
        className={[
          'login-field__wrap',
          hasError ? 'login-field__wrap--error' : '',
          disabled ? 'opacity-60 bg-slate-100 cursor-not-allowed' : '',
        ].join(' ')}
      >
        <input
          ref={ref}
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          placeholder=" "
          aria-describedby={hasError ? `${id}-err` : undefined}
          aria-invalid={hasError || undefined}
          className={`login-field__input ${disabled ? 'cursor-not-allowed text-slate-500' : ''}`}
        />
        <label htmlFor={id} className={['login-field__label', filled ? 'login-field__label--filled' : ''].join(' ')}>
          {label}
        </label>
        {suffix && <span className="login-field__suffix">{suffix}</span>}
      </div>
      {hasError && (
        <p id={`${id}-err`} role="alert" className="login-field__error">
          {errorMsg}
        </p>
      )}
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════
   Login page — First Telegram Bot Verification, Then Username & Password
═══════════════════════════════════════════════════════════════════ */
export default function Login() {
  // ── Step 1: Telegram Bot Verification State ──
  const [step, setStep] = useState('phone'); // 'phone' | 'otp'
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [userId, setUserId] = useState('');
  const [maskedName, setMaskedName] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [resendTimer, setResendTimer] = useState(0);

  // ── Step 2: Username & Password Form State ──
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const { user, login, logout, companyInfo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const otpRefs = [useRef(), useRef(), useRef(), useRef(), useRef(), useRef()];
  const [clockTime, setClockTime] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  );

  useEffect(() => {
    const id = setInterval(() => {
      setClockTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      );
    }, 30000);
    return () => clearInterval(id);
  }, []);

  // Always clear any active session when opening /login so credentials are required fresh
  React.useEffect(() => {
    if (user) {
      logout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Resend countdown ────────────────────────────────────────
  React.useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((r) => r - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  // ── Live Backend Connectivity Monitor ────────────────────────
  const [backendStatus, setBackendStatus] = useState('checking'); // 'online' | 'offline' | 'checking'

  const checkBackendHealth = React.useCallback(async () => {
    try {
      const res = await api.get('/health', { timeout: 4000 });
      if (res.status === 200) {
        setBackendStatus('online');
        return true;
      }
    } catch {
      setBackendStatus('offline');
      return false;
    }
  }, []);

  React.useEffect(() => {
    checkBackendHealth();
    const interval = setInterval(checkBackendHealth, 15000);
    return () => clearInterval(interval);
  }, [checkBackendHealth]);

  // ── Step 2 Submit: Access System with Username & Password ────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!otpToken) {
      setServerError('Telegram Bot verification required. Please complete Step 1 first.');
      return;
    }
    setTouched({ email: true, password: true });
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    setServerError('');
    setLoading(true);
    try {
      await login(cleanEmail, password, otpToken);
      setBackendStatus('online');
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      const serverMsg = err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response.data : null);
      if (serverMsg) {
        setServerError(serverMsg);
      } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        setServerError('Connection timed out. Please check that the backend server is running on port 5000.');
      } else if (err.message === 'Network Error' || !err.response || err.message?.includes('500') || err.message?.includes('ECONNREFUSED')) {
        setBackendStatus('offline');
        setServerError('Backend server is offline on port 5000. Please start it with npm run dev:server.');
      } else {
        setServerError('Invalid username/email or password. Please verify your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  // ── Step 1: Request OTP via Telegram Bot ────────────────────
  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (!phone.trim()) { setOtpError('Please enter your phone number.'); return; }
    setOtpLoading(true); setOtpError('');
    try {
      const res = await api.post('/auth/request-otp', { phone: phone.trim() });
      setBackendStatus('online');
      setUserId(res.data.userId || '');
      setMaskedName(res.data.maskedName || '');
      setOtp('');
      setStep('otp');
      setResendTimer(60);
      setTimeout(() => otpRefs[0]?.current?.focus(), 100);
    } catch (err) {
      const serverMsg = err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response.data : null);
      if (serverMsg) {
        setOtpError(serverMsg);
      } else {
        setOtpError('Failed to send OTP. Ensure phone is registered and @SharpPlusBot is started on Telegram.');
      }
    } finally { setOtpLoading(false); }
  };

  // ── Step 1: Verify OTP from Telegram Bot ────────────────────
  const handleVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    if (otp.length < 6) { setOtpError('Please enter the 6-digit code received from @SharpPlusBot.'); return; }
    setOtpLoading(true); setOtpError('');
    try {
      const res = await api.post('/auth/verify-otp', { userId, otp });
      setBackendStatus('online');
      const verifiedToken = res.data?.otpToken;
      if (!verifiedToken) {
        setOtpError('Verification token was not issued. Please try again.');
        return;
      }
      setOtpToken(verifiedToken);
      // Always require the user to type their own username/email and password in Step 2
      setEmail('');
      setPassword('');
      setTouched({ email: false, password: false });
      setOtp('');
      setServerError('');
      setOtpError('');
      setTimeout(() => emailRef.current?.focus(), 150);
    } catch (err) {
      const msg = err.response?.data?.message || 'Invalid OTP code. Please check @SharpPlusBot and try again.';
      setOtpError(msg);
      otpRefs[0]?.current?.focus();
    } finally { setOtpLoading(false); }
  };

  // Handle OTP digit box input
  const handleOtpKey = (idx, value) => {
    const digits = otp.split('');
    digits[idx] = value.slice(-1);
    const newOtp = digits.join('').slice(0, 6);
    setOtp(newOtp);
    if (value && idx < 5) otpRefs[idx + 1]?.current?.focus();
  };

  return (
    <>
      {/* ── per-page scoped styles ─────────────────────────────── */}
      <style>{`
        /* font */
        .login-root * { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }

        /* ── layout ── */
        .login-root {
          display: grid;
          grid-template-columns: 1.05fr 1fr;
          min-height: 100dvh;
          background: #fff;
        }
        @media (max-width: 900px) {
          .login-root { grid-template-columns: 1fr; }
        }

        /* ── LEFT PANEL ── */
        .login-hero {
          position: relative;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: clamp(2rem, 5vw, 4rem);
          overflow: hidden;
          background: linear-gradient(160deg, #2b4bd0 0%, #1b34a8 55%, #0f2487 100%);
          /* radial glow top-left */
          background-image:
            radial-gradient(ellipse 70% 55% at 0% 0%, #3b5bdb 0%, transparent 65%),
            linear-gradient(160deg, #2b4bd0 0%, #1b34a8 55%, #0f2487 100%);
          box-shadow: 12px 0 40px -10px rgba(15,36,135,.35);
          color: #fff;
        }
        @media (max-width: 900px) {
          .login-hero { padding: 2.5rem 1.75rem 2rem; }
        }

        .login-hero__content {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          margin: auto 0;
          padding: 3rem 0;
          max-width: 34ch;
        }
        @media (max-width: 900px) {
          .login-hero__content { padding: 2rem 0 1.5rem; max-width: 100%; }
        }

        .login-hero__heading {
          font-size: clamp(40px, 5vw, 62px);
          font-weight: 800;
          line-height: 1.05;
          letter-spacing: -0.03em;
          margin: 0;
        }

        .login-hero__wave {
          display: inline-block;
          animation: wave 1s ease-in-out 0.3s 1 both;
          transform-origin: 70% 80%;
        }
        @media (prefers-reduced-motion: reduce) {
          .login-hero__wave { animation: none; }
        }
        @keyframes wave {
          0%   { transform: rotate(0deg); }
          20%  { transform: rotate(-15deg); }
          50%  { transform: rotate(18deg); }
          75%  { transform: rotate(-8deg); }
          100% { transform: rotate(0deg); }
        }

        .login-hero__desc {
          margin: 0;
          font-size: 1rem;
          line-height: 1.65;
          color: #dbe4ff;
          max-width: 40ch;
        }

        .login-hero__footer {
          position: relative;
          z-index: 1;
          font-size: 0.72rem;
          color: rgba(219,228,255,.65);
          border-top: 1px solid rgba(255,255,255,.15);
          padding-top: 1.25rem;
        }

        /* ══════════════════════════════════════════
           RIGHT PANEL — always light, never dark
        ══════════════════════════════════════════ */
        .login-form-panel {
          display: flex;
          flex-direction: column;
          /* soft blue-white gradient background */
          background: linear-gradient(155deg, #f0f4ff 0%, #e8effe 40%, #f5f8ff 100%);
          color-scheme: light;
        }

        .login-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: clamp(1.25rem, 2.5vw, 1.75rem) clamp(1.5rem, 5vw, 3rem);
        }

        .login-wordmark {
          font-size: 1.15rem;
          font-weight: 800;
          letter-spacing: -0.025em;
          line-height: 1;
        }
        .login-wordmark__sharp { color: #0f172a; }
        .login-wordmark__plus  { color: #2563eb; }

        .login-status {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          font-size: 0.72rem;
          color: #475569;
          background: rgba(255,255,255,.75);
          border: 1px solid #dbeafe;
          padding: 0.3rem 0.7rem;
          border-radius: 999px;
          backdrop-filter: blur(4px);
        }
        .login-status__dot {
          width: 7px; height: 7px;
          border-radius: 50%;
          background: #22c55e;
          flex-shrink: 0;
          box-shadow: 0 0 0 2px rgba(34,197,94,.25);
          animation: pulse-dot 2s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .login-status__dot { animation: none; }
        }
        @keyframes pulse-dot {
          0%, 100% { box-shadow: 0 0 0 2px rgba(34,197,94,.25); }
          50%       { box-shadow: 0 0 0 5px rgba(34,197,94,.0); }
        }

        /* centred mobile phone frame */
        .login-form-wrap {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1rem clamp(1rem, 3vw, 2rem);
        }

        /* Smartphone hardware chassis */
        .mobile-phone-frame {
          position: relative;
          width: 100%;
          max-width: 378px;
          padding: 11px;
          border-radius: 46px;
          background: linear-gradient(145deg, #1e293b 0%, #0f172a 45%, #334155 100%);
          box-shadow:
            0 25px 60px -15px rgba(15, 23, 42, 0.38),
            0 12px 28px -8px rgba(37, 99, 235, 0.24),
            0 0 0 1px rgba(148, 163, 184, 0.35),
            inset 0 1px 2px rgba(255, 255, 255, 0.25);
        }
        /* Side hardware power / volume keys */
        .mobile-phone-frame::before {
          content: '';
          position: absolute;
          right: -3px;
          top: 120px;
          width: 3px;
          height: 54px;
          border-radius: 0 3px 3px 0;
          background: linear-gradient(180deg, #475569, #1e293b);
        }
        .mobile-phone-frame::after {
          content: '';
          position: absolute;
          left: -3px;
          top: 105px;
          width: 3px;
          height: 34px;
          border-radius: 3px 0 0 3px;
          background: linear-gradient(180deg, #475569, #1e293b);
          box-shadow: 0 46px 0 #334155;
        }

        /* Inner screen container */
        .login-form-block {
          position: relative;
          width: 100%;
          background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
          border-radius: 36px;
          padding: 0 1.45rem 1.35rem;
          overflow: hidden;
          box-shadow:
            inset 0 0 0 1px rgba(15, 23, 42, 0.08),
            inset 0 4px 12px rgba(37, 99, 235, 0.03);
        }

        /* Top mobile status bar + Dynamic Island */
        .mobile-status-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 6px 14px;
          margin-bottom: 0.45rem;
          position: relative;
        }
        .mobile-status-time {
          font-size: 11px;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: 0.01em;
          font-variant-numeric: tabular-nums;
        }
        .mobile-dynamic-island {
          width: 92px;
          height: 23px;
          border-radius: 999px;
          background: #090d16;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          padding-right: 7px;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
        }
        .mobile-island-lens {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: radial-gradient(circle at 35% 35%, #3b82f6 0%, #1e3a8a 45%, #020617 100%);
          box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.08);
        }
        .mobile-status-icons {
          display: flex;
          align-items: center;
          gap: 5px;
          color: #0f172a;
        }
        .mobile-signal-bars {
          display: flex;
          align-items: flex-end;
          gap: 1.5px;
          height: 9px;
        }
        .mobile-signal-bars span {
          width: 2px;
          border-radius: 1px;
          background: #0f172a;
        }
        .mobile-battery {
          display: flex;
          align-items: center;
          gap: 1px;
        }
        .mobile-battery-body {
          width: 18px;
          height: 9.5px;
          border: 1.4px solid #0f172a;
          border-radius: 3px;
          padding: 1px;
          display: flex;
        }
        .mobile-battery-fill {
          width: 100%;
          height: 100%;
          border-radius: 1px;
          background: #10b981;
        }
        .mobile-battery-cap {
          width: 1.5px;
          height: 4px;
          border-radius: 0 1px 1px 0;
          background: #0f172a;
        }

        /* Bottom iOS-style home indicator */
        .mobile-home-indicator {
          width: 112px;
          height: 4px;
          border-radius: 999px;
          background: #cbd5e1;
          margin: 1.25rem auto 0;
        }

        @media (max-width: 900px) {
          .mobile-phone-frame { max-width: 356px; border-radius: 40px; padding: 9px; }
          .login-form-block { border-radius: 31px; padding: 0 1.2rem 1.2rem; }
        }

        /* top app accent strip inside mobile header */
        .login-form-block::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3.5px;
          background: linear-gradient(90deg, #2563eb, #6366f1, #38bdf8);
        }

        .login-heading {
          font-size: 1.5rem;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: -0.025em;
          margin: 0 0 0.35rem;
        }
        .login-subtext {
          font-size: 0.8rem;
          color: #64748b;
          line-height: 1.55;
          margin: 0 0 1.5rem;
        }

        /* ── floating-label fields ── */
        .login-field { margin-bottom: 1.25rem; }

        .login-field__wrap {
          position: relative;
          background: #f8faff;
          border: 1.5px solid #dbeafe;
          border-radius: 10px;
          transition: border-color .2s, box-shadow .2s, background .2s;
        }
        .login-field__wrap:focus-within {
          border-color: #2563eb;
          background: #fff;
          box-shadow: 0 0 0 3px rgba(37,99,235,.1);
        }
        .login-field__wrap--error {
          border-color: #dc2626 !important;
          box-shadow: 0 0 0 3px rgba(220,38,38,.08) !important;
        }

        .login-field__input {
          display: block;
          width: 100%;
          padding: 1.45rem 2.5rem 0.5rem 0.9rem;
          background: transparent;
          border: none;
          outline: none;
          font-size: 0.875rem;
          color: #0f172a;
          font-family: inherit;
          border-radius: 10px;
        }
        .login-field__input:-webkit-autofill {
          -webkit-box-shadow: 0 0 0 100px #f8faff inset;
          -webkit-text-fill-color: #0f172a;
        }

        .login-field__label {
          position: absolute;
          left: 0.9rem;
          top: 50%;
          transform: translateY(-50%);
          font-size: 0.875rem;
          color: #64748b;
          pointer-events: none;
          transition: top .18s, font-size .18s, color .18s, transform .18s;
        }
        .login-field__input:focus + .login-field__label,
        .login-field__input:not(:placeholder-shown) + .login-field__label,
        .login-field__label--filled {
          top: 0.5rem;
          transform: translateY(0);
          font-size: 0.68rem;
          color: #2563eb;
          font-weight: 700;
          letter-spacing: .02em;
        }
        .login-field__wrap--error .login-field__input:focus + .login-field__label,
        .login-field__wrap--error .login-field__input:not(:placeholder-shown) + .login-field__label,
        .login-field__wrap--error .login-field__label--filled { color: #dc2626; }

        .login-field__suffix {
          position: absolute;
          right: 0.7rem;
          top: 50%;
          transform: translateY(-50%);
          display: flex;
          align-items: center;
        }
        .login-field__suffix button {
          background: none;
          border: none;
          cursor: pointer;
          padding: 0.3rem;
          color: #94a3b8;
          display: flex;
          align-items: center;
          border-radius: 6px;
          transition: color .15s;
        }
        .login-field__suffix button:hover { color: #2563eb; }
        .login-field__suffix button:focus-visible {
          outline: 2px solid #2563eb;
          outline-offset: 2px;
        }

        .login-field__error {
          margin: 0.3rem 0 0 0.15rem;
          font-size: 0.7rem;
          color: #dc2626;
        }

        /* ── banners ── */
        .login-server-error {
          display: flex;
          align-items: flex-start;
          gap: 0.5rem;
          background: #fef2f2;
          border: 1px solid #fecaca;
          border-radius: 10px;
          padding: 0.65rem 0.85rem;
          font-size: 0.78rem;
          color: #dc2626;
          margin-bottom: 1.2rem;
        }
        .login-timeout-banner {
          background: #fffbeb;
          border: 1px solid #fde68a;
          border-radius: 10px;
          padding: 0.65rem 0.85rem;
          font-size: 0.78rem;
          color: #92400e;
          margin-bottom: 1.2rem;
        }

        /* ── primary button ── */
        .login-btn-primary {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          width: 100%;
          height: 50px;
          background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
          color: #fff;
          font-size: 0.9rem;
          font-weight: 700;
          font-family: inherit;
          border: none;
          border-radius: 10px;
          cursor: pointer;
          transition: opacity .18s, transform .1s, box-shadow .18s;
          box-shadow: 0 4px 14px rgba(37,99,235,.4), 0 1px 3px rgba(37,99,235,.3);
          margin-top: 0.5rem;
          letter-spacing: .01em;
        }
        .login-btn-primary:hover:not(:disabled) {
          opacity: .92;
          box-shadow: 0 6px 20px rgba(37,99,235,.45), 0 2px 6px rgba(37,99,235,.3);
          transform: translateY(-1px);
        }
        .login-btn-primary:active:not(:disabled) { transform: scale(.988) translateY(0); }
        .login-btn-primary:disabled { opacity: .6; cursor: not-allowed; }
        .login-btn-primary:focus-visible {
          outline: 3px solid #93c5fd;
          outline-offset: 2px;
        }

        .login-spinner {
          width: 18px; height: 18px;
          border: 2.5px solid rgba(255,255,255,.35);
          border-top-color: #fff;
          border-radius: 50%;
          animation: spin .7s linear infinite;
          flex-shrink: 0;
        }
        @media (prefers-reduced-motion: reduce) {
          .login-spinner { animation: none; border-top-color: rgba(255,255,255,.6); }
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* ── divider ── */
        .login-divider {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin: 1.4rem 0 0.9rem;
          color: #94a3b8;
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: .08em;
        }
        .login-divider::before,
        .login-divider::after {
          content: '';
          flex: 1;
          height: 1px;
          background: #e2e8f0;
        }

        /* ── role switcher ── */
        .login-roles {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(70px, 1fr));
          gap: 0.45rem;
        }
        .login-role-btn {
          padding: 0.5rem 0.25rem;
          background: #fff;
          border: 1.5px solid #dbeafe;
          border-radius: 8px;
          font-size: 0.75rem;
          font-weight: 600;
          color: #334155;
          font-family: inherit;
          cursor: pointer;
          transition: border-color .15s, background .15s, color .15s, box-shadow .15s;
          text-align: center;
          white-space: nowrap;
        }
        .login-role-btn:hover {
          border-color: #2563eb;
          color: #2563eb;
          background: #eff6ff;
          box-shadow: 0 2px 8px rgba(37,99,235,.12);
        }
        .login-role-btn:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
        .login-role-btn--active {
          border-color: #2563eb !important;
          background: #eff6ff !important;
          color: #2563eb !important;
          box-shadow: 0 2px 8px rgba(37,99,235,.15) !important;
        }

        /* ── OTP steps ── */
        .otp-step { animation: fadeIn .25s ease; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

        .otp-step__title {
          font-size: 1.4rem; font-weight: 800; color: #0f172a;
          letter-spacing: -.025em; margin: 0 0 .3rem;
        }
        .otp-step__sub {
          font-size: .8rem; color: #64748b; line-height: 1.5; margin: 0 0 1.6rem;
        }
        .otp-boxes {
          display: flex; gap: .4rem; justify-content: center; margin: 1.25rem 0;
        }
        .otp-box {
          width: 41px; height: 48px;
          border: 2px solid #dbeafe; border-radius: 12px;
          background: #f8faff; font-size: 1.25rem; font-weight: 800;
          color: #0f172a; text-align: center;
          outline: none; transition: border-color .18s, box-shadow .18s;
          font-family: inherit;
        }
        .otp-box:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); background: #fff; }
        .otp-resend {
          text-align: center; font-size: .76rem; color: #64748b; margin-top: .5rem;
        }
        .otp-resend button {
          color: #2563eb; font-weight: 700; background: none; border: none;
          cursor: pointer; font-family: inherit; font-size: .76rem;
        }
        .otp-resend button:disabled { color: #94a3b8; cursor: default; }
        .otp-verified-badge {
          display: inline-flex; align-items: center; gap: .4rem;
          background: #f0fdf4; border: 1px solid #bbf7d0;
          color: #166534; border-radius: 999px; padding: .25rem .75rem;
          font-size: .72rem; font-weight: 700; margin-bottom: 1.2rem;
        }
        .phone-input-wrap {
          display: flex; align-items: center; gap: .5rem;
          background: #f8faff; border: 1.5px solid #dbeafe;
          border-radius: 10px; transition: border-color .2s, box-shadow .2s;
          padding: 0 .9rem;
        }
        .phone-input-wrap:focus-within {
          border-color: #2563eb; background: #fff;
          box-shadow: 0 0 0 3px rgba(37,99,235,.1);
        }
        .phone-input-wrap input {
          flex: 1; border: none; outline: none; background: transparent;
          font-size: .875rem; color: #0f172a; padding: 1.1rem 0;
          font-family: inherit;
        }

        /* ── forgot password ── */
        .login-forgot {
          margin-top: 1rem;
          text-align: center;
          font-size: 0.77rem;
          color: #64748b;
        }
        .login-forgot span {
          color: #2563eb;
          font-weight: 700;
          cursor: pointer;
          text-decoration: none;
        }
        .login-forgot span:hover { text-decoration: underline; }

        /* ── right panel footer ── */
        .login-footer {
          padding: 0.9rem clamp(1.5rem, 5vw, 3rem) 1.25rem;
          border-top: 1px solid rgba(219,234,254,.7);
          font-size: 0.71rem;
          color: #64748b;
          background: rgba(255,255,255,.5);
        }
        .login-footer__top {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.4rem 0.9rem;
          margin-bottom: 0.5rem;
        }
        .login-footer__name { font-weight: 700; color: #0f172a; }
        .login-footer__pills { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
        .login-pill {
          display: inline-flex;
          align-items: center;
          gap: 0.25rem;
          padding: 0.18rem 0.55rem;
          border-radius: 999px;
          font-size: 0.67rem;
          font-weight: 700;
          text-decoration: none;
          transition: filter .15s;
        }
        .login-pill:hover { filter: brightness(.92); }
        .login-pill--tg { background: #e0f2fe; color: #0369a1; }
        .login-pill--wa { background: #dcfce7; color: #166534; }
        .login-footer__phone { font-variant-numeric: tabular-nums; color: #0f172a; font-weight: 600; font-size: 0.73rem; }
        .login-footer__bottom {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 0.35rem;
        }
        .login-footer__support {
          color: #2563eb;
          font-weight: 700;
          cursor: pointer;
          text-decoration: none;
          font-size: 0.71rem;
        }
        .login-footer__support:hover { text-decoration: underline; }
        .login-footer__auth { font-size: 0.68rem; color: #94a3b8; font-weight: 600; }

        /* ── dark mode: keep the right panel always light ──────── */
        @media (prefers-color-scheme: dark) {
          /* force light on every element inside the right panel */
          .login-form-panel,
          .login-form-panel * {
            color-scheme: light;
          }
          /* panel background stays the same light blue gradient */
          .login-form-panel {
            background: linear-gradient(155deg, #f0f4ff 0%, #e8effe 40%, #f5f8ff 100%);
          }
        }
      `}</style>

      <div className="login-root notranslate">

        {/* ════════════════════ LEFT — HERO ════════════════════ */}
        <section className="login-hero" aria-label="Application branding">
          <CurvedLines />

          {/* logo */}
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div className="h-16 w-16 rounded-2xl bg-white p-2 shadow-2xl ring-2 ring-white/30 flex items-center justify-center overflow-hidden">
              {companyInfo?.companyLogo ? (
                <img src={companyInfo.companyLogo} alt={companyInfo.companyName} className="h-full w-full object-contain" />
              ) : (
                <img src="/logo.png" alt={companyInfo?.companyName || "Sharp Plus"} className="h-full w-full object-contain" />
              )}
            </div>
          </div>

          {/* headline + body */}
          <div className="login-hero__content">
            <h1 className="login-hero__heading">
              Hello<br />
              {companyInfo?.companyName || 'Sharp Plus'}!&nbsp;
              <span className="login-hero__wave" role="img" aria-label="waving hand">👋</span>
            </h1>
            <p className="login-hero__desc">
              Run every store and branch from one desk. Receive goods, cost recipes,
              approve vouchers and balance the stock ledger without the paperwork.
            </p>
          </div>

          {/* left footer */}
          <footer className="login-hero__footer">
            © 2026 {companyInfo?.companyName || 'Sharp Plus Trading'}. All rights reserved.
          </footer>
        </section>

        {/* ════════════════════ RIGHT — FORM ════════════════════ */}
        <main className="login-form-panel">

          {/* top bar */}
          <div className="login-topbar flex items-center justify-between gap-2">
            <span className="login-wordmark font-black text-slate-900 truncate" aria-label={companyInfo?.companyName || "Sharp Plus"}>
              {companyInfo?.companyName || "Sharp Plus"}
            </span>
            <div className="flex items-center gap-2 sm:gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition border border-indigo-200 shadow-sm"
              >
                <Building2 size={13} className="text-indigo-600" />
                <span>Register Company</span>
                <ArrowRight size={13} />
              </Link>
              {backendStatus === 'online' ? (
                <div className="login-status hidden sm:flex" aria-live="polite">
                  <span className="login-status__dot" aria-hidden="true" />
                  System online
                </div>
              ) : backendStatus === 'offline' ? (
                <div className="login-status hidden sm:flex border-rose-200 bg-rose-50/90 text-rose-700 font-semibold" aria-live="polite">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
                  <span>Backend offline (Port 5000)</span>
                  <button
                    type="button"
                    onClick={checkBackendHealth}
                    className="ml-1 text-[11px] font-bold underline text-rose-800 hover:text-rose-950 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="login-status hidden sm:flex border-amber-200 bg-amber-50/90 text-amber-700 font-semibold" aria-live="polite">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
                  <span>Connecting…</span>
                </div>
              )}
            </div>
          </div>

          {/* centred mobile frame interface */}
          <div className="login-form-wrap">
            <div className="mobile-phone-frame">
              <div className="login-form-block">
                {/* Mobile Status Bar & Dynamic Island */}
                <div className="mobile-status-bar" aria-hidden="true">
                  <span className="mobile-status-time">{clockTime}</span>
                  <div className="mobile-dynamic-island">
                    <span className="mobile-island-lens" />
                  </div>
                  <div className="mobile-status-icons">
                    <div className="mobile-signal-bars">
                      <span style={{ height: '3.5px' }} />
                      <span style={{ height: '5.5px' }} />
                      <span style={{ height: '7.5px' }} />
                      <span style={{ height: '9px' }} />
                    </div>
                    <div className="mobile-battery">
                      <div className="mobile-battery-body">
                        <div className="mobile-battery-fill" />
                      </div>
                      <div className="mobile-battery-cap" />
                    </div>
                  </div>
                </div>

                {/* Heading & Step Pill */}
                <div className="mb-4 pt-1">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-blue-50 text-blue-700 border border-blue-200/80">
                        {otpToken ? 'Step 2 of 2' : 'Step 1 of 2'}
                      </span>
                      <span className="text-[11px] text-slate-400 font-semibold">
                        {otpToken ? 'Account Credentials' : 'Identity Verification'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1" aria-hidden="true">
                      <span className={`h-1.5 rounded-full transition-all ${!otpToken ? 'w-4 bg-blue-600' : 'w-1.5 bg-emerald-500'}`} />
                      <span className={`h-1.5 rounded-full transition-all ${otpToken ? 'w-4 bg-blue-600' : 'w-1.5 bg-slate-200'}`} />
                    </div>
                  </div>
                  <h2 className="text-xl font-black text-slate-900 tracking-tight">
                    {otpToken ? 'Sign In' : 'Verification'}
                  </h2>
                </div>

              {/* Session timeout notice */}
              {location.state?.sessionExpired && !serverError && (
                <div className="login-timeout-banner" role="alert">
                  <strong>Session timeout —</strong> You were automatically signed out after{' '}
                  {location.state?.timeoutMinutes || 2} minutes of inactivity. Please sign in again.
                </div>
              )}

              {/* Server error */}
              {serverError && (
                <div className="login-server-error" role="alert">
                  <span aria-hidden="true">⚠</span>
                  <span>{serverError}</span>
                </div>
              )}

              {!otpToken ? (
                /* ── STEP 1: First verify by Telegram Bot ── */
                <div className="space-y-4">
                  {step === 'phone' ? (
                    <form onSubmit={handleRequestOtp} className="space-y-4">
                      {/* Telegram Bot Service Card (Clean Framing UI) */}
                      <div className="rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50/80 via-indigo-50/40 to-blue-50/80 p-3.5 flex items-center justify-between gap-3 shadow-2xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shadow-blue-500/25 shrink-0">
                            <Send size={15} className="-ml-0.5 mt-0.5" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-900 block truncate">Telegram Bot Service</span>
                            <span className="text-[11px] text-slate-500 block truncate">Instant 6-digit verification code</span>
                          </div>
                        </div>
                        <a
                          href="https://t.me/SharpPlusBot"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-xl bg-white text-blue-600 border border-blue-200 hover:bg-blue-50 text-[11px] font-bold shadow-2xs flex items-center gap-1 transition shrink-0"
                          title="Open @SharpPlusBot in Telegram"
                        >
                          <span>@SharpPlusBot</span>
                          <ArrowRight size={11} />
                        </a>
                      </div>

                      {otpError && (
                        <div className="login-server-error" role="alert">
                          <span aria-hidden="true">⚠</span>
                          <span>{otpError}</span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 block">Phone Number</label>
                        <div className="phone-input-wrap">
                          <Phone size={16} style={{ color: '#94a3b8', flexShrink: 0 }} />
                          <input
                            type="tel"
                            value={phone}
                            onChange={(e) => { setPhone(e.target.value); setOtpError(''); }}
                            placeholder="09XXXXXXXX"
                            autoComplete="off"
                            required
                            autoFocus
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={otpLoading}
                        className="login-btn-primary"
                      >
                        {otpLoading ? (
                          <><span className="login-spinner" aria-hidden="true" />Sending Code…</>
                        ) : (
                          <span className="flex items-center justify-center gap-2">
                            <span>Send Verification Code</span>
                            <ArrowRight size={15} />
                          </span>
                        )}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      {/* Code Sent Info Card */}
                      <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3.5 flex items-center justify-between gap-2 shadow-2xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                          <span className="text-xs font-bold text-slate-900 truncate">Code sent via @SharpPlusBot</span>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-blue-700 bg-white border border-blue-200 px-2 py-0.5 rounded-lg shadow-2xs shrink-0">{phone}</span>
                      </div>

                      {otpError && (
                        <div className="login-server-error" role="alert">
                          <span aria-hidden="true">⚠</span>
                          <span>{otpError}</span>
                        </div>
                      )}

                      <div className="otp-boxes my-3">
                        {[0, 1, 2, 3, 4, 5].map((idx) => (
                          <input
                            key={idx}
                            ref={otpRefs[idx]}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={otp[idx] || ''}
                            onChange={(e) => handleOtpKey(idx, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Backspace' && !otp[idx] && idx > 0) {
                                otpRefs[idx - 1]?.current?.focus();
                              }
                            }}
                            onPaste={(e) => {
                              const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                              if (text) {
                                setOtp(text);
                                setTimeout(() => otpRefs[Math.min(text.length, 5)]?.current?.focus(), 0);
                              }
                              e.preventDefault();
                            }}
                            className="otp-box"
                            autoFocus={idx === 0}
                            aria-label={`OTP digit ${idx + 1}`}
                          />
                        ))}
                      </div>

                      <button
                        type="submit"
                        disabled={otpLoading || otp.length < 6}
                        className="login-btn-primary"
                      >
                        {otpLoading ? (
                          <><span className="login-spinner" aria-hidden="true" />Verifying code…</>
                        ) : (
                          <span className="flex items-center justify-center gap-1.5">
                            <span>Verify Code &amp; Continue</span>
                            <ArrowRight size={16} />
                          </span>
                        )}
                      </button>

                      <div className="otp-resend flex items-center justify-between text-xs pt-1">
                        {resendTimer > 0 ? (
                          <span className="text-slate-400">Resend in {resendTimer}s</span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleRequestOtp}
                            className="text-blue-600 font-bold hover:underline"
                          >
                            Resend Telegram Code
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => { setStep('phone'); setOtp(''); setOtpError(''); }}
                          className="text-slate-500 hover:text-slate-800 underline"
                        >
                          Change phone
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                /* ── STEP 2: Then type username and password to access the system ── */
                <form onSubmit={handleSubmit} noValidate>
                  <div className="mb-4 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs shadow-2xs">
                    <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                      <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                      <span>Bot Verified: {phone || 'Authorized Session'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => { setOtpToken(''); setStep('phone'); setOtp(''); setOtpError(''); }}
                      className="text-[11px] text-slate-500 hover:text-slate-800 underline font-semibold"
                    >
                      Re-verify
                    </button>
                  </div>

                  <FloatingInput
                    ref={emailRef}
                    id="login-email"
                    label="Username / Email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="off"
                    required
                    hasError={touched.email && !email.trim()}
                    errorMsg="Enter your username or email."
                  />

                  <FloatingInput
                    ref={passwordRef}
                    id="login-password"
                    label="Password"
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    hasError={touched.password && !password}
                    errorMsg="Enter your password."
                    suffix={
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                      >
                        {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    }
                  />

                  <button
                    id="login-submit"
                    type="submit"
                    disabled={loading}
                    className="login-btn-primary"
                    aria-busy={loading}
                  >
                    {loading ? (
                      <><span className="login-spinner" aria-hidden="true" />Accessing system…</>
                    ) : (
                      <span className="flex items-center justify-center gap-1.5">
                        <span>Sign In to System</span>
                        <ArrowRight size={16} />
                      </span>
                    )}
                  </button>
                </form>
              )}

                {/* Bottom Home Gesture Bar */}
                <div className="mobile-home-indicator" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* right panel footer */}
          <footer className="login-footer">
            <div className="login-footer__top">
              <span>Developed &amp; powered by <span className="login-footer__name">M*GH 1 Batch</span></span>
              <div className="login-footer__pills">
                <a
                  href="https://t.me/+251918592028"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="login-pill login-pill--tg"
                >
                  Telegram
                </a>
                <a
                  href="https://wa.me/251912627366"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="login-pill login-pill--wa"
                >
                  WhatsApp
                </a>
                <a href="tel:0912627366" className="login-footer__phone">0912627366</a>
              </div>
            </div>
            <div className="login-footer__bottom">
              <a
                href={`mailto:${companyInfo?.systemEmail || 'support@Sharp Plus.com'}`}
                className="login-footer__support"
              >
                Contact support
              </a>
              <span className="login-footer__auth">Authorized access only</span>
            </div>
          </footer>

        </main>
      </div>
    </>
  );
}

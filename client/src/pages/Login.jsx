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

/* ─── 3D Concentric Cone Rings Artwork (smooth studio render matching reference image) ─── */
function ConcentricConeArt() {
  const rings = Array.from({ length: 24 }, (_, idx) => {
    const t = idx / 23; // 0 (base) -> 1 (apex)
    const rx = 188 * (1 - t * 0.96);
    const ry = Math.max(2.2, 40 * (1 - t * 0.94));
    const cy = 418 - idx * 13.8;
    const strokeW = Math.max(2.5, 13.5 - t * 10);
    return { rx, ry, cy, strokeW, idx };
  });

  return (
    <svg
      className="w-full h-full object-contain drop-shadow-[0_26px_42px_rgba(14,10,24,0.52)]"
      viewBox="0 0 440 480"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="cone-floor" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#d29a7c" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#857098" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2e2640" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ring-metal" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#b99c8c" />
          <stop offset="28%" stopColor="#a7adb9" />
          <stop offset="62%" stopColor="#6c7280" />
          <stop offset="100%" stopColor="#8d96c8" />
        </linearGradient>
        <linearGradient id="ring-highlight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#334155" stopOpacity="0.18" />
        </linearGradient>
      </defs>
      <ellipse cx="220" cy="430" rx="205" ry="44" fill="url(#cone-floor)" />
      {rings.map(({ rx, ry, cy, strokeW, idx }) => (
        <g key={idx}>
          <ellipse
            cx="220"
            cy={cy + 2.5}
            rx={rx}
            ry={ry}
            stroke="rgba(16, 13, 24, 0.34)"
            strokeWidth={strokeW}
          />
          <ellipse
            cx="220"
            cy={cy}
            rx={rx}
            ry={ry}
            stroke="url(#ring-metal)"
            strokeWidth={strokeW}
          />
          <ellipse
            cx="220"
            cy={cy - strokeW * 0.14}
            rx={Math.max(1.5, rx - 0.8)}
            ry={Math.max(1.2, ry - 0.8)}
            stroke="url(#ring-highlight)"
            strokeWidth={Math.max(1, strokeW * 0.24)}
          />
        </g>
      ))}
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
          disabled ? 'opacity-60 cursor-not-allowed' : '',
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
   Login page — Step 1: Company TIN Verification
                Step 2: Telegram Bot Phone Verification
                Step 3: Username & Password
═══════════════════════════════════════════════════════════════════ */
export default function Login() {
  // ── Step 1: Company TIN Verification State ──
  const [step, setStep] = useState('tin'); // 'tin' | 'phone' | 'otp'
  const [tinNumber, setTinNumber] = useState('');
  const [tinToken, setTinToken] = useState('');
  const [verifiedCompany, setVerifiedCompany] = useState(null);
  const [tinLoading, setTinLoading] = useState(false);
  const [tinError, setTinError] = useState('');
  const tinAdvanceTimerRef = useRef(null);

  // ── Step 2: Telegram Bot Verification State ──
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [userId, setUserId] = useState('');
  const [maskedName, setMaskedName] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [resendTimer, setResendTimer] = useState(0);

  // ── Step 3: Username & Password Form State ──
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const { user, login, logout, companyInfo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const otpRefs = [useRef(), useRef(), useRef(), useRef(), useRef(), useRef()];

  useEffect(() => {
    return () => {
      if (tinAdvanceTimerRef.current) clearTimeout(tinAdvanceTimerRef.current);
    };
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

  // ── Step 1: Verify Company by TIN (10-digit or XXXXXXXXX-XX) ──
  const isValidTinFormat = (val) => /^(\d{10}|\d{9}-\d{2}|\d{11})$/.test(String(val || '').trim());

  const handleVerifyTin = async (e) => {
    if (e) e.preventDefault();
    const cleaned = String(tinNumber || '').replace(/[^\d-]/g, '').trim();
    if (!isValidTinFormat(cleaned)) {
      setTinError('Company TIN must be 10 digits (e.g. 0000009876) or formatted like 000000000-01.');
      return;
    }
    if (tinAdvanceTimerRef.current) clearTimeout(tinAdvanceTimerRef.current);
    setTinLoading(true);
    setTinError('');
    setVerifiedCompany(null);
    setTinToken('');
    try {
      const res = await api.post('/auth/verify-tin', { tinNumber: cleaned });
      setBackendStatus('online');
      setVerifiedCompany(res.data?.company || null);
      setTinToken(res.data?.tinToken || '');
      tinAdvanceTimerRef.current = setTimeout(() => {
        setStep('phone');
        setTimeout(() => phoneRef.current?.focus(), 80);
      }, 900);
    } catch (err) {
      const serverMsg = err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response.data : null);
      if (serverMsg) {
        setTinError(serverMsg);
      } else if (err.message === 'Network Error' || !err.response) {
        setBackendStatus('offline');
        setTinError('Backend server is offline on port 5000. Please start it with npm run dev:server.');
      } else {
        setTinError('Could not verify Company TIN. Please check the 10-digit TIN number.');
      }
    } finally {
      setTinLoading(false);
    }
  };

  // ── Step 2: Request OTP via Telegram Bot ────────────────────
  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    const digits = String(phone || '').replace(/\D/g, '');
    if (!/^\d{10}$/.test(digits)) {
      setOtpError('Verification ID / Phone number must be exactly 10 digits (e.g. 09XXXXXXXX).');
      return;
    }
    setOtpLoading(true); setOtpError('');
    try {
      const res = await api.post('/auth/request-otp', {
        phone: digits,
        tinNumber: verifiedCompany?.tinNumber || tinNumber,
        companyId: verifiedCompany?._id || null,
        tinToken,
      });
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

        /* ── outer midnight-indigo layered showcase canvas (matching exact colors of image) ── */
        .login-root {
          position: relative;
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: clamp(0.85rem, 2.5vw, 2rem);
          overflow: hidden;
          background-color: #1c1635;
          background-image:
            radial-gradient(ellipse 60% 50% at 15% 18%, rgba(103, 98, 224, 0.24) 0%, transparent 65%),
            radial-gradient(ellipse 55% 55% at 88% 82%, rgba(206, 146, 134, 0.2) 0%, transparent 65%),
            radial-gradient(ellipse 50% 50% at 12% 85%, rgba(86, 146, 173, 0.22) 0%, transparent 65%),
            linear-gradient(135deg, #211a3e 0%, #191430 50%, #241b40 100%);
        }

        /* Subtle tilted ambient background frames from the reference image */
        .login-ambient-card {
          position: absolute;
          border-radius: 26px;
          border: 2px solid rgba(255, 255, 255, 0.16);
          pointer-events: none;
          z-index: 0;
        }
        .login-ambient-card--tl {
          width: 340px; height: 320px; top: -65px; left: -55px;
          transform: rotate(-28deg);
          background: linear-gradient(145deg, rgba(130, 128, 165, 0.28), rgba(62, 58, 92, 0.45));
        }
        .login-ambient-card--bl {
          width: 380px; height: 380px; bottom: -120px; left: -75px;
          transform: rotate(-28deg);
          background: radial-gradient(circle at 45% 40%, rgba(196, 134, 108, 0.35), rgba(74, 138, 162, 0.35), rgba(32, 34, 52, 0.72));
        }
        .login-ambient-card--tr {
          width: 390px; height: 420px; top: -110px; right: -55px;
          transform: rotate(-28deg);
          background: linear-gradient(160deg, rgba(30, 32, 46, 0.75), rgba(45, 42, 72, 0.65));
        }
        .login-ambient-card--br {
          width: 340px; height: 340px; bottom: -110px; right: -45px;
          transform: rotate(-28deg);
          background: linear-gradient(155deg, rgba(212, 168, 168, 0.24), rgba(112, 92, 146, 0.32));
        }

        .login-showcase-shell {
          position: relative;
          z-index: 1;
          width: 100%;
          max-width: 1020px;
          min-height: 605px;
          display: grid;
          grid-template-columns: 0.96fr 1.04fr;
          background: #1b1d24;
          border-radius: 26px;
          border: 3px solid rgba(255, 255, 255, 0.95);
          box-shadow:
            0 35px 75px -15px rgba(7, 5, 18, 0.78),
            0 0 0 1px rgba(139, 92, 246, 0.16);
          overflow: hidden;
          padding: 0.85rem;
          gap: 0.75rem;
        }
        .login-showcase-notch {
          position: absolute;
          top: 0;
          left: 50%;
          transform: translateX(-50%);
          width: 96px;
          height: 11px;
          background: rgba(255, 255, 255, 0.96);
          border-radius: 0 0 9px 9px;
          z-index: 10;
          pointer-events: none;
        }
        @media (max-width: 900px) {
          .login-showcase-shell {
            grid-template-columns: 1fr;
            min-height: auto;
            max-width: 450px;
            border-radius: 24px;
            padding: 0.75rem;
          }
          .login-showcase-notch { width: 72px; height: 9px; }
        }

        /* ── LEFT FORM PANEL (#1b1d24 matte dark charcoal surface) ── */
        .login-form-panel {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: #1b1d24;
          padding: clamp(1rem, 2.2vw, 1.65rem) clamp(1rem, 2.8vw, 2.15rem);
          color: #f8fafc;
          color-scheme: dark;
        }

        .login-topbar {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          gap: 0.65rem;
          padding-top: 0.35rem;
        }

        .login-wordmark {
          font-size: clamp(1.65rem, 2.75vw, 2.15rem);
          font-weight: 900;
          letter-spacing: -0.03em;
          line-height: 1.15;
          color: #ffffff;
          margin: 0;
          text-align: center;
        }

        .login-form-heading {
          font-size: clamp(1.55rem, 2.3vw, 1.95rem);
          font-weight: 900;
          letter-spacing: -0.025em;
          line-height: 1.2;
          color: #ffffff;
          margin: 0;
        }

        .login-status {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          font-size: 0.7rem;
          color: #cbd5e1;
          background: #252834;
          border: 1px solid #35394a;
          padding: 0.28rem 0.65rem;
          border-radius: 999px;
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

        /* Left-aligned clean form wrapper matching mockup */
        .login-form-wrap {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1.5rem 0;
        }
        .login-form-block {
          width: 100%;
          max-width: 345px;
        }

        /* ── RIGHT VISUAL ARTWORK PANEL (matching exact warm amber-plum-periwinkle gradient + step varies) ── */
        .login-visual-card {
          position: relative;
          border-radius: 18px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 1.25rem 1.45rem;
          background-color: #362d3d;
          background-image:
            radial-gradient(ellipse 85% 75% at 10% 80%, rgba(186, 118, 86, 0.78) 0%, transparent 62%),
            radial-gradient(ellipse 80% 72% at 95% 32%, rgba(98, 94, 226, 0.82) 0%, transparent 64%),
            radial-gradient(ellipse 65% 45% at 48% 5%, rgba(56, 46, 62, 0.92) 0%, transparent 72%),
            linear-gradient(150deg, #352b3b 0%, #5c4958 46%, #454488 100%);
          transition: background-image 0.45s ease;
        }
        .login-visual-card--step2 {
          background-image:
            radial-gradient(ellipse 85% 75% at 15% 80%, rgba(86, 146, 173, 0.68) 0%, transparent 62%),
            radial-gradient(ellipse 80% 72% at 92% 28%, rgba(92, 108, 249, 0.85) 0%, transparent 64%),
            radial-gradient(ellipse 65% 45% at 50% 5%, rgba(44, 38, 66, 0.92) 0%, transparent 72%),
            linear-gradient(150deg, #27243b 0%, #463c68 48%, #3c4b86 100%);
        }
        @media (max-width: 900px) {
          .login-visual-card { display: none; }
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

        /* ── dark floating-label fields ── */
        .login-field { margin-bottom: 1rem; }

        .login-field__wrap {
          position: relative;
          background: #1e2029;
          border: 1px solid #353847;
          border-radius: 6px;
          transition: border-color .2s, box-shadow .2s, background .2s;
        }
        .login-field__wrap:focus-within {
          border-color: #5c6cf8;
          background: #222530;
          box-shadow: 0 0 0 3px rgba(92,108,248,.18);
        }
        .login-field__wrap--error {
          border-color: #ef4444 !important;
          box-shadow: 0 0 0 3px rgba(239,68,68,.16) !important;
        }

        .login-field__input {
          display: block;
          width: 100%;
          padding: 1.4rem 2.5rem 0.45rem 0.85rem;
          background: transparent;
          border: none;
          outline: none;
          font-size: 0.85rem;
          color: #f8fafc;
          font-family: inherit;
          border-radius: 9px;
        }
        .login-field__input:-webkit-autofill {
          -webkit-box-shadow: 0 0 0 100px #232632 inset;
          -webkit-text-fill-color: #f8fafc;
        }

        .login-field__label {
          position: absolute;
          left: 0.85rem;
          top: 50%;
          transform: translateY(-50%);
          font-size: 0.82rem;
          color: #8b92a8;
          pointer-events: none;
          transition: top .18s, font-size .18s, color .18s, transform .18s;
        }
        .login-field__input:focus + .login-field__label,
        .login-field__input:not(:placeholder-shown) + .login-field__label,
        .login-field__label--filled {
          top: 0.45rem;
          transform: translateY(0);
          font-size: 0.66rem;
          color: #818cf8;
          font-weight: 700;
          letter-spacing: .02em;
        }
        .login-field__wrap--error .login-field__input:focus + .login-field__label,
        .login-field__wrap--error .login-field__input:not(:placeholder-shown) + .login-field__label,
        .login-field__wrap--error .login-field__label--filled { color: #f87171; }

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
          color: #8b92a8;
          display: flex;
          align-items: center;
          border-radius: 6px;
          transition: color .15s;
        }
        .login-field__suffix button:hover { color: #c7d2fe; }
        .login-field__suffix button:focus-visible {
          outline: 2px solid #5b68f6;
          outline-offset: 2px;
        }

        .login-field__error {
          margin: 0.3rem 0 0 0.15rem;
          font-size: 0.7rem;
          color: #f87171;
        }

        /* ── dark banners ── */
        .login-server-error {
          display: flex;
          align-items: flex-start;
          gap: 0.5rem;
          background: rgba(239, 68, 68, 0.14);
          border: 1px solid rgba(248, 113, 113, 0.35);
          border-radius: 9px;
          padding: 0.65rem 0.85rem;
          font-size: 0.76rem;
          color: #fecaca;
          margin-bottom: 1rem;
        }
        .login-timeout-banner {
          background: rgba(245, 158, 11, 0.14);
          border: 1px solid rgba(251, 191, 36, 0.35);
          border-radius: 9px;
          padding: 0.65rem 0.85rem;
          font-size: 0.76rem;
          color: #fde68a;
          margin-bottom: 1rem;
        }

        /* ── periwinkle-indigo primary CTA button matching mockup ── */
        .login-btn-primary {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          width: 100%;
          height: 44px;
          background: #5c6cf8;
          color: #fff;
          font-size: 0.85rem;
          font-weight: 700;
          font-family: inherit;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          transition: filter .18s, transform .1s, box-shadow .18s;
          box-shadow: 0 6px 18px rgba(92, 108, 248, 0.34);
          margin-top: 0.35rem;
          letter-spacing: .01em;
        }
        .login-btn-primary:hover:not(:disabled) {
          filter: brightness(1.07);
          box-shadow: 0 10px 26px rgba(88, 101, 242, 0.48);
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
          display: flex; gap: .45rem; justify-content: flex-start; margin: 1.1rem 0;
        }
        .otp-box {
          width: 44px; height: 50px;
          border: 1.5px solid #35394a; border-radius: 9px;
          background: #232632; font-size: 1.25rem; font-weight: 800;
          color: #f8fafc; text-align: center;
          outline: none; transition: border-color .18s, box-shadow .18s, background .18s;
          font-family: inherit;
        }
        .otp-box:focus { border-color: #5b68f6; box-shadow: 0 0 0 3px rgba(91,104,246,.22); background: #272a38; }
        .otp-resend {
          text-align: center; font-size: .76rem; color: #94a3b8; margin-top: .5rem;
        }
        .otp-resend button {
          color: #818cf8; font-weight: 700; background: none; border: none;
          cursor: pointer; font-family: inherit; font-size: .76rem;
        }
        .otp-resend button:disabled { color: #64748b; cursor: default; }
        .phone-input-wrap {
          display: flex; align-items: center; gap: .55rem;
          background: #1e2029; border: 1px solid #353847;
          border-radius: 6px; transition: border-color .2s, box-shadow .2s, background .2s;
          padding: 0 .85rem;
        }
        .phone-input-wrap:focus-within {
          border-color: #5c6cf8; background: #222530;
          box-shadow: 0 0 0 3px rgba(92,108,248,.18);
        }
        .phone-input-wrap input {
          flex: 1; border: none; outline: none; background: transparent;
          font-size: .86rem; color: #f8fafc; padding: 0.92rem 0;
          font-family: inherit;
        }
        .phone-input-wrap input::placeholder {
          color: #6b7280;
        }

        /* ── dark footer inside left panel ── */
        .login-footer {
          padding-top: 0.95rem;
          border-top: 1px solid #2b2e3b;
          font-size: 0.7rem;
          color: #8b92a8;
        }
        .login-footer__top {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.4rem 0.75rem;
          margin-bottom: 0.4rem;
        }
        .login-footer__name { font-weight: 700; color: #f1f5f9; }
        .login-footer__bottom {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 0.35rem;
        }
        .login-footer__auth { font-size: 0.68rem; color: #64748b; font-weight: 600; }
      `}</style>

      <div className="login-root notranslate">
        {/* Ambient varied cards matching showcase background */}
        <div className="login-ambient-card login-ambient-card--tl" aria-hidden="true" />
        <div className="login-ambient-card login-ambient-card--bl" aria-hidden="true" />
        <div className="login-ambient-card login-ambient-card--tr" aria-hidden="true" />
        <div className="login-ambient-card login-ambient-card--br" aria-hidden="true" />

        <div className="login-showcase-shell">
          <div className="login-showcase-notch" aria-hidden="true" />

          {/* ════════════════════ LEFT — DARK AUTH FORM COLUMN ════════════════════ */}
          <main className="login-form-panel">
            {/* top bar: large centered H1 brand header */}
            <div className="login-topbar">
              <div className="flex flex-col items-center gap-2.5 w-full">
                <div className="h-14 w-14 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg shadow-indigo-500/25 ring-2 ring-[#5b68f6]/60 shrink-0 overflow-hidden">
                  <img
                    src={verifiedCompany?.logo || companyInfo?.companyLogo || '/logo.png'}
                    alt={verifiedCompany?.name || companyInfo?.companyName || 'Sharp Plus'}
                    className="h-full w-full object-contain"
                  />
                </div>
                <h1 className="login-wordmark" aria-label={verifiedCompany?.name || companyInfo?.companyName || 'Sharp Plus'}>
                  {verifiedCompany?.name || companyInfo?.companyName || 'Sharp Plus'}
                </h1>
              </div>

              <div className="flex items-center justify-center">
                {backendStatus === 'online' ? (
                  <div className="login-status hidden sm:inline-flex" aria-live="polite">
                    <span className="login-status__dot" aria-hidden="true" />
                    <span>Online</span>
                  </div>
                ) : backendStatus === 'offline' ? (
                  <div className="login-status border-rose-500/40 bg-rose-500/10 text-rose-300 font-semibold" aria-live="polite">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
                    <span>Offline</span>
                    <button
                      type="button"
                      onClick={checkBackendHealth}
                      className="ml-1 text-[10px] font-bold underline text-rose-200 hover:text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="login-status border-amber-500/40 bg-amber-500/10 text-amber-300 font-semibold" aria-live="polite">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" aria-hidden="true" />
                    <span>Connecting</span>
                  </div>
                )}
              </div>
            </div>

            {/* centered auth form container */}
            <div className="login-form-wrap">
              <div className="login-form-block">
                <div className="mb-6 text-center">
                  <div className="flex items-center justify-center gap-2 mb-2.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#272b3b] text-[#818cf8] border border-[#393f56]">
                      {otpToken ? 'Step 3 of 3' : (step === 'tin' ? 'Step 1 of 3' : 'Step 2 of 3')}
                    </span>
                    <div className="flex items-center gap-1" aria-hidden="true">
                      <span className={`h-1.5 rounded-full transition-all ${!otpToken && step === 'tin' ? 'w-4 bg-[#5b68f6]' : 'w-1.5 bg-emerald-500'}`} />
                      <span className={`h-1.5 rounded-full transition-all ${!otpToken && (step === 'phone' || step === 'otp') ? 'w-4 bg-[#5b68f6]' : (otpToken ? 'w-1.5 bg-emerald-500' : 'w-1.5 bg-[#35394a]')}`} />
                      <span className={`h-1.5 rounded-full transition-all ${otpToken ? 'w-4 bg-[#5b68f6]' : 'w-1.5 bg-[#35394a]'}`} />
                    </div>
                  </div>
                  <h2 className="login-form-heading flex items-center justify-center gap-2">
                    <span>
                      {otpToken
                        ? 'Welcome Back'
                        : (step === 'tin' ? 'Company TIN' : 'Telegram Verification')}
                    </span>
                    <span className="login-hero__wave text-2xl" role="img" aria-label="waving hand">👋</span>
                  </h2>
                </div>

                {location.state?.sessionExpired && !serverError && (
                  <div className="login-timeout-banner" role="alert">
                    <strong>Session timeout —</strong> Signed out after {location.state?.timeoutMinutes || 2}m of inactivity.
                  </div>
                )}

                {serverError && (
                  <div className="login-server-error" role="alert">
                    <span aria-hidden="true">⚠</span>
                    <span>{serverError}</span>
                  </div>
                )}

                {!otpToken ? (
                  <div className="space-y-4">
                    {step === 'tin' ? (
                      <form onSubmit={handleVerifyTin} className="space-y-4">
                        {tinError && (
                          <div className="login-server-error" role="alert">
                            <span aria-hidden="true">⚠</span>
                            <span>{tinError}</span>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label htmlFor="login-tin" className="text-xs font-semibold text-slate-400 block">
                            Company TIN Number *
                          </label>
                          <div className="phone-input-wrap">
                            <Building2 size={15} style={{ color: '#6b7280', flexShrink: 0 }} />
                            <input
                              id="login-tin"
                              type="text"
                              inputMode="text"
                              maxLength={12}
                              value={tinNumber}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[^\d-]/g, '').slice(0, 12);
                                setTinNumber(cleaned);
                                setTinError('');
                                if (verifiedCompany) {
                                  setVerifiedCompany(null);
                                  setTinToken('');
                                }
                              }}
                              placeholder="000000000-01 or 0000009876"
                              autoComplete="off"
                              required
                              autoFocus
                            />
                            <span
                              className={`text-[10px] font-mono font-bold shrink-0 ${
                                isValidTinFormat(tinNumber) ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              {isValidTinFormat(tinNumber) ? '✓ TIN' : `${tinNumber.replace(/\D/g, '').length} digits`}
                            </span>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={tinLoading}
                          className="login-btn-primary"
                        >
                          {tinLoading ? (
                            <><span className="login-spinner" aria-hidden="true" />Verifying Company…</>
                          ) : (
                            <span className="flex items-center justify-center gap-2">
                              <span>Verify Company TIN</span>
                              <ArrowRight size={15} />
                            </span>
                          )}
                        </button>

                        {/* Identified Company Name written below upon clicking Verify / Submit */}
                        {verifiedCompany && (
                          <div
                            className="p-3 rounded-lg bg-emerald-500/12 border border-emerald-500/35 space-y-1.5"
                            role="status"
                            aria-live="polite"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                                Company Verified
                              </span>
                              <span className="font-mono text-[10.5px] text-emerald-200 bg-emerald-500/20 px-2 py-0.5 rounded">
                                TIN: {verifiedCompany.tinNumber}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-white leading-snug">
                              {verifiedCompany.name}
                            </p>
                            {verifiedCompany.tradeName && verifiedCompany.tradeName !== verifiedCompany.name && (
                              <p className="text-[11px] text-slate-300">
                                Trade Name: {verifiedCompany.tradeName}
                              </p>
                            )}
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[11px] text-emerald-300/90">
                                Going to Telegram phone verification…
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (tinAdvanceTimerRef.current) clearTimeout(tinAdvanceTimerRef.current);
                                  setStep('phone');
                                  setTimeout(() => phoneRef.current?.focus(), 60);
                                }}
                                className="text-[11px] font-bold text-indigo-300 hover:text-white underline cursor-pointer"
                              >
                                Continue →
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    ) : step === 'phone' ? (
                      <form onSubmit={handleRequestOtp} className="space-y-4">
                        {verifiedCompany && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <span className="flex items-center gap-1.5 font-bold text-emerald-300 truncate">
                                <Building2 size={14} className="text-emerald-400 shrink-0" />
                                <span className="truncate">{verifiedCompany.name}</span>
                              </span>
                              <span className="block text-[10px] font-mono text-emerald-200/80 pl-5">
                                TIN: {verifiedCompany.tinNumber}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (tinAdvanceTimerRef.current) clearTimeout(tinAdvanceTimerRef.current);
                                setStep('tin');
                                setOtp('');
                                setOtpError('');
                              }}
                              className="text-[11px] text-slate-400 hover:text-white underline font-semibold shrink-0"
                            >
                              Change TIN
                            </button>
                          </div>
                        )}

                        {otpError && (
                          <div className="login-server-error" role="alert">
                            <span aria-hidden="true">⚠</span>
                            <span>{otpError}</span>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-slate-400 block">Verification ID / Phone Number (10 Digits) *</label>
                          <div className="phone-input-wrap">
                            <Phone size={15} style={{ color: '#6b7280', flexShrink: 0 }} />
                            <input
                              ref={phoneRef}
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              value={phone}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                                setPhone(digits);
                                setOtpError('');
                              }}
                              placeholder="09XXXXXXXX"
                              autoComplete="off"
                              required
                              autoFocus
                            />
                            <span
                              className={`text-[10px] font-mono font-bold shrink-0 ${
                                phone.length === 10 ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              {phone.length}/10
                            </span>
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
                        {verifiedCompany && (
                          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-[11px]">
                            <span className="flex items-center gap-1.5 font-bold text-emerald-300 truncate">
                              <Building2 size={13} className="text-emerald-400 shrink-0" />
                              <span className="truncate">{verifiedCompany.name}</span>
                            </span>
                            <span className="font-mono text-[10px] text-emerald-200/80 shrink-0">
                              TIN: {verifiedCompany.tinNumber}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center">
                          <span className="text-[11px] font-mono font-bold text-indigo-300 bg-[#252834] border border-[#35394a] px-3 py-1 rounded-full">
                            {phone}
                          </span>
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
                            <span className="text-slate-500">Resend in {resendTimer}s</span>
                          ) : (
                            <button
                              type="button"
                              onClick={handleRequestOtp}
                              className="text-indigo-400 font-bold hover:underline"
                            >
                              Resend Telegram Code
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => { setStep('phone'); setOtp(''); setOtpError(''); }}
                            className="text-slate-400 hover:text-white underline"
                          >
                            Change phone
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : (
                  /* ── STEP 3: Username & Password ── */
                  <form onSubmit={handleSubmit} noValidate>
                    {verifiedCompany && (
                      <div className="mb-2.5 p-2 rounded-lg bg-blue-500/10 border border-blue-500/25 flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex items-center gap-1.5 font-bold text-blue-200 truncate">
                          <Building2 size={13} className="text-blue-400 shrink-0" />
                          <span className="truncate">{verifiedCompany.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-blue-200/80 shrink-0">
                          TIN: {verifiedCompany.tinNumber}
                        </span>
                      </div>
                    )}
                    <div className="mb-4 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                        <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                        <span>Verified: {phone || 'Authorized Session'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => { setOtpToken(''); setStep('tin'); setVerifiedCompany(null); setTinToken(''); setOtp(''); setOtpError(''); }}
                        className="text-[11px] text-slate-400 hover:text-white underline font-semibold"
                      >
                        Re-verify
                      </button>
                    </div>

                    <FloatingInput
                      ref={emailRef}
                      id="login-email"
                      label="Username / Email *"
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
                      label="Password *"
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
                          <span>Sign In</span>
                          <ArrowRight size={16} />
                        </span>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* footer */}
            <footer className="login-footer">
              <div className="login-footer__bottom justify-center text-center">
                <span>Developed &amp; powered by <span className="login-footer__name">M*GH 1 Batch</span></span>
              </div>
            </footer>
          </main>

          {/* ════════════════════ RIGHT — VISUAL ART SHOWCASE ════════════════════ */}
          <section
            className={`login-visual-card ${otpToken ? 'login-visual-card--step2' : ''}`}
            aria-label="Application showcase"
          >
            {/* Top row: © 2026 in italic */}
            <div className="flex items-center justify-end w-full">
              <span className="italic font-semibold text-xs text-white/85 tracking-wide">
                © 2026
              </span>
            </div>

            {/* Center 3D Cone Artwork */}
            <div className="flex-1 flex items-center justify-center py-2">
              <ConcentricConeArt />
            </div>

            {/* Bottom row: Authorized access only (left) + V_1.0 bold circle icon (right) */}
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-white/80 tracking-wide">
                Authorized access only
              </span>
              <span
                className="h-10 w-10 rounded-full border-2 border-white/85 bg-white/15 backdrop-blur-xs flex items-center justify-center text-[10px] font-black text-white shadow-md tracking-tighter select-none"
                title="Version 1.0"
              >
                V_1.0
              </span>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

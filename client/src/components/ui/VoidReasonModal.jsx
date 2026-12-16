import React, { useState, useEffect } from 'react';
import { XCircle, AlertTriangle, Lock, Eye, EyeOff } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

export default function VoidReasonModal({
  open,
  onClose,
  onConfirm,
  title = 'Authorize Void Voucher',
  description = 'Enter your passkey (password) and the reason why you are voiding this voucher. Stock will be reversed automatically.',
  confirmLabel = 'Confirm Void',
  loading = false,
}) {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPassword('');
      setShowPw(false);
      setReason('');
      setError('');
    }
  }, [open]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (!password) {
      setError('Your passkey (password) is required to void this voucher.');
      return;
    }
    if (!trimmedReason) {
      setError('A reason is required to void this voucher.');
      return;
    }
    setError('');
    onConfirm(trimmedReason, password);
  };

  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-rose-600" />
          <p className="text-xs font-medium text-rose-800">{description}</p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700">
            Passkey / Password <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              required
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your passkey / login password…"
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-10 text-sm text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700">
            Void Reason <span className="text-rose-600">*</span>
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError('');
            }}
            placeholder="Write the reason why this voucher is being voided…"
            className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
          />
          {error && <p className="mt-1 text-xs font-semibold text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <button
            type="submit"
            disabled={loading || !password || !reason.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            <XCircle size={15} />
            <span>{loading ? 'Verifying…' : confirmLabel}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

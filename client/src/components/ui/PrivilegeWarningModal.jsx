import React from 'react';
import { ShieldAlert, Lock, X } from 'lucide-react';

/**
 * High-visibility warning modal displayed whenever a user attempts an action
 * (Check, Approve, Post, Void, or Delete) for which they lack the required privilege.
 */
export default function PrivilegeWarningModal({
  open,
  onClose,
  title = 'Access Denied — Privilege Required',
  message = 'You do not have permission to perform this action.',
  privilegeKey = '',
  actionLabel = '',
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-rose-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-rose-600 to-amber-600 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
              <ShieldAlert size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold tracking-tight">{title}</h3>
              {actionLabel && (
                <p className="text-[11px] text-rose-100 font-medium">
                  Blocked Action: {actionLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-white/80 hover:bg-white/20 hover:text-white transition"
            aria-label="Close warning"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-rose-900 leading-relaxed font-medium">
            <Lock size={15} className="text-rose-600 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>

          {privilegeKey && (
            <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
              <span className="font-semibold">Required Privilege</span>
              <code className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                {privilegeKey}
              </code>
            </div>
          )}

          <p className="text-[11px] text-slate-500">
            Ask your System Administrator or System Developer to grant this privilege under{' '}
            <strong>Settings &rarr; Role Privileges</strong> if needed.
          </p>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

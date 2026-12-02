import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Calendar, X } from 'lucide-react';

const pad2 = (n) => String(n).padStart(2, '0');

export const toIsoLocal = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = pad2(dateObj.getMonth() + 1);
  const d = pad2(dateObj.getDate());
  return `${y}-${m}-${d}`;
};

export const formatDisplayMMDDYYYY = (isoStr) => {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}/.test(isoStr)) return '';
  const [y, m, d] = isoStr.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};

export const DATE_PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom Range' },
];

export const computeDatePresetRange = (presetId) => {
  const now = new Date();
  const todayStr = toIsoLocal(now);

  if (presetId === 'today') {
    return { from: todayStr, to: todayStr };
  }
  if (presetId === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const yStr = toIsoLocal(y);
    return { from: yStr, to: yStr };
  }
  if (presetId === 'last_7_days') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: toIsoLocal(d), to: todayStr };
  }
  if (presetId === 'last_30_days') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { from: toIsoLocal(d), to: todayStr };
  }
  if (presetId === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toIsoLocal(start), to: todayStr };
  }
  if (presetId === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: toIsoLocal(start), to: toIsoLocal(end) };
  }
  if (presetId === 'all') {
    return { from: '', to: '' };
  }
  return null;
};

export const detectDatePreset = (from, to) => {
  if (!from && !to) return 'all';
  for (const p of ['today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month']) {
    const r = computeDatePresetRange(p);
    if (r && r.from === from && r.to === to) return p;
  }
  return 'custom';
};

/**
 * Unified Dropdown Date Range Filter matching Sharp Plus UI standard:
 * - Split trigger: [📅 DATE | MM/DD/YYYY - MM/DD/YYYY ×]
 * - Vertical preset pills: Today, Yesterday, Last 7 Days, Last 30 Days, This Month, Last Month, Custom Range
 * - Bottom actions: Green [Apply] + [Cancel]
 */
export default function DateRangeDropdown({
  from = '',
  to = '',
  preset = null,
  onChange,
  label = 'DATE',
  placeholder = 'All Dates',
  allowClear = true,
  align = 'left', // 'left' | 'right'
  className = '',
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const detectedPreset = useMemo(() => {
    if (preset && DATE_PRESETS.some((p) => p.id === preset)) return preset;
    const d = detectDatePreset(from, to);
    return d === 'all' ? 'today' : d;
  }, [preset, from, to]);

  const [draftPreset, setDraftPreset] = useState(detectedPreset);
  const [draftFrom, setDraftFrom] = useState(from || '');
  const [draftTo, setDraftTo] = useState(to || '');

  // Sync draft when opening
  useEffect(() => {
    if (open) {
      const activeP = preset && DATE_PRESETS.some((p) => p.id === preset)
        ? preset
        : detectDatePreset(from, to);
      setDraftPreset(activeP === 'all' ? 'today' : activeP);
      if (from || to) {
        setDraftFrom(from || to || '');
        setDraftTo(to || from || '');
      } else {
        const todayRange = computeDatePresetRange('today');
        setDraftFrom(todayRange.from);
        setDraftTo(todayRange.to);
      }
    }
  }, [open, from, to, preset]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleSelectPreset = (presetId) => {
    setDraftPreset(presetId);
    if (presetId !== 'custom') {
      const range = computeDatePresetRange(presetId);
      if (range) {
        setDraftFrom(range.from);
        setDraftTo(range.to);
      }
    } else if (!draftFrom && !draftTo) {
      const todayRange = computeDatePresetRange('today');
      setDraftFrom(todayRange.from);
      setDraftTo(todayRange.to);
    }
  };

  const handleApply = () => {
    let finalFrom = draftFrom;
    let finalTo = draftTo;
    if (draftPreset !== 'custom') {
      const range = computeDatePresetRange(draftPreset);
      if (range) {
        finalFrom = range.from;
        finalTo = range.to;
      }
    }
    onChange?.({
      from: finalFrom || '',
      to: finalTo || finalFrom || '',
      preset: draftPreset,
    });
    setOpen(false);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange?.({ from: '', to: '', preset: 'all' });
    setOpen(false);
  };

  const displayText = useMemo(() => {
    if (!from && !to) return placeholder;
    const left = formatDisplayMMDDYYYY(from || to);
    const right = formatDisplayMMDDYYYY(to || from);
    return `${left} - ${right}`;
  }, [from, to, placeholder]);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      {/* Split Trigger Pill */}
      <div
        onClick={() => setOpen((v) => !v)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className={`flex items-center justify-between rounded-xl border bg-white shadow-xs cursor-pointer select-none transition ${
          open
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : 'border-slate-300 hover:border-blue-400'
        } ${compact ? 'h-8' : 'h-9'}`}
      >
        <div className="flex items-center min-w-0 flex-1 h-full">
          {/* Left DATE badge */}
          <span
            className={`flex items-center gap-1.5 border-r border-slate-200 bg-slate-50/80 text-slate-700 font-extrabold uppercase tracking-wider shrink-0 h-full rounded-l-xl ${
              compact ? 'px-2 text-[10px]' : 'px-2.5 text-[11px]'
            }`}
          >
            <Calendar size={compact ? 12 : 14} className="text-slate-600 shrink-0" />
            <span>{label}</span>
          </span>

          {/* Date Range Display */}
          <span
            className={`truncate font-medium ${
              from || to ? 'text-slate-900' : 'text-slate-400'
            } ${compact ? 'px-2 text-[11px]' : 'px-3 text-xs'}`}
          >
            {displayText}
          </span>
        </div>

        {/* Clear X Button */}
        {allowClear && (from || to) && (
          <button
            type="button"
            onClick={handleClear}
            title="Clear date filter (show all dates)"
            className="mr-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <X size={13} strokeWidth={2.5} />
          </button>
        )}
      </div>

      {/* Popover Menu */}
      {open && (
        <div
          className={`absolute top-full mt-2 z-50 w-64 sm:w-72 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl animate-in fade-in zoom-in-95 duration-100 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Upward Caret */}
          <div
            className={`absolute -top-1.5 h-3 w-3 rotate-45 border-l border-t border-slate-200 bg-white ${
              align === 'right' ? 'right-6' : 'left-6'
            }`}
          />

          {/* Preset List */}
          <div className="space-y-1.5 relative">
            {DATE_PRESETS.map((p) => {
              const isSelected = draftPreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`w-full rounded-xl px-3.5 py-2 text-left text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-sm font-bold'
                      : 'bg-slate-50/90 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Custom Date Inputs when Custom Range is active */}
          {draftPreset === 'custom' && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                  From
                </label>
                <input
                  type="date"
                  value={draftFrom}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                  To
                </label>
                <input
                  type="date"
                  value={draftTo}
                  onChange={(e) => setDraftTo(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>
          )}

          {/* Bottom Actions: Apply & Cancel */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2">
            <button
              type="button"
              onClick={handleApply}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

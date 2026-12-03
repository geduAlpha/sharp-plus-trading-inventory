import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X, Check } from 'lucide-react';

const LAYOUT_PREFIXES = [
  'col-span-',
  'row-span-',
  'w-',
  'min-w-',
  'max-w-',
  'flex-',
  'grow',
  'shrink',
  'basis-',
  'self-',
  'order-',
  'm-',
  'mx-',
  'my-',
  'mt-',
  'mb-',
  'ml-',
  'mr-',
];

const RESPONSIVE_PREFIXES = ['sm:', 'md:', 'lg:', 'xl:', '2xl:'];

const isLayoutToken = (token) => {
  if (!token) return false;
  let core = token;
  for (const bp of RESPONSIVE_PREFIXES) {
    if (core.startsWith(bp)) {
      core = core.slice(bp.length);
      break;
    }
  }
  if (core === 'hidden' || core === 'block' || core === 'inline-block' || core === 'flex' || core === 'inline-flex') {
    return true;
  }
  return LAYOUT_PREFIXES.some((p) => core === p || core.startsWith(p));
};

const extractText = (node) => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement(node) && node.props?.children !== undefined) {
    return extractText(node.props.children);
  }
  return '';
};

const flattenOptionsFromChildren = (children, groupLabel = null) => {
  const result = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      result.push(...flattenOptionsFromChildren(child.props.children, groupLabel));
      return;
    }
    if (child.type === 'optgroup') {
      result.push(...flattenOptionsFromChildren(child.props.children, child.props.label || ''));
      return;
    }
    if (child.type === 'option') {
      const label = extractText(child.props.children).replace(/\s+/g, ' ').trim();
      const rawVal = child.props.value !== undefined ? child.props.value : label;
      result.push({
        value: String(rawVal ?? ''),
        label: label || String(rawVal ?? ''),
        disabled: Boolean(child.props.disabled),
        group: groupLabel,
        searchText: String(child.props['data-search'] || '').trim(),
      });
    }
  });
  return result;
};

/**
 * Drop-in searchable dropdown replacement for native <select>.
 * Supports both <option>/<optgroup> children and an explicit `options` array,
 * renders its menu via React Portal so overflow containers never clip it,
 * and emits standard { target: { value, name, id } } events to `onChange`.
 */
export default function SearchableSelect({
  children,
  options: explicitOptions,
  value,
  defaultValue,
  onChange,
  disabled = false,
  required = false,
  name,
  id,
  title,
  className = '',
  placeholder = 'Select...',
  searchPlaceholder = 'Search options...',
  style,
  ...rest
}) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(() =>
    defaultValue !== undefined ? String(defaultValue ?? '') : ''
  );
  const currentValue = isControlled ? String(value ?? '') : internalValue;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 240, maxHeight: 260, openUp: false });

  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  const parsedOptions = useMemo(() => {
    if (Array.isArray(explicitOptions)) {
      return explicitOptions.map((o) =>
        typeof o === 'object' && o !== null
          ? {
              value: String(o.value ?? ''),
              label: String(o.label ?? o.name ?? o.value ?? ''),
              disabled: Boolean(o.disabled),
              group: o.group || null,
              searchText: String(o.searchText || ''),
            }
          : { value: String(o), label: String(o), disabled: false, group: null, searchText: '' }
      );
    }
    return flattenOptionsFromChildren(children);
  }, [explicitOptions, children]);

  const { wrapperClasses, buttonClasses } = useMemo(() => {
    const tokens = String(className || '')
      .split(/\s+/)
      .filter(Boolean);
    const layout = [];
    const visual = [];
    for (const tok of tokens) {
      if (isLayoutToken(tok)) layout.push(tok);
      else visual.push(tok);
    }
    const hasWidthOrSpan = layout.some(
      (t) => t.includes('w-') || t.includes('col-span-') || t.includes('flex-') || t === 'grow'
    );
    return {
      wrapperClasses: ['relative', hasWidthOrSpan ? '' : 'inline-block', ...layout].filter(Boolean).join(' '),
      buttonClasses: visual.join(' '),
    };
  }, [className]);

  const selectedOption = useMemo(
    () => parsedOptions.find((o) => o.value === currentValue) || null,
    [parsedOptions, currentValue]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return parsedOptions;
    const words = q.split(/\s+/).filter(Boolean);
    return parsedOptions.filter((opt) => {
      const hay = `${opt.label} ${opt.value} ${opt.group || ''} ${opt.searchText || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [parsedOptions, query]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableHeight = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, availableHeight - 48));
    const desiredWidth = Math.min(vw - 16, Math.max(rect.width, 220));
    const left = Math.max(8, Math.min(rect.left, vw - desiredWidth - 8));

    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: desiredWidth,
      maxHeight,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleScrollOrResize = () => updatePosition();
    const handleClickOutside = (e) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target) &&
        popoverRef.current &&
        !popoverRef.current.contains(e.target)
      ) {
        setOpen(false);
        setQuery('');
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (open) {
      const idx = filteredOptions.findIndex((o) => o.value === currentValue && !o.disabled);
      setHighlightIdx(idx >= 0 ? idx : filteredOptions.findIndex((o) => !o.disabled));
    }
  }, [open, query, filteredOptions, currentValue]);

  const handleSelect = (opt) => {
    if (!opt || opt.disabled) return;
    if (!isControlled) {
      setInternalValue(opt.value);
    }
    if (typeof onChange === 'function') {
      const syntheticEvent = {
        target: { value: opt.value, name, id },
        currentTarget: { value: opt.value, name, id },
      };
      onChange(syntheticEvent);
    }
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      let next = highlightIdx;
      for (let i = 0; i < filteredOptions.length; i++) {
        next = (next + 1) % filteredOptions.length;
        if (!filteredOptions[next].disabled) {
          setHighlightIdx(next);
          break;
        }
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      let prev = highlightIdx < 0 ? 0 : highlightIdx;
      for (let i = 0; i < filteredOptions.length; i++) {
        prev = (prev - 1 + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[prev].disabled) {
          setHighlightIdx(prev);
          break;
        }
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightIdx] || filteredOptions.find((o) => !o.disabled);
      if (target) handleSelect(target);
    }
  };

  const displayLabel = selectedOption ? selectedOption.label : placeholder;
  const isPlaceholderShown = !selectedOption || selectedOption.value === '';

  const defaultBtnClasses = buttonClasses
    ? buttonClasses
    : 'h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800';

  return (
    <div ref={wrapperRef} className={wrapperClasses} style={style}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          value={currentValue}
          onChange={() => {}}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        title={title || (selectedOption ? selectedOption.label : undefined)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between gap-1.5 text-left transition ${defaultBtnClasses} ${
          open ? 'ring-2 ring-blue-500/20 border-blue-500' : ''
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        {...rest}
      >
        <span className={`truncate flex-1 ${isPlaceholderShown ? 'text-slate-500' : ''}`}>
          {displayLabel}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180 text-blue-600' : ''}`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${coords.width}px`,
              transform: coords.openUp ? 'translateY(-100%)' : 'none',
              zIndex: 9999,
            }}
            className="rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden text-slate-800"
          >
            {/* Sticky Search Bar */}
            <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50/90 px-2.5 py-2">
              <Search size={13} className="text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  title="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Filtered Options List */}
            <div
              ref={listRef}
              role="listbox"
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className="overflow-y-auto py-1 divide-y divide-slate-50"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  No matches for "{query}"
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === currentValue;
                  const isHighlighted = idx === highlightIdx;
                  const prevGroup = idx > 0 ? filteredOptions[idx - 1].group : null;
                  const showGroupHeader = opt.group && opt.group !== prevGroup;

                  return (
                    <React.Fragment key={`${opt.value}-${idx}`}>
                      {showGroupHeader && (
                        <div className="px-2.5 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                          {opt.group}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => !opt.disabled && setHighlightIdx(idx)}
                        onClick={() => handleSelect(opt)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition ${
                          opt.disabled
                            ? 'text-slate-300 cursor-not-allowed'
                            : isSelected
                            ? 'bg-blue-600 text-white font-semibold'
                            : isHighlighted
                            ? 'bg-blue-50 text-slate-900'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate flex-1">{opt.label}</span>
                        {isSelected && <Check size={13} className="shrink-0" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

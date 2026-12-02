import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { cn } from '../../lib/utils';

interface MultiSelectProps {
  label?: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  options?: string[];
  placeholder?: string;
  allowCustom?: boolean;
}

export function MultiSelect({
  label,
  hint,
  value,
  onChange,
  options = [],
  placeholder = 'Select or type to add…',
  allowCustom = true,
}: MultiSelectProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedLower = useMemo(
    () => new Set(value.map((v) => v.trim().toLowerCase())),
    [value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((opt) => {
      const optLow = opt.toLowerCase();
      if (selectedLower.has(optLow)) return false;
      return !q || optLow.includes(q);
    });
  }, [options, query, selectedLower]);

  const trimmedQuery = query.trim();
  const canCreateCustom =
    allowCustom &&
    trimmedQuery.length > 0 &&
    !selectedLower.has(trimmedQuery.toLowerCase()) &&
    !options.some((o) => o.toLowerCase() === trimmedQuery.toLowerCase());

  const addItem = (item: string) => {
    const clean = item.trim();
    if (!clean) return;
    if (selectedLower.has(clean.toLowerCase())) {
      setQuery('');
      return;
    }
    onChange([...value, clean]);
    setQuery('');
    inputRef.current?.focus();
  };

  const removeItem = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx));
  };

  return (
    <div ref={containerRef} className="flex flex-col gap-1.5 relative">
      {label && (
        <label className={cn('text-xs font-medium uppercase tracking-wide', isDark ? 'text-slate-400' : 'text-slate-500')}>
          {label}
        </label>
      )}

      <div
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
        className={cn(
          'w-full min-h-[42px] px-2.5 py-1.5 rounded-xl text-sm flex flex-wrap items-center gap-1.5 cursor-text transition-all border',
          isDark
            ? 'bg-white/5 border-white/10 focus-within:border-teal-500/60 focus-within:ring-1 focus-within:ring-teal-500/30'
            : 'bg-white border-slate-200 focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500/20 shadow-sm',
        )}
      >
        {value.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className={cn(
              'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium border',
              isDark
                ? 'bg-teal-500/15 text-teal-200 border-teal-500/30'
                : 'bg-teal-50 text-teal-800 border-teal-200',
            )}
          >
            <span>{item}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeItem(idx);
              }}
              className={cn(
                'rounded p-0.5 cursor-pointer transition-colors',
                isDark ? 'hover:bg-white/10 text-teal-300' : 'hover:bg-teal-100 text-teal-700',
              )}
              aria-label={`Remove ${item}`}
            >
              <X size={11} />
            </button>
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (canCreateCustom) {
                addItem(trimmedQuery);
              } else if (filteredOptions[0]) {
                addItem(filteredOptions[0]);
              }
            } else if (e.key === 'Backspace' && !query && value.length > 0) {
              removeItem(value.length - 1);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={value.length === 0 ? placeholder : 'Add more…'}
          className={cn(
            'flex-1 min-w-[120px] bg-transparent text-xs sm:text-sm outline-none py-1 px-1',
            isDark ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400',
          )}
        />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          className={cn('p-1 rounded-md cursor-pointer', isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-400 hover:text-slate-600')}
          aria-label="Toggle options"
        >
          <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open && (filteredOptions.length > 0 || canCreateCustom) && (
        <div
          className={cn(
            'absolute left-0 right-0 top-full mt-1 z-40 max-h-52 overflow-y-auto rounded-xl border p-1 shadow-xl',
            isDark
              ? 'bg-[#101c1c] border-white/10 text-slate-200'
              : 'bg-white border-slate-200 text-slate-800',
          )}
        >
          {canCreateCustom && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addItem(trimmedQuery);
              }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left cursor-pointer',
                isDark ? 'text-teal-300 hover:bg-teal-500/15' : 'text-teal-700 hover:bg-teal-50',
              )}
            >
              <Plus size={12} /> Add &ldquo;{trimmedQuery}&rdquo;
            </button>
          )}
          {filteredOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addItem(opt);
              }}
              className={cn(
                'w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs text-left cursor-pointer',
                isDark ? 'hover:bg-white/[0.06] text-slate-200' : 'hover:bg-slate-50 text-slate-700',
              )}
            >
              <span>{opt}</span>
              {selectedLower.has(opt.toLowerCase()) && <Check size={12} className="text-teal-500" />}
            </button>
          ))}
        </div>
      )}

      {hint && <p className={cn('text-xs', isDark ? 'text-slate-500' : 'text-slate-400')}>{hint}</p>}
    </div>
  );
}

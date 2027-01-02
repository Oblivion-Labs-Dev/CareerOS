import { type SelectHTMLAttributes, forwardRef } from 'react';
import { cn } from '../../lib/utils';

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export const Select = forwardRef<HTMLSelectElement, Props>(({ label, error, options, className, ...props }, ref) => (
  <div className="flex flex-col gap-1.5">
    {label && <label className="text-xs font-medium text-slate-400 uppercase tracking-wide">{label}</label>}
    <select
      ref={ref}
      className={cn(
        'w-full px-3.5 py-2.5 rounded-xl text-sm text-slate-200',
        'bg-[#0f0f23] border border-white/10 outline-none',
        'focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30 transition-all',
        error && 'border-red-500/50',
        className,
      )}
      {...props}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
    {error && <p className="text-xs text-red-400">{error}</p>}
  </div>
));

Select.displayName = 'Select';

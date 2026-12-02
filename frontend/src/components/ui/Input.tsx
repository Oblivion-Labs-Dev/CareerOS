import { type InputHTMLAttributes, forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, Props>(({ label, error, hint, className, ...props }, ref) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className={cn('text-xs font-medium uppercase tracking-wide', isDark ? 'text-slate-400' : 'text-slate-500')}>
          {label}
        </label>
      )}
      <input
        ref={ref}
        className={cn(
          'w-full px-3.5 py-2.5 rounded-xl text-sm outline-none transition-all',
          isDark
            ? 'text-slate-200 placeholder:text-slate-500 bg-white/5 border border-white/10 focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30'
            : 'text-slate-800 placeholder:text-slate-400 bg-white border border-slate-200 focus:border-indigo-400 focus:ring-1 focus:ring-indigo-300/40 shadow-sm',
          error && 'border-red-500/50 focus:border-red-500/70',
          className,
        )}
        {...props}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      {hint && !error && <p className={cn('text-xs', isDark ? 'text-slate-500' : 'text-slate-400')}>{hint}</p>}
    </div>
  );
});

Input.displayName = 'Input';

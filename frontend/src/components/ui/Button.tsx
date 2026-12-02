import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const darkVariants: Record<Variant, string> = {
  primary: 'clay-btn-primary',
  secondary: 'clay-btn-dark',
  ghost: 'text-slate-400 hover:text-white hover:bg-white/[0.07]',
  danger: 'bg-red-500/15 border border-red-400/30 text-red-300 hover:bg-red-500/25 hover:text-red-200 shadow-md shadow-red-950/30',
};

const lightVariants: Record<Variant, string> = {
  primary: 'clay-btn-primary',
  secondary: 'clay-btn-light',
  ghost: 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70',
  danger: 'bg-gradient-to-b from-red-50 to-rose-100 border border-white text-red-600 hover:brightness-98 shadow-[inset_0_2px_0_rgba(255,255,255,0.9),0_6px_14px_-4px_rgba(239,68,68,0.22)]',
};

const sizes: Record<Size, string> = {
  sm: 'px-3.5 py-1.5 text-xs rounded-[14px]',
  md: 'px-4 py-2 text-sm rounded-[16px]',
  lg: 'px-5 py-2.5 text-sm rounded-[18px]',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', className, children, loading, disabled, ...props }: Props) {
  const { theme } = useTheme();
  const variants = theme === 'dark' ? darkVariants : lightVariants;
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      )}
      {children}
    </button>
  );
}

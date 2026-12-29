import { type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';

type Variant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'purple' | 'cyan';

const darkStyles: Record<Variant, string> = {
  default: 'bg-white/8 text-slate-300 border-white/10',
  success: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  warning: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
  error:   'bg-red-500/15 text-red-400 border-red-500/25',
  info:    'bg-blue-500/15 text-blue-400 border-blue-500/25',
  purple:  'bg-violet-500/15 text-violet-400 border-violet-500/25',
  cyan:    'bg-cyan-500/15 text-cyan-400 border-cyan-500/25',
};

const lightStyles: Record<Variant, string> = {
  default: 'bg-slate-100 text-slate-600 border-slate-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  error:   'bg-red-50 text-red-600 border-red-200',
  info:    'bg-blue-50 text-blue-700 border-blue-200',
  purple:  'bg-violet-50 text-violet-700 border-violet-200',
  cyan:    'bg-cyan-50 text-cyan-700 border-cyan-200',
};

const dotColors: Record<Variant, string> = {
  default: 'bg-slate-400',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  error:   'bg-red-400',
  info:    'bg-blue-400',
  purple:  'bg-violet-400',
  cyan:    'bg-cyan-400',
};

interface Props {
  children: ReactNode;
  variant?: Variant;
  className?: string;
  dot?: boolean;
}

export function Badge({ children, variant = 'default', className, dot }: Props) {
  const { theme } = useTheme();
  const styles = theme === 'dark' ? darkStyles : lightStyles;
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border', styles[variant], className)}>
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full', dotColors[variant])} />}
      {children}
    </span>
  );
}

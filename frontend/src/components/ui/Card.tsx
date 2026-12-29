import { type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';

interface CardProps {
  children: ReactNode;
  className?: string;
  glow?: boolean;
  onClick?: () => void;
}

export function Card({ children, className, glow, onClick }: CardProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div
      onClick={onClick}
      className={cn(
        'p-5',
        isDark ? 'clay-panel-dark' : 'clay-panel',
        glow && (isDark
          ? 'ring-2 ring-indigo-400/35'
          : 'ring-2 ring-indigo-300/60'),
        onClick && 'cursor-pointer transition-transform hover:-translate-y-0.5',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex items-center justify-between mb-4', className)}>{children}</div>;
}

export function CardTitle({ children, className }: { children: ReactNode; className?: string }) {
  const { theme } = useTheme();
  return (
    <h3 className={cn('text-sm font-bold font-display', theme === 'dark' ? 'text-slate-100' : 'text-slate-800', className)}>
      {children}
    </h3>
  );
}

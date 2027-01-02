import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const sizes = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-2xl' };

export function Modal({ open, onClose, title, children, size = 'md' }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    if (open) document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={cn(
        'relative w-full rounded-2xl shadow-2xl',
        isDark ? 'glass border border-white/10' : 'bg-white border border-slate-200 shadow-xl',
        sizes[size],
      )}>
        {title && (
          <div className={cn('flex items-center justify-between p-5 border-b', isDark ? 'border-white/[0.08]' : 'border-slate-100')}>
            <h2 className={cn('text-base font-semibold', isDark ? 'text-slate-200' : 'text-slate-800')}>{title}</h2>
            <button
              onClick={onClose}
              className={cn(
                'p-1.5 rounded-lg transition-all cursor-pointer',
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/8' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
              )}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

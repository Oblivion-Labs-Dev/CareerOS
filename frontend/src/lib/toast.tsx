// Lightweight toast system — no external dependency. Provides `useToast()` which pushes
// transient, themed notifications (with an optional Undo/action button) into a fixed
// bottom-right viewport. Used across the board for drag/delete/enqueue feedback.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Check, Info, Undo2, X, AlertTriangle } from 'lucide-react';
import { useTheme } from './theme';
import { cn } from './utils';

export type ToastVariant = 'default' | 'success' | 'error';

export interface ToastOptions {
  message: string;
  variant?: ToastVariant;
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<(opts: ToastOptions) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (opts: ToastOptions) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-3), { id, ...opts }]);
      const duration = opts.duration ?? (opts.actionLabel ? 6000 : 3200);
      window.setTimeout(() => remove(id), duration);
    },
    [remove],
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onClose={() => remove(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const VARIANT_ICON = {
  default: Info,
  success: Check,
  error: AlertTriangle,
} as const;

function ToastCard({ toast, onClose }: { toast: ToastItem; onClose: () => void }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const Icon = VARIANT_ICON[toast.variant ?? 'default'];

  const accent =
    toast.variant === 'success'
      ? isDark ? 'text-emerald-400' : 'text-emerald-500'
      : toast.variant === 'error'
      ? isDark ? 'text-red-400' : 'text-red-500'
      : isDark ? 'text-indigo-400' : 'text-violet-500';

  return (
    <div
      className={cn(
        'toast-enter pointer-events-auto flex items-center gap-3 rounded-xl px-3.5 py-2.5 min-w-[260px] max-w-[380px] backdrop-blur-xl border',
        isDark ? 'bg-[#15152a]/90 border-white/10 text-slate-200' : 'bg-white/95 border-slate-200 text-slate-700',
      )}
      style={{ boxShadow: '0 10px 30px rgba(0,0,0,0.18),0 2px 8px rgba(0,0,0,0.1)' }}
    >
      <Icon size={16} className={cn('flex-shrink-0', accent)} />
      <span className="text-xs font-medium flex-1 leading-snug">{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          onClick={() => {
            toast.onAction?.();
            onClose();
          }}
          className={cn(
            'flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg transition-colors cursor-pointer flex-shrink-0',
            isDark ? 'text-indigo-300 hover:bg-indigo-500/15' : 'text-violet-600 hover:bg-violet-50',
          )}
        >
          <Undo2 size={11} /> {toast.actionLabel}
        </button>
      )}
      <button
        onClick={onClose}
        className={cn('flex-shrink-0 p-0.5 rounded-md transition-colors cursor-pointer', isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600')}
      >
        <X size={13} />
      </button>
    </div>
  );
}

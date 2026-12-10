"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import styles from "./toast.module.css";

export type ToastVariant = "default" | "success" | "error";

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
      {toasts.length > 0 ? (
        <div className={styles.viewport} role="status" aria-live="polite">
          {toasts.map((t) => (
            <ToastCard key={t.id} toast={t} onClose={() => remove(t.id)} />
          ))}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onClose }: { toast: ToastItem; onClose: () => void }) {
  const variant = toast.variant ?? "default";
  const iconCls =
    variant === "success"
      ? styles.iconSuccess
      : variant === "error"
        ? styles.iconError
        : styles.iconDefault;

  return (
    <div className={styles.card}>
      <span className={`${styles.icon} ${iconCls}`} aria-hidden="true">
        {variant === "success" ? "✓" : variant === "error" ? "⚠" : "ℹ"}
      </span>
      <span className={styles.message}>{toast.message}</span>
      {toast.actionLabel && toast.onAction ? (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            toast.onAction?.();
            onClose();
          }}
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button type="button" className={styles.close} onClick={onClose} aria-label="Dismiss notification">
        ✕
      </button>
    </div>
  );
}

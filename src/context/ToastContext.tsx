import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: ToastVariant;
  paused?: boolean;
}

interface ToastContextValue {
  addToast: (title: string, message?: string, variant?: ToastVariant) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const regionRef = useRef<HTMLDivElement>(null);

  const dismissToast = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, delay = 5000) => {
      const existing = timersRef.current.get(id);
      if (existing) window.clearTimeout(existing);
      const timer = window.setTimeout(() => dismissToast(id), delay);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const addToast = useCallback(
    (title: string, message?: string, variant: ToastVariant = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, variant }]);
      if (variant !== 'error') {
        scheduleDismiss(id, 5000);
      }
    },
    [scheduleDismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const pauseTimer = (id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
  };

  const resumeTimer = (id: string, variant: ToastVariant) => {
    if (variant !== 'error') {
      scheduleDismiss(id, 3500);
    }
  };

  const value: ToastContextValue = {
    addToast,
    success: (t, m) => addToast(t, m, 'success'),
    error: (t, m) => addToast(t, m, 'error'),
    warning: (t, m) => addToast(t, m, 'warning'),
    info: (t, m) => addToast(t, m, 'info'),
  };

  const iconMap = {
    success: <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" aria-hidden="true" />,
    error: <XCircle className="h-5 w-5 text-red-600 shrink-0" aria-hidden="true" />,
    warning: <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" aria-hidden="true" />,
    info: <Info className="h-5 w-5 text-blue-600 shrink-0" aria-hidden="true" />,
  };

  const borderMap = {
    success: 'border-emerald-200 bg-white',
    error: 'border-red-300 bg-red-50',
    warning: 'border-amber-200 bg-white',
    info: 'border-blue-200 bg-white',
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={regionRef}
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="toast-region no-print fixed top-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2.5 pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            onMouseEnter={() => pauseTimer(toast.id)}
            onMouseLeave={() => resumeTimer(toast.id, toast.variant)}
            onFocus={() => pauseTimer(toast.id)}
            onBlur={() => resumeTimer(toast.id, toast.variant)}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg transition-all ${borderMap[toast.variant]}`}
          >
            {iconMap[toast.variant]}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
              {toast.message && <p className="mt-0.5 text-xs text-slate-600 break-words">{toast.message}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={`Close notification: ${toast.title}`}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

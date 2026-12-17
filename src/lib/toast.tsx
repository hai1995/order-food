import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from './utils';

type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (message: string, type: ToastType) => {
      seq.current += 1;
      const id = seq.current;
      setItems((list) => [...list.slice(-3), { id, message, type }]);
      window.setTimeout(() => dismiss(id), type === 'error' ? 4200 : 2800);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (m) => push(m, 'success'),
      error: (m) => push(m, 'error'),
      info: (m) => push(m, 'info'),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[200] flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex max-w-[92vw] items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl shadow-ink/15 ring-1 backdrop-blur animate-toast-in sm:max-w-sm',
              t.type === 'success' && 'bg-ink text-cream ring-white/10',
              t.type === 'error' && 'bg-[#B23A2A] text-white ring-white/15',
              t.type === 'info' && 'bg-paper text-ink ring-line',
            )}
            role="status"
          >
            {t.type === 'success' && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#8BC29E]" />}
            {t.type === 'error' && <AlertCircle size={18} className="mt-0.5 shrink-0" />}
            {t.type === 'info' && <Info size={18} className="mt-0.5 shrink-0 text-brand" />}
            <span className="leading-snug">{t.message}</span>
            <button onClick={() => dismiss(t.id)} className="ml-1 shrink-0 self-center opacity-60 transition hover:opacity-100">
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

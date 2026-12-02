import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from '../components/Modal';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

interface UiState {
  toast: (message: string, kind?: ToastKind) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const UiContext = createContext<UiState | null>(null);

const TOAST_STYLE: Record<ToastKind, string> = {
  success: 'border-sage-600 bg-parchment-50 text-ink',
  error: 'border-rust-600 bg-parchment-50 text-ink',
  info: 'border-gold-500 bg-parchment-50 text-ink',
};
const TOAST_ICON: Record<ToastKind, string> = { success: '✔', error: '✖', info: '★' };

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const nextId = useRef(1);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  const toast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, kind, message }]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setToasts((t) => t.filter((x) => x.id !== id));
    }, kind === 'error' ? 6000 : 3500);
    timers.current.add(timer);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    setDialog(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setDialog(null);
  };

  return (
    <UiContext.Provider value={{ toast, confirm }}>
      {children}

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-sm animate-pop-in items-start gap-3 rounded-lg border-l-4 px-4 py-3 text-sm shadow-xl ${TOAST_STYLE[t.kind]}`}
          >
            <span className="font-bold" aria-hidden>
              {TOAST_ICON[t.kind]}
            </span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      <Modal open={!!dialog} onClose={() => close(false)} title={dialog?.title ?? ''} size="sm">
        <div className="text-sm text-ink-soft">{dialog?.message}</div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button className={dialog?.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
            {dialog?.confirmLabel ?? 'Confirm'}
          </button>
        </div>
      </Modal>
    </UiContext.Provider>
  );
}

export function useUi() {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('useUi must be used inside UiProvider');
  return ctx;
}

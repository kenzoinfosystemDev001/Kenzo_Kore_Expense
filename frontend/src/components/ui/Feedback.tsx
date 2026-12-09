import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { cn } from './utils';
import { Modal } from './Modal';
import { Button } from './Button';
import { Textarea } from './Field';

/* ==========================================================================
   Toasts (non-blocking notifications) and confirm / prompt dialogs.
   Replaces window.alert / window.confirm / window.prompt across the app.
   ========================================================================== */

type ToastTone = 'success' | 'error' | 'warning' | 'info';
interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

interface PromptOptions extends ConfirmOptions {
  label?: string;
  placeholder?: string;
  /** Require non-empty input before confirming */
  required?: boolean;
}

interface FeedbackContextValue {
  toast: {
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    warning: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Resolves to the entered text, or null when cancelled */
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const toastStyles: Record<ToastTone, { icon: React.ReactNode; accent: string }> = {
  success: { icon: <CheckCircle2 className="text-success" />, accent: 'border-l-success' },
  error: { icon: <XCircle className="text-danger" />, accent: 'border-l-danger' },
  warning: { icon: <AlertTriangle className="text-warning" />, accent: 'border-l-warning' },
  info: { icon: <Info className="text-info" />, accent: 'border-l-info' },
};

type DialogState =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (v: string | null) => void }
  | null;

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [promptValue, setPromptValue] = useState('');
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);

  const push = useCallback(
    (tone: ToastTone, title: string, description?: string) => {
      const id = nextId.current++;
      setToasts(t => [...t.slice(-3), { id, tone, title, description }]);
      setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4500);
    },
    [dismiss],
  );

  const toast = React.useMemo(
    () => ({
      success: (t: string, d?: string) => push('success', t, d),
      error: (t: string, d?: string) => push('error', t, d),
      warning: (t: string, d?: string) => push('warning', t, d),
      info: (t: string, d?: string) => push('info', t, d),
    }),
    [push],
  );

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>(resolve => setDialog({ kind: 'confirm', options, resolve })),
    [],
  );

  const prompt = useCallback(
    (options: PromptOptions) =>
      new Promise<string | null>(resolve => {
        setPromptValue('');
        setDialog({ kind: 'prompt', options, resolve });
      }),
    [],
  );

  const close = (result: boolean) => {
    if (!dialog) return;
    if (dialog.kind === 'confirm') dialog.resolve(result);
    else dialog.resolve(result ? promptValue.trim() : null);
    setDialog(null);
  };

  const promptInvalid = dialog?.kind === 'prompt' && dialog.options.required && !promptValue.trim();

  return (
    <FeedbackContext.Provider value={{ toast, confirm, prompt }}>
      {children}

      {/* Toast stack */}
      <div
        className="fixed z-[70] bottom-4 right-4 left-4 sm:left-auto sm:w-96 flex flex-col gap-2 pointer-events-none"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map(t => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-lg border border-line border-l-4 bg-white px-4 py-3 shadow-raised animate-slide-up',
              toastStyles[t.tone].accent,
            )}
          >
            <span className="mt-0.5 shrink-0 [&_svg]:w-4 [&_svg]:h-4">{toastStyles[t.tone].icon}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{t.title}</p>
              {t.description && <p className="mt-0.5 text-[13px] text-muted break-words">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="shrink-0 rounded p-0.5 text-slate-400 hover:text-ink cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Confirm / prompt dialog */}
      <Modal
        open={!!dialog}
        onClose={() => close(false)}
        size="sm"
        title={dialog?.options.title}
        description={dialog?.kind === 'confirm' ? undefined : dialog?.options.description}
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>
              {dialog?.options.cancelLabel || 'Cancel'}
            </Button>
            <Button
              variant={dialog?.options.tone === 'danger' ? 'danger' : 'primary'}
              onClick={() => close(true)}
              disabled={!!promptInvalid}
            >
              {dialog?.options.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        {dialog?.kind === 'confirm' ? (
          <div className="text-sm text-muted">{dialog.options.description}</div>
        ) : dialog?.kind === 'prompt' ? (
          <div className="space-y-1.5">
            {dialog.options.label && <label className="block text-xs font-medium text-ink" htmlFor="feedback-prompt">{dialog.options.label}</label>}
            <Textarea
              id="feedback-prompt"
              value={promptValue}
              onChange={e => setPromptValue(e.target.value)}
              placeholder={dialog.options.placeholder}
              rows={3}
            />
          </div>
        ) : null}
      </Modal>
    </FeedbackContext.Provider>
  );
};

export const useFeedback = () => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used inside <FeedbackProvider>');
  return ctx;
};

/** Shorthand hooks */
export const useToast = () => useFeedback().toast;
export const useConfirm = () => useFeedback().confirm;

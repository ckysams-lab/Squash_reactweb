import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

const FeedbackContext = createContext(null);

const TOAST_STYLES = {
  success: {
    container: 'bg-white border-slate-200/90 border-l-4 border-l-emerald-500 text-slate-800',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600',
  },
  error: {
    container: 'bg-white border-slate-200/90 border-l-4 border-l-rose-500 text-slate-800',
    icon: XCircle,
    iconColor: 'text-rose-600',
  },
  warning: {
    container: 'bg-white border-slate-200/90 border-l-4 border-l-amber-500 text-slate-800',
    icon: AlertTriangle,
    iconColor: 'text-amber-600',
  },
  info: {
    container: 'bg-white border-slate-200/90 border-l-4 border-l-[#0B1B3A] text-slate-800',
    icon: Info,
    iconColor: 'text-[#0B1B3A]',
  },
};

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState('');

  const toastIdRef = useRef(0);
  const confirmResolverRef = useRef(null);
  const promptResolverRef = useRef(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((type, message, duration) => {
    if (!message) return;
    const id = ++toastIdRef.current;
    const ms = duration ?? (type === 'error' ? 5000 : 3500);
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    setTimeout(() => dismissToast(id), ms);
  }, [dismissToast]);

  const toast = React.useMemo(() => ({
    success: (msg, ms) => pushToast('success', msg, ms),
    error: (msg, ms) => pushToast('error', msg, ms),
    warning: (msg, ms) => pushToast('warning', msg, ms),
    info: (msg, ms) => pushToast('info', msg, ms),
  }), [pushToast]);

  const confirmDialog = useCallback((options) => {
    const opts = typeof options === 'string' ? { message: options } : (options || {});
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState({
        title: opts.title || '請確認操作',
        message: opts.message || '',
        confirmText: opts.confirmText || '確定',
        cancelText: opts.cancelText || '取消',
        danger: Boolean(opts.danger),
      });
    });
  }, []);

  const resolveConfirm = useCallback((result) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) resolver(result);
  }, []);

  const promptDialog = useCallback((options) => {
    const opts = typeof options === 'string' ? { message: options } : (options || {});
    return new Promise((resolve) => {
      promptResolverRef.current = resolve;
      setPromptValue(opts.defaultValue ?? '');
      setPromptError('');
      setPromptState({
        title: opts.title || '輸入資料',
        message: opts.message || '',
        placeholder: opts.placeholder || '',
        confirmText: opts.confirmText || '確定',
        cancelText: opts.cancelText || '取消',
        inputType: opts.inputType || 'text',
        required: Boolean(opts.required),
        validate: opts.validate || null,
      });
    });
  }, []);

  const cancelPrompt = useCallback(() => {
    const resolver = promptResolverRef.current;
    promptResolverRef.current = null;
    setPromptState(null);
    setPromptError('');
    if (resolver) resolver(null);
  }, []);

  const submitPrompt = useCallback((e) => {
    if (e) e.preventDefault();
    if (!promptState) return;
    if (promptState.required && !promptValue.trim()) {
      setPromptError('此欄位不能留空');
      return;
    }
    if (promptState.validate) {
      const err = promptState.validate(promptValue);
      if (err) {
        setPromptError(err);
        return;
      }
    }
    const resolver = promptResolverRef.current;
    promptResolverRef.current = null;
    setPromptState(null);
    setPromptError('');
    if (resolver) resolver(promptValue);
  }, [promptState, promptValue]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (promptState) cancelPrompt();
        else if (confirmState) resolveConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmState, promptState, cancelPrompt, resolveConfirm]);

  return (
    <FeedbackContext.Provider value={{ toast, confirmDialog, promptDialog }}>
      {children}

      {/* Toast Stack */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed top-4 right-4 z-[600] flex flex-col gap-2.5 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.type] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 px-4 py-3.5 rounded-xl border shadow-[0_8px_24px_-6px_rgba(11,27,58,0.14)] animate-in slide-in-from-right-5 fade-in duration-200 ${style.container}`}
            >
              <Icon size={18} className={`shrink-0 mt-0.5 ${style.iconColor}`} />
              <p className="text-sm font-medium flex-1 whitespace-pre-line leading-relaxed">{t.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="關閉通知"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm Dialog */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          className="fixed inset-0 z-[590] bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => resolveConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md p-6 sm:p-7 shadow-2xl border border-slate-200/90 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="confirm-dialog-title" className="text-lg font-bold text-[#0B1B3A] mb-2">{confirmState.title}</h3>
            <p className="text-sm font-normal text-slate-600 whitespace-pre-line leading-relaxed mb-6">
              {confirmState.message}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="px-4 py-2.5 rounded-xl font-medium text-sm bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`px-5 py-2.5 rounded-xl font-semibold text-sm text-white shadow-xs transition-colors ${
                  confirmState.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0B1B3A] hover:bg-[#132954]'
                }`}
              >
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prompt Dialog */}
      {promptState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="prompt-dialog-title"
          className="fixed inset-0 z-[595] bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={cancelPrompt}
        >
          <form
            onSubmit={submitPrompt}
            className="bg-white rounded-2xl w-full max-w-md p-6 sm:p-7 shadow-2xl border border-slate-200/90 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="prompt-dialog-title" className="text-lg font-bold text-[#0B1B3A] mb-1.5">{promptState.title}</h3>
            {promptState.message && (
              <p className="text-sm font-normal text-slate-500 whitespace-pre-line leading-relaxed mb-4">
                {promptState.message}
              </p>
            )}
            <input
              type={promptState.inputType}
              value={promptValue}
              onChange={(e) => {
                setPromptValue(e.target.value);
                if (promptError) setPromptError('');
              }}
              placeholder={promptState.placeholder}
              autoFocus
              className="w-full bg-white border border-slate-300 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 rounded-xl px-3.5 py-2.5 outline-none text-sm font-medium text-slate-800 transition-colors"
            />
            {promptError && (
              <p className="text-xs font-medium text-rose-600 mt-2">{promptError}</p>
            )}
            <div className="flex justify-end gap-2.5 mt-6">
              <button
                type="button"
                onClick={cancelPrompt}
                className="px-4 py-2.5 rounded-xl font-medium text-sm bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {promptState.cancelText}
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl font-semibold text-sm bg-[#0B1B3A] text-white hover:bg-[#132954] shadow-xs transition-colors"
              >
                {promptState.confirmText}
              </button>
            </div>
          </form>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
}

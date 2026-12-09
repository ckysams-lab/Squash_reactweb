import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

const FeedbackContext = createContext(null);

const TOAST_STYLES = {
  success: {
    container: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600',
  },
  error: {
    container: 'bg-rose-50 border-rose-200 text-rose-900',
    icon: XCircle,
    iconColor: 'text-rose-600',
  },
  warning: {
    container: 'bg-amber-50 border-amber-200 text-amber-900',
    icon: AlertTriangle,
    iconColor: 'text-amber-600',
  },
  info: {
    container: 'bg-blue-50 border-blue-200 text-blue-900',
    icon: Info,
    iconColor: 'text-blue-600',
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
      <div className="fixed top-5 right-5 z-[600] flex flex-col gap-3 max-w-sm w-[calc(100%-2.5rem)] pointer-events-none">
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.type] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 p-4 rounded-2xl border shadow-xl backdrop-blur-md animate-in slide-in-from-right-5 fade-in duration-200 ${style.container}`}
            >
              <Icon size={20} className={`shrink-0 mt-0.5 ${style.iconColor}`} />
              <p className="text-sm font-bold flex-1 whitespace-pre-line leading-relaxed">{t.message}</p>
              <button
                onClick={() => dismissToast(t.id)}
                className="p-1 rounded-lg opacity-60 hover:opacity-100 transition-opacity"
                aria-label="關閉通知"
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[590] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => resolveConfirm(false)}
        >
          <div
            className="bg-white rounded-[2rem] w-full max-w-md p-8 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-black text-slate-800 mb-3">{confirmState.title}</h3>
            <p className="text-sm font-semibold text-slate-600 whitespace-pre-line leading-relaxed mb-8">
              {confirmState.message}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="px-6 py-3 rounded-xl font-bold text-sm bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
              >
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`px-6 py-3 rounded-xl font-black text-sm text-white shadow-lg transition-all ${
                  confirmState.danger
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-200'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-blue-200'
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
          className="fixed inset-0 z-[595] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={cancelPrompt}
        >
          <form
            onSubmit={submitPrompt}
            className="bg-white rounded-[2rem] w-full max-w-md p-8 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-black text-slate-800 mb-2">{promptState.title}</h3>
            {promptState.message && (
              <p className="text-sm font-semibold text-slate-500 whitespace-pre-line leading-relaxed mb-5">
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
              className="w-full bg-slate-50 border-2 border-slate-200 focus:border-blue-500 focus:bg-white rounded-2xl px-4 py-3.5 outline-none font-bold text-slate-800 transition-all"
            />
            {promptError && (
              <p className="text-xs font-bold text-rose-600 mt-2">{promptError}</p>
            )}
            <div className="flex justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={cancelPrompt}
                className="px-6 py-3 rounded-xl font-bold text-sm bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors"
              >
                {promptState.cancelText}
              </button>
              <button
                type="submit"
                className="px-6 py-3 rounded-xl font-black text-sm bg-blue-600 text-white hover:bg-blue-700 shadow-lg shadow-blue-200 transition-all"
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

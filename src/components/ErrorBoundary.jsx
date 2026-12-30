// src/components/ErrorBoundary.jsx — 全站防白屏錯誤邊界（支援舊版 Chunk 自動清快取重載）
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { clearAllAppCaches, isChunkLoadError } from '../utils/appUpdater';

const BOUNDARY_CHUNK_RELOAD_KEY = 'squash_pro_boundary_chunk_reload_ts';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || '未知的前端畫面錯誤',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught rendering error:', error, errorInfo);
    if (isChunkLoadError(error)) {
      let lastTs = 0;
      try {
        lastTs = Number(window.sessionStorage?.getItem(BOUNDARY_CHUNK_RELOAD_KEY) || 0);
      } catch {
        lastTs = 0;
      }
      if (Date.now() - lastTs > 15000) {
        try {
          window.sessionStorage?.setItem(BOUNDARY_CHUNK_RELOAD_KEY, String(Date.now()));
        } catch {
          // ignore
        }
        clearAllAppCaches().finally(() => {
          window.location.reload();
        });
      }
    }
  }

  handleReload = async () => {
    this.setState({ hasError: false, errorMessage: '' });
    await clearAllAppCaches();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f5f6fa] flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-lg max-w-md w-full p-7 text-center space-y-5">
            <div className="w-12 h-12 mx-auto rounded-xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#0B1B3A]">畫面載入發生意外</h2>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed">
                系統已自動攔截異常，您的資料庫內容安全無虞。請點擊下方按鈕重新載入頁面。
              </p>
              {this.state.errorMessage && (
                <p className="mt-3 text-[11px] font-mono bg-slate-50 border border-slate-200/80 text-slate-500 p-3 rounded-xl break-all">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-3 px-5 bg-[#0B1B3A] text-white rounded-xl font-semibold text-sm hover:bg-[#132954] shadow-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              <RotateCcw size={15} /> 重新載入系統
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

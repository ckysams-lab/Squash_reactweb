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
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-bold">
          <div className="bg-white border border-slate-200 rounded-[2rem] shadow-xl max-w-md w-full p-8 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle size={34} />
            </div>
            <div>
              <h2 className="text-2xl font-black text-slate-800">畫面載入發生意外</h2>
              <p className="text-sm text-slate-500 mt-2">
                系統已自動攔截異常，您的資料庫內容安全無虞。請點擊下方按鈕重新載入頁面。
              </p>
              {this.state.errorMessage && (
                <p className="mt-3 text-[11px] font-mono bg-slate-100 text-slate-500 p-3 rounded-xl break-all">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-3.5 px-6 bg-blue-600 text-white rounded-2xl font-black text-sm hover:bg-blue-700 shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <RotateCcw size={16} /> 重新載入系統
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

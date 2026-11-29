import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    // If caused by external DOM translation mutation or dev hot-reload hook mismatch, reload cleanly
    const msg = error?.message || '';
    if (
      msg.includes('removeChild') ||
      msg.includes('insertBefore') ||
      msg.includes('not a child of this node') ||
      msg.includes('Rendered more hooks') ||
      msg.includes('Rendered fewer hooks')
    ) {
      try {
        const lastAutoReload = sessionStorage.getItem('last_auto_reload_time');
        const now = Date.now();
        // Prevent infinite reload loops (allow at most once every 5 seconds)
        if (!lastAutoReload || now - Number(lastAutoReload) > 5000) {
          sessionStorage.setItem('last_auto_reload_time', String(now));
          window.location.reload();
          return { hasError: false, error: null };
        }
      } catch { }
    }
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReset = () => {
    try {
      localStorage.removeItem('companyStockAuth');
      localStorage.removeItem('companyStockAuth');
      localStorage.removeItem('companyStockPermissions');
      localStorage.removeItem('companyStockNavVisibility');
    } catch { }
    this.setState({ hasError: false, error: null });
    window.location.href = '/login';
  };

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-soft border border-ink-100">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <AlertTriangle size={28} />
            </div>
            <h2 className="text-xl font-bold text-ink-900">Something went wrong</h2>
            <p className="mt-2 text-sm text-ink-500">
              An unexpected error occurred while displaying this page.
            </p>
            {this.state.error?.message && (
              <div className="mt-4 rounded-lg bg-ink-50 p-3 text-left font-mono text-xs text-red-600 break-words">
                {this.state.error.message}
              </div>
            )}
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50 transition"
              >
                <RefreshCw size={15} /> Reload Page
              </button>
              <button
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition"
              >
                <Home size={15} /> Go to Dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

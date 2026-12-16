import { useEffect, useRef } from 'react';

/**
 * Subscribe to real-time MongoDB Atlas cross-host change events ('db:changed')
 * dispatched by AuthContext's SSE stream, plus silent tab-refocus sync.
 *
 * Keeps localhost and Aletcloud browser sessions automatically up to date whenever
 * either host creates, edits, or deletes documents in shared MongoDB Atlas.
 */
export default function useLiveSync(collections = '*', onRefresh, options = {}) {
  const { debounceMs = 350, enabled = true } = options;
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  const collectionsKey = Array.isArray(collections) ? collections.join(',') : String(collections || '*');

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    const allowed =
      collectionsKey === '*'
        ? null
        : new Set(
            collectionsKey
              .split(',')
              .map((c) => c.trim())
              .filter(Boolean)
          );

    let timer = null;
    let lastRunAt = 0;

    const triggerRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        lastRunAt = Date.now();
        try {
          refreshRef.current?.();
        } catch {}
      }, debounceMs);
    };

    const handleDbChanged = (event) => {
      const coll = event?.detail?.collection;
      if (!allowed || !coll || allowed.has(coll)) {
        triggerRefresh();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRunAt > 3000) {
        triggerRefresh();
      }
    };

    window.addEventListener('db:changed', handleDbChanged);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('db:changed', handleDbChanged);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [collectionsKey, debounceMs, enabled]);
}


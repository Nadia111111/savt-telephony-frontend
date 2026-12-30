'use client';

import { useEffect, useRef } from 'react';

export type UseAutoRefreshOptions = {
  enabled?: boolean;
  intervalMs: number;
  refreshOnFocus?: boolean;
  minFocusGapMs?: number;
};

/**
 * Periodically runs a silent refresh callback while the tab is visible
 * and triggers an immediate refresh when the tab becomes visible or gains focus.
 */
export function useAutoRefresh(
  callback: () => void | Promise<unknown>,
  {
    enabled = true,
    intervalMs,
    refreshOnFocus = true,
    minFocusGapMs = 2000,
  }: UseAutoRefreshOptions
) {
  const callbackRef = useRef(callback);
  const lastRunRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    const run = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      lastRunRef.current = Date.now();
      try {
        await callbackRef.current();
      } finally {
        inFlightRef.current = false;
      }
    };

    const timer =
      intervalMs > 0
        ? window.setInterval(() => {
            void run();
          }, intervalMs)
        : null;

    const handleVisibilityOrFocus = () => {
      if (!refreshOnFocus) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastRunRef.current < minFocusGapMs) return;
      void run();
    };

    if (refreshOnFocus) {
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
      window.addEventListener('focus', handleVisibilityOrFocus);
    }

    return () => {
      if (timer !== null) window.clearInterval(timer);
      if (refreshOnFocus) {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
        window.removeEventListener('focus', handleVisibilityOrFocus);
      }
    };
  }, [enabled, intervalMs, refreshOnFocus, minFocusGapMs]);
}

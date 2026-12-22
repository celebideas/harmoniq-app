import { useState, useRef, useCallback, useEffect } from 'react';

export interface ToastController {
  toastMessage: string | null;
  showToast: (message: string, durationMs?: number) => void;
  clearToast: () => void;
}

/**
 * Centralized toast notification state with single-timer cancellation
 * so rapid consecutive notifications never clear a newer toast prematurely.
 */
export function useToast(defaultDurationMs = 3200): ToastController {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearToast = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToastMessage(null);
  }, []);

  const showToast = useCallback(
    (message: string, durationMs = defaultDurationMs) => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setToastMessage(message);
      if (durationMs > 0) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setToastMessage(null);
        }, durationMs);
      }
    },
    [defaultDurationMs]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {
    toastMessage,
    showToast,
    clearToast,
  };
}

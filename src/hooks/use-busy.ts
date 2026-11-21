"use client";
import { useCallback, useRef, useState } from "react";

/** Track which action is running so only its button shows a spinner, and block double submits. */
export function useBusy() {
  const [key, setKey] = useState<string | null>(null);
  const running = useRef(false);

  const run = useCallback(async <T,>(k: string, fn: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setKey(k);
    try {
      return await fn();
    } finally {
      running.current = false;
      setKey(null);
    }
  }, []);

  return { run, busy: key !== null, isBusy: useCallback((k: string) => key === k, [key]) };
}

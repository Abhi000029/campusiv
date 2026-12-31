import { useEffect, useState } from "react";

/**
 * Returns whole seconds remaining until a target epoch timestamp (ms).
 */
export function useCountdown(targetEpochMs: number | null): number {
  const computeRemaining = (target: number | null) => {
    if (!target) return 0;
    return Math.max(0, Math.ceil((target - Date.now()) / 1000));
  };

  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    computeRemaining(targetEpochMs)
  );

  useEffect(() => {
    setSecondsLeft(computeRemaining(targetEpochMs));
    if (!targetEpochMs) return;

    const interval = window.setInterval(() => {
      const next = computeRemaining(targetEpochMs);
      setSecondsLeft(next);
      if (next <= 0) {
        window.clearInterval(interval);
      }
    }, 500);

    return () => window.clearInterval(interval);
  }, [targetEpochMs]);

  return secondsLeft;
}

export function formatMmSs(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

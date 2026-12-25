import { useEffect, useState } from 'react';

/** Seconds until `expiresAt`, measured with the server's clock because the phone's may be wrong. */
export function secondsUntil(expiresAt: string, serverTime: string, receivedAt: number, now: number): number {
  const serverNow = Date.parse(serverTime) + (now - receivedAt);
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - serverNow) / 1000));
}

export const showTimer = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** Counts down to `expiresAt`. Null when there is nothing to count down to. */
export function useSecondsLeft(expiresAt: string | null, serverTime: string | null, receivedAt: number): number | null {
  const read = () => (expiresAt && serverTime ? secondsUntil(expiresAt, serverTime, receivedAt, performance.now()) : null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return read();
}

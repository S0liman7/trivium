import { useEffect, useState } from 'react';

const PREFIX = 'trivium.';

function read<T>(key: string): T | null {
  try {
    const text = sessionStorage.getItem(PREFIX + key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private windows can refuse. Then a refresh forgets the value, and nothing else breaks.
  }
}

/** State that survives a refresh, in this browser tab only. Phones often reload a tab in the background. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => read<T>(key) ?? initial);
  useEffect(() => write(key, value), [key, value]);
  return [value, setValue] as const;
}

/** After a booking the next one starts empty. */
export function forgetBooking(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}

/** A random id. crypto.randomUUID is missing when a phone opens the site over plain http. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/**
 * The same id as long as the same seats are being paid for, so pressing Pay again after a lost
 * connection finds the first booking instead of making a second one.
 */
export function paymentId(seats: string): string {
  const last = read<{ seats: string; id: string }>('payment');
  if (last?.seats === seats) return last.id;
  const id = randomId();
  write('payment', { seats, id });
  return id;
}

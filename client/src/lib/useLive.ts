import { useCallback, useEffect, useRef, useState } from 'react';
import { get, toApiError } from './api';
import type { ApiError } from './api';

export type Live<T> = {
  /** The last good answer. It stays while a refresh fails. */
  data: T | null;
  error: ApiError | null;
  /** When `data` arrived, on this device's own running clock (performance.now). */
  receivedAt: number;
  /** Asks again now. Resolves once the answer is in, with false when the server can't be reached. */
  reload: () => Promise<boolean>;
  /** Puts in a newer answer that came with another request. */
  update: (data: T) => void;
};

type State<T> = { url: string | null; data: T | null; error: ApiError | null; receivedAt: number };

const serverTime = (data: unknown): string => (data as { serverTime?: string } | null)?.serverTime ?? '';

/**
 * Loads something from the API and keeps it fresh while the page is visible. Pass null to load
 * nothing. After a connection problem it keeps trying every few seconds.
 */
export function useLive<T>(url: string | null, refreshSeconds = Infinity): Live<T> {
  const [state, setState] = useState<State<T>>({ url, data: null, error: null, receivedAt: 0 });
  const load = useRef<() => Promise<boolean>>(async () => true);

  const accept = useCallback((from: string | null, data: T) => {
    setState((last) => {
      // Answers can arrive in another order than they were asked for. The server's clock decides.
      if (last.url === from && serverTime(data) < serverTime(last.data)) return last;
      return { url: from, data, error: null, receivedAt: performance.now() };
    });
  }, []);

  useEffect(() => {
    if (url === null) {
      setState({ url, data: null, error: null, receivedAt: 0 });
      return;
    }
    const stop = new AbortController();
    let timer: number | undefined;
    let turn = 0;
    let failed = false;

    load.current = async () => {
      const mine = ++turn;
      window.clearTimeout(timer);
      let wait = refreshSeconds;
      let reached = true;
      try {
        accept(url, await get<T>(url, stop.signal));
      } catch (problem) {
        if (stop.signal.aborted) return true; // nobody is waiting for it any more
        const error = toApiError(problem);
        reached = !error.isConnectionProblem;
        wait = reached ? Infinity : 3;
        setState((last) => ({ url, data: last.url === url ? last.data : null, error, receivedAt: last.receivedAt }));
      }
      failed = !reached;
      if (!stop.signal.aborted && mine === turn && wait !== Infinity) {
        timer = window.setTimeout(() => {
          if (!document.hidden) void load.current();
        }, wait * 1000);
      }
      return reached;
    };
    const onVisible = () => {
      if (!document.hidden && (failed || refreshSeconds !== Infinity)) void load.current();
    };

    void load.current();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [url, refreshSeconds, accept]);

  const reload = useCallback(() => load.current(), []);
  const update = useCallback((data: T) => accept(url, data), [accept, url]);
  const current = state.url === url ? state : { data: null, error: null, receivedAt: 0 };
  return { data: current.data, error: current.error, receivedAt: current.receivedAt, reload, update };
}

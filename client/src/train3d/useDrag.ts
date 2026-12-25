import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

/** Follows a mouse button or finger that is held down, also outside of the picture. */
export function useDrag(onMove: (dx: number, dy: number) => void, onEnd: () => void = () => {}) {
  const latest = useRef({ onMove, onEnd });
  latest.current = { onMove, onEnd };
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);
  return {
    onPointerDown: (event: ReactPointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const { pointerId } = event;
      let [x, y] = [event.clientX, event.clientY];
      const listen = new AbortController();
      const move = (moved: PointerEvent) => {
        if (moved.pointerId !== pointerId) return;
        latest.current.onMove(moved.clientX - x, moved.clientY - y);
        [x, y] = [moved.clientX, moved.clientY];
      };
      const end = (ended: PointerEvent) => {
        if (ended.pointerId !== pointerId) return;
        listen.abort();
        latest.current.onEnd();
      };
      stop.current = () => listen.abort();
      window.addEventListener('pointermove', move, { signal: listen.signal });
      window.addEventListener('pointerup', end, { signal: listen.signal });
      window.addEventListener('pointercancel', end, { signal: listen.signal });
    },
  };
}

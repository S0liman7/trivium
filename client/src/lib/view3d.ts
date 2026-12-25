import { useState } from 'react';

/** What the browser can do: 3D with a graphics chip, 3D that would be slow, or no 3D at all. */
type Graphics = 'good' | 'slow' | 'none';

function testGraphics(): Graphics {
  const open = (options?: WebGLContextAttributes) => {
    const context = document.createElement('canvas').getContext('webgl2', options);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  };
  try {
    return open({ failIfMajorPerformanceCaveat: true }) ? 'good' : open() ? 'slow' : 'none';
  } catch {
    return 'none';
  }
}

let known: Graphics | undefined;
export const graphics = (): Graphics => (known ??= testGraphics());

/** Seats and tickets can be shown in 3D or flat. Both do exactly the same. */
export type View3D = '3d' | 'flat';

function lastChoice(key: string): View3D | null {
  try {
    const choice = localStorage.getItem(key);
    return choice === null ? null : choice === '3d' ? '3d' : 'flat';
  } catch {
    return null;
  }
}

/** 3D where it works well, unless the passenger prefers it flat. The choice is remembered on this device. */
export function useView3D(what: 'seat' | 'ticket') {
  const key = `trivium-${what}-view`;
  const [choice, setChoice] = useState(() => lastChoice(key));
  const [isBroken, setIsBroken] = useState(false);
  const canChoose = graphics() !== 'none';
  const usual = graphics() === 'good' ? '3d' : 'flat';
  return {
    view: !canChoose || isBroken ? 'flat' : (choice ?? usual),
    canChoose,
    isBroken,
    choose(view: View3D) {
      setIsBroken(false);
      setChoice(view);
      try {
        localStorage.setItem(key, view);
      } catch {
        // Then it is only remembered until the page is closed.
      }
    },
    /** The 3D view failed. The flat one takes over; choosing 3D again tries again. */
    giveUp: () => setIsBroken(true),
  };
}

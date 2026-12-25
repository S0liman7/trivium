import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useMedia } from '../lib/useMedia';
import { fetchEarly } from '../train3d/files';
import type { Train3DProps } from '../train3d/Train3D';
import { CatchBroken } from '../ui/CatchBroken';
import { Loading } from '../ui/page';

/**
 * Loads the 3D train when it is first shown. Three.js is larger than the rest of the site together,
 * so nobody has to download it before they need it.
 */
export function TrainStage(props: Omit<Train3DProps, 'ready' | 'onReady'>) {
  // Made anew every time, so choosing 3D again after a failed download really tries again.
  const [Train3D] = useState(() => lazy(() => (fetchEarly(), import('../train3d/Train3D'))));
  const [ready, setReady] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const lastOpened = useRef(props.opened);
  const still = useMedia('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    // On a phone the picture is often half behind the bar at the bottom, or above the strip that was tapped.
    if (lastOpened.current !== props.opened) stage.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'instant' : 'smooth' });
    lastOpened.current = props.opened;
  }, [props.opened, still]);

  return (
    <CatchBroken onBroken={props.onBroken}>
      <div ref={stage} className="stage" data-ready={ready}>
        {!ready && (
          <div className="stage-waiting">
            <Loading>Loading the 3D train…</Loading>
          </div>
        )}
        <Suspense fallback={null}>
          <Train3D {...props} ready={ready} onReady={() => setReady(true)} />
        </Suspense>
      </div>
    </CatchBroken>
  );
}

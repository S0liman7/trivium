import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Trip } from '../lib/api';
import { useMedia } from '../lib/useMedia';
import { graphics } from '../lib/view3d';
import { fetchEarly, LANDSCAPE } from '../train3d/files';
import { CatchBroken } from '../ui/CatchBroken';
import { PauseIcon, PlayIcon } from '../ui/icons';
import { FlatRide } from './FlatRide';
import { layLine, timeAfter } from './line';
import { Ride } from './ride';
import { loadWorld, onMap } from './world';
import type { World } from './world';

/**
 * A small train on its way across the map. The flat map is there at once, and stays where 3D does not
 * work. The page below says the same in words.
 */
export function RideStage({ trip }: { trip: Trip }) {
  const { from, to } = trip;
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [world, setWorld] = useState<World | null>(null);
  const [is3D, setIs3D] = useState(() => graphics() === 'good');
  const [Ride3D] = useState(() => lazy(() => (fetchEarly(LANDSCAPE), import('./Ride3D'))));
  const [ready, setReady] = useState(false);
  // Without movement the train stands somewhere on the way, so it can be seen what the picture is about.
  const [ride] = useState(() => new Ride(still ? 0.35 : 0));

  useEffect(() => {
    let isGone = false;
    loadWorld().then((loaded) => isGone || setWorld(loaded));
    return () => {
      isGone = true;
      if (ride.isMoving) ride.stop();
    };
  }, [ride]);

  const isShown = world !== null && (ready || !is3D);
  useEffect(() => {
    if (!isShown || still) return;
    const timer = setTimeout(ride.startItself, 900); // a moment to see the whole way
    return () => clearTimeout(timer);
  }, [isShown, still, ride]);

  const [startX, startY, endX, endY] = [from.latitude, from.longitude, to.latitude, to.longitude];
  const line = useMemo(() => {
    if (!world || startX === null || startY === null || endX === null || endY === null) return null;
    return layLine(onMap(startX, startY), onMap(endX, endY), world.coasts);
  }, [world, startX, startY, endX, endY]);

  if (startX === null || startY === null || endX === null || endY === null) return null; // not on the map yet
  if (startX === endX && startY === endY) return null; // no way to show between two stations in one place
  return (
    <section aria-label="The way on the map" className="ride">
      {world && line && (
        <>
          <FlatRide trip={trip} world={world} line={line} ride={ride} isCovered={is3D && ready} />
          {is3D && (
            <CatchBroken onBroken={() => setIs3D(false)}>
              <Suspense fallback={null}>
                <Ride3D trip={trip} world={world} line={line} ride={ride} still={still} ready={ready} onReady={() => setReady(true)} onBroken={() => setIs3D(false)} />
              </Suspense>
            </CatchBroken>
          )}
          <Controls trip={trip} ride={ride} />
        </>
      )}
    </section>
  );
}

function Controls({ trip, ride }: { trip: Trip; ride: Ride }) {
  const at = useSyncExternalStore(ride.listen, () => ride.at);
  const isMoving = useSyncExternalStore(ride.listen, () => ride.isMoving);
  const time = timeAfter(trip.departure.time, at * trip.durationMinutes);
  return (
    <div className="ride-column">
      <div className="ride-controls">
        <button type="button" className="ride-button" onClick={() => (isMoving ? ride.stop() : ride.start())}>
          {isMoving ? <PauseIcon /> : <PlayIcon />}
          <span className="sr-only">{isMoving ? 'Stop the train' : at === 1 ? 'Start the train again' : 'Start the train'}</span>
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step="any"
          value={at}
          onChange={(event) => ride.goTo(Number(event.target.value))}
          aria-label="Move the train along the line"
          aria-valuetext={`${time}, ${Math.round(at * 100)}% of the way`}
          className="ride-slider"
          style={{ '--at': at } as React.CSSProperties}
        />
      </div>
    </div>
  );
}

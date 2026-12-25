import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Trip } from '../lib/api';
import { pointAt } from './line';
import type { Line } from './line';
import type { Ride } from './ride';
import { putSigns, Signs } from './Signs';
import type { Point, World } from './world';

type Props = { trip: Trip; world: World; line: Line; ride: Ride; isCovered: boolean };

/** Room for the signs, the heading above and the controls below, in pixels. */
const ROOM = { top: 92, bottom: 92, side: 72 };

/** The map from straight above, with a short thick line for the train. */
export function FlatRide({ trip, world, line, ride, isCovered }: Props) {
  const view = useRef<HTMLDivElement>(null);
  const signs = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const at = useSyncExternalStore(ride.listen, () => (isCovered ? 0 : ride.at));

  useLayoutEffect(() => {
    const measure = () => setSize({ width: view.current!.clientWidth, height: view.current!.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(view.current!);
    measure();
    return () => observer.disconnect();
  }, []);

  const way = line.points.slice(1, -1);
  const [left, right] = [Math.min(...way.map(({ x }) => x)), Math.max(...way.map(({ x }) => x))];
  const [top, bottom] = [Math.min(...way.map(({ y }) => y)), Math.max(...way.map(({ y }) => y))];
  const side = Math.min(ROOM.side, size.width * 0.13);
  const scale = Math.max(0.01, Math.min((size.width - 2 * side) / (right - left), (size.height - ROOM.top - ROOM.bottom) / (bottom - top)));
  const corner = {
    x: (left + right) / 2 - size.width / 2 / scale,
    y: (top + bottom) / 2 - (size.height + ROOM.top - ROOM.bottom) / 2 / scale,
  };
  const inPicture = ({ x, y }: Point): Point => ({ x: (x - corner.x) * scale, y: (y - corner.y) * scale });

  useLayoutEffect(() => {
    const [from, to, train] = [0, line.length, at * line.length].map((distance) => inPicture(pointAt(line, distance))) as [Point, Point, Point];
    putSigns(signs.current!, { from, to, train }, trip, at, size.width, size.height);
  });

  const box = `${corner.x} ${corner.y} ${size.width / scale} ${size.height / scale}`;
  const part = (start: number, end: number) => {
    const inside = line.points.filter((_, i) => line.distances[i]! > start && line.distances[i]! < end);
    return [pointAt(line, start), ...inside, pointAt(line, end)].map(({ x, y }) => `${x},${y}`).join(' ');
  };
  const half = Math.max(line.length * 0.05, 17 / scale);
  return (
    <div ref={view} className="ride-view" data-covered={isCovered}>
      {size.width > 0 && (
        <>
          {/* The land never changes, so it has a picture of its own. */}
          <svg viewBox={box} className="ride-land" aria-hidden="true">
            <path d={world.path} />
          </svg>
          <svg viewBox={box} className="ride-line" aria-hidden="true">
            <polyline points={part(-half, line.length + half)} />
            <polyline points={part(0, at * line.length)} data-part="passed" />
            {[0, line.length].map((distance) => {
              const { x, y } = pointAt(line, distance);
              return <circle key={distance} cx={x} cy={y} r={8 / scale} />;
            })}
            <polyline points={part(at * line.length - half, at * line.length + half)} data-part="train" />
          </svg>
        </>
      )}
      <Signs ref={signs} trip={trip} />
    </div>
  );
}

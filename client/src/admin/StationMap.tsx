import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Place } from '../lib/api';
import { loadWorld, onMap } from '../trip/world';
import type { Point, World } from '../trip/world';
import type { AdminRoute } from './api';

const RATIO = 4 / 3;
const SMALLEST = 250; // about 280 km from side to side, so a lone station still has land around it
const MIDDLE_OF_TURKIYE = { latitude: 39, longitude: 35 };

type Position = { latitude: number; longitude: number };
const placed = (place: Place): Point[] => (place.latitude === null || place.longitude === null ? [] : [onMap(place.latitude, place.longitude)]);

type Props = {
  stations: Place[];
  routes?: AdminRoute[];
  /** A position that is being typed. */
  marked?: Position | null;
};

/** Where the stations are and which of them have a line. The list beside it says the same in words. */
export function StationMap({ stations, routes = [], marked = null }: Props) {
  const [world, setWorld] = useState<World | null>(null);
  useEffect(() => {
    void loadWorld().then(setWorld);
  }, []);

  const mark = marked && onMap(marked.latitude, marked.longitude);
  const points = [...stations.flatMap(placed), ...(mark ? [mark] : [])];
  if (points.length === 0) points.push(onMap(MIDDLE_OF_TURKIYE.latitude, MIDDLE_OF_TURKIYE.longitude));
  const [left, right] = [Math.min(...points.map(({ x }) => x)), Math.max(...points.map(({ x }) => x))];
  const [top, bottom] = [Math.min(...points.map(({ y }) => y)), Math.max(...points.map(({ y }) => y))];
  const width = Math.max(right - left, (bottom - top) * RATIO, SMALLEST) * 1.5;
  // A little more room at the top, because the signs stand above their stations.
  const corner = { x: (left + right - width) / 2, y: (top + bottom - (width / RATIO) * 1.1) / 2 };
  const dot = width / 85;

  return (
    <div aria-hidden="true" className="station-map">
      <svg viewBox={`${corner.x} ${corner.y} ${width} ${width / RATIO}`}>
        <path d={world?.path} className="station-map-land" />
        {routes.map(({ id, from, to }) => {
          const [a, b] = [...placed(from), ...placed(to)];
          return a && b && <line key={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        {stations.flatMap(placed).map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r={dot} />
        ))}
        {mark && <circle cx={mark.x} cy={mark.y} r={dot * 1.4} data-marked="true" />}
      </svg>
      {stations.map((station) => {
        const [point] = placed(station);
        if (!point) return null;
        const at = { '--x': (point.x - corner.x) / width, '--y': ((point.y - corner.y) * RATIO) / width } as CSSProperties;
        return (
          <span key={station.code} style={at}>
            {station.code}
          </span>
        );
      })}
    </div>
  );
}

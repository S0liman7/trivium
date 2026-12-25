import { isOnLand } from './world';
import type { Point } from './world';

/** A railway line on the map. Distances are measured along it: 0 is the first station, `length` the second. */
export type Line = {
  /** Close together, from a little before the first station to a little after the second. */
  points: Point[];
  /** How far along the line each of them is. */
  distances: number[];
  length: number;
};
/** Heading 0 is east, a quarter turn is south. */
export type Spot = Point & { heading: number };

const PIECES = 200;
/** How far the track goes on behind both stations, so that half a train finds room there. */
export const BEYOND = 0.16;

const between = (a: Point, b: Point, share: number): Point => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
const far = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** Two gentle bends, first to one side and then to the other. */
function bend(from: Point, to: Point, side: 1 | -1): Line {
  const [along, across] = [{ x: to.x - from.x, y: to.y - from.y }, { x: from.y - to.y, y: to.x - from.x }];
  const guide = (share: number, out: number) => ({ x: from.x + along.x * share + across.x * out * side, y: from.y + along.y * share + across.y * out * side });
  const [first, second] = [guide(0.3, 0.2), guide(0.7, -0.2)];
  const curve = Array.from({ length: PIECES + 1 }, (_, i) => {
    const t = i / PIECES;
    const [a, b, c] = [between(from, first, t), between(first, second, t), between(second, to, t)];
    return between(between(a, b, t), between(b, c, t), t);
  });

  const distances = [0];
  for (let i = 1; i < curve.length; i += 1) distances.push(distances[i - 1]! + far(curve[i - 1]!, curve[i]!));
  const length = distances.at(-1)!;
  const beyond = length * BEYOND;
  const before = between(curve[0]!, curve[1]!, -beyond / distances[1]!);
  const after = between(curve.at(-1)!, curve.at(-2)!, -beyond / (length - distances.at(-2)!));
  return { points: [before, ...curve, after], distances: [-beyond, ...distances, length + beyond], length };
}

/** A line between two stations. Of the two ways to bend it, the one with less water under it. */
export function layLine(from: Point, to: Point, coasts: Point[][]): Line {
  const wet = (line: Line) => line.points.filter((point, i) => i % 10 === 0 && !isOnLand(point, coasts)).length;
  const [one, other] = [bend(from, to, 1), bend(from, to, -1)];
  return wet(one) <= wet(other) ? one : other;
}

export function pointAt({ points, distances }: Line, distance: number): Point {
  let [low, high] = [0, points.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (distances[middle]! <= distance) low = middle;
    else high = middle;
  }
  return between(points[low]!, points[high]!, (distance - distances[low]!) / (distances[high]! - distances[low]!));
}

/**
 * Puts a car on the line. Its two bogies stand on the track, `front` and `back` from its middle, and
 * the car lies straight between them. That is how a train bends.
 */
export function placeCar(line: Line, middle: number, front: number, back: number): Spot {
  const [a, b] = [pointAt(line, middle + front), pointAt(line, middle - back)];
  return { ...between(b, a, back / (front + back)), heading: Math.atan2(a.y - b.y, a.x - b.x) };
}

/** The time at a place on the way: 22:00 and 125 minutes later is 00:05. Türkiye has no summer time. */
export function timeAfter(time: string, minutes: number): string {
  const [hours, rest] = time.split(':').map(Number) as [number, number];
  const total = (hours * 60 + rest + Math.round(minutes)) % 1440;
  return [Math.floor(total / 60), total % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

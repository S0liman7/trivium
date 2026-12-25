/** Where the walk along the train stops. It starts with the whole train, before the first of these. */
export type Stop = { at: 'front' } | { at: 'carriage'; index: number } | { at: 'seat'; index: number };

const clamp = (value: number, from: number, to: number) => Math.min(to, Math.max(from, value));

/**
 * The stop that is nearest to where the visitor has scrolled: 0 is the top of the page, 1 the first
 * stop. `stops` says how far down the page each of them is, in pixels.
 */
export function nearestStop(scrolled: number, stops: number[]): number {
  return stops.filter((top, i) => scrolled >= (top + (stops[i - 1] ?? 0)) / 2).length;
}

/** Where the camera is, such as 1.5 halfway from the first stop to the second, and how many stops it passes in a second. */
export type Walking = { place: number; speed: number };

const HASTE = 4.5;
/**
 * Moves the camera on towards a stop. It arrives by itself, so it never waits halfway, wherever the
 * scrolling ends. When the visitor scrolls on before it is there, it goes on without a halt.
 */
export function walkTo(stop: number, { place, speed }: Walking, seconds: number): Walking {
  const away = place - stop;
  const pull = (speed + HASTE * away) * seconds;
  const fade = Math.exp(-HASTE * seconds);
  const next = { place: stop + (away + pull) * fade, speed: (speed - HASTE * pull) * fade };
  const isThere = Math.abs(next.place - stop) < 0.01 && Math.abs(next.speed) < 0.1;
  return isThere ? { place: stop, speed: 0 } : next;
}

const WAY = 125;
const SECONDS = 5.5;
/** How many metres the arriving train still has to go. It brakes evenly until it stands still. */
export const metresToGo = (seconds: number) => WAY * clamp(1 - seconds / SECONDS, 0, 1) ** 2;

/** [2, 3, 4] -> "Carriages 2 to 4", [1] -> "Carriage 1" */
export function carriageList(numbers: number[]): string {
  const [first, last] = [numbers[0], numbers.at(-1)];
  if (numbers.length < 2) return `Carriage ${first ?? ''}`;
  const isRow = numbers.length > 2 && numbers.every((number, i) => number === first! + i);
  return `Carriages ${isRow ? first : numbers.slice(0, -1).join(', ')} ${isRow ? 'to' : 'and'} ${last}`;
}

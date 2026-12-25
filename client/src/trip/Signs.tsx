import type { Trip } from '../lib/api';
import { count } from '../lib/format';
import { City } from '../ui/page';
import { timeAfter } from './line';
import type { Point } from './world';

/** The signs over the map: both stations, and the time at the train. */
export function Signs({ trip, ref }: { trip: Trip; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} aria-hidden="true" className="ride-signs">
      <p data-at="from" className="ride-sign">
        <City>{trip.from.city}</City> <span className="ride-sign-time">{trip.departure.time}</span>
      </p>
      <p data-at="to" className="ride-sign">
        <City>{trip.to.city}</City>{' '}
        <span className="ride-sign-time">
          {trip.arrival.time}
          {trip.dayOffset > 0 && <span className="ride-sign-day">+{count(trip.dayOffset, 'day')}</span>}
        </span>
      </p>
      <p data-at="train" className="ride-time" />
    </div>
  );
}

const EDGE = 8;

/** Puts the signs above their places, which are given in pixels. `at` is where the train is, from 0 to 1. */
export function putSigns(signs: HTMLElement, places: Record<'from' | 'to' | 'train', Point>, trip: Trip, at: number, width: number, height: number): void {
  const time = signs.querySelector<HTMLElement>('.ride-time')!;
  const text = timeAfter(trip.departure.time, at * trip.durationMinutes);
  if (time.textContent !== text) time.textContent = text;
  // All sizes are read before the first sign moves. Otherwise the browser lays out the page again for each of them.
  const all = [...signs.children].map((sign) => ({ sign: sign as HTMLElement, wide: (sign as HTMLElement).offsetWidth, high: (sign as HTMLElement).offsetHeight }));
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  for (const { sign, wide, high } of all) {
    const name = sign.dataset.at as keyof typeof places;
    const { x, y } = places[name];
    const post = name === 'train' ? 16 : 30;
    const left = Math.min(Math.max(x - wide / 2, EDGE), width - wide - EDGE);
    const top = y - high - post;
    const [right, bottom] = [left + wide, top + high];
    // The time at the train comes last. Close to a station it makes way for the sign there, which says the time as well.
    const isFree = placed.every((other) => left > other.right || right < other.left || top > other.bottom || bottom < other.top);
    const isSeen = x > 0 && x < width && y - high - post > 0 && y < height && isFree;
    if (isSeen) placed.push({ left, top, right, bottom });
    sign.style.visibility = isSeen ? 'visible' : 'hidden';
    sign.style.transform = `translate(${left}px, ${top}px)`;
    sign.style.setProperty('--post', `${x - left}px`);
  }
}

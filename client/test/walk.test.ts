import { describe, expect, it } from 'vitest';
import type { Walking } from '../src/home/along';
import { carriageList, metresToGo, nearestStop, walkTo } from '../src/home/along';

describe('the walk along the train on the home page', () => {
  const stops = [800, 1700, 2600];
  /** Where the camera is after this many pictures. */
  const walk = (stop: number, from: Walking, pictures: number, perSecond: number) => {
    let now = from;
    for (let i = 0; i < pictures; i += 1) now = walkTo(stop, now, 1 / perSecond);
    return now;
  };

  it('knows which stop is nearest', () => {
    expect([0, 399, 400, 800, 1249, 1250, 1700, 2600, 9000].map((scrolled) => nearestStop(scrolled, stops))).toEqual([0, 0, 1, 1, 1, 2, 2, 3, 3]);
    expect(nearestStop(-60, stops)).toBe(0); // some phones let the page bounce at the top
  });

  it.each([60, 20])('never leaves the camera halfway, wherever the scrolling ends (%i pictures per second)', (perSecond) => {
    for (let scrolled = 0; scrolled < 3000; scrolled += 70) {
      const stop = nearestStop(scrolled, stops);
      for (const from of [{ place: 0, speed: 0 }, { place: 1.5, speed: 2 }, { place: 2.2, speed: -6 }, { place: 3, speed: 0 }]) {
        expect(walk(stop, from, 2.5 * perSecond, perSecond)).toEqual({ place: stop, speed: 0 });
      }
    }
  });

  it('moves the camera straight to the next stop, in about a second', () => {
    let now: Walking = { place: 1, speed: 0 };
    for (let i = 0; i < 60; i += 1) {
      const next = walkTo(2, now, 1 / 60);
      expect(next.place).toBeGreaterThan(now.place);
      expect(next.place).toBeLessThan(2);
      now = next;
    }
    expect(now.place).toBeGreaterThan(0.93 + 1);
  });

  it('goes on without a halt when the visitor scrolls on', () => {
    const onTheWay = walk(1, { place: 0, speed: 0 }, 15, 60);
    const slowest = Math.min(...Array.from({ length: 20 }, (_, i) => walk(2, onTheWay, i, 60).speed));
    expect(slowest).toBeGreaterThanOrEqual(onTheWay.speed);
  });

  it('is at the same place on fast and on slow devices', () => {
    expect(walk(3, { place: 0, speed: 0 }, 60, 120).place).toBeCloseTo(walk(3, { place: 0, speed: 0 }, 10, 20).place, 9);
  });

  it('lets the train brake until it stands exactly at its place', () => {
    expect(metresToGo(0)).toBeGreaterThan(100);
    const speed = (seconds: number) => metresToGo(seconds) - metresToGo(seconds + 0.1);
    for (let seconds = 0; seconds < 5; seconds += 0.5) expect(speed(seconds)).toBeGreaterThan(speed(seconds + 0.5));
    expect([metresToGo(5.5), metresToGo(60)]).toEqual([0, 0]);
  });

  it('lists carriages the way people say it', () => {
    expect([[1], [2, 3], [2, 3, 4], [1, 3, 4]].map(carriageList)).toEqual(['Carriage 1', 'Carriages 2 and 3', 'Carriages 2 to 4', 'Carriages 1, 3 and 4']);
  });
});

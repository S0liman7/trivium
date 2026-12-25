import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STATIONS } from '../../server/src/seed/sample-data';
import { BEYOND, layLine, placeCar, pointAt, timeAfter } from '../src/trip/line';
import { moveOn, Ride } from '../src/trip/ride';
import { isOnLand, onMap, readCoasts } from '../src/trip/world';

const coasts = readCoasts(/ d="([^"]+)"/.exec(readFileSync(new URL('../public/world.svg', import.meta.url), 'utf8'))![1]!);
const place = (code: string) => {
  const { latitude, longitude } = STATIONS.find((station) => station.code === code)!;
  return onMap(latitude, longitude);
};

describe('the map of the world', () => {
  it('has land and sea in the right places', () => {
    const at = (latitude: number, longitude: number) => isOnLand(onMap(latitude, longitude), coasts);
    const land = { Paris: [48.9, 2.3], Cairo: [30, 31.2], Sydney: [-33.8, 150.9], Chicago: [41.8, -87.8], Nairobi: [-1.3, 36.8], 'east of the date line': [66.5, -172] };
    const sea = { 'Black Sea': [43, 34], Atlantic: [30, -40], 'Caspian Sea': [41.5, 50.8], Pacific: [0, 180], Mediterranean: [34, 28] };
    for (const [name, [latitude, longitude]] of Object.entries(land)) expect(at(latitude!, longitude!), name).toBe(true);
    for (const [name, [latitude, longitude]] of Object.entries(sea)) expect(at(latitude!, longitude!), name).toBe(false);
  });

  it('has every station of the sample data on land', () => {
    for (const { code, latitude, longitude } of STATIONS) expect(isOnLand(onMap(latitude, longitude), coasts), code).toBe(true);
  });
});

describe('the line between two stations', () => {
  const pairs = ['IST ANK', 'ANK IST', 'KON IST', 'IST ESK', 'ANK IZM'].map((pair) => pair.split(' ') as [string, string]);

  it.each(pairs)('leads from %s to %s', (from, to) => {
    const line = layLine(place(from), place(to), coasts);
    const straight = Math.hypot(place(to).x - place(from).x, place(to).y - place(from).y);
    expect(pointAt(line, 0)).toEqual({ x: expect.closeTo(place(from).x), y: expect.closeTo(place(from).y) });
    expect(pointAt(line, line.length)).toEqual({ x: expect.closeTo(place(to).x), y: expect.closeTo(place(to).y) });
    expect(line.length / straight).toBeGreaterThan(1.01); // it bends
    expect(line.length / straight).toBeLessThan(1.15);
    // Distances along the line are real distances: a step of the same size is the same way everywhere.
    const step = line.length / 40;
    for (let i = 0; i < 40; i += 1) {
      const [a, b] = [pointAt(line, i * step), pointAt(line, (i + 1) * step)];
      expect(Math.hypot(b.x - a.x, b.y - a.y) / step).toBeCloseTo(1, 1);
    }
  });

  it('puts a car with both bogies on the track, also at the very ends', () => {
    const line = layLine(place('IST'), place('ANK'), coasts);
    const bogie = line.length * 0.015;
    for (const share of [-BEYOND + 0.02, 0, 0.25, 0.5, 0.75, 1, 1 + BEYOND - 0.02]) {
      const car = placeCar(line, share * line.length, bogie, bogie);
      for (const end of [1, -1]) {
        const track = pointAt(line, share * line.length + end * bogie);
        const wheel = { x: car.x + end * bogie * Math.cos(car.heading), y: car.y + end * bogie * Math.sin(car.heading) };
        expect(Math.hypot(wheel.x - track.x, wheel.y - track.y)).toBeLessThan(bogie * 0.02);
      }
    }
  });

  it('works without the map too', () => {
    expect(layLine({ x: 0, y: 0 }, { x: 100, y: 0 }, []).length).toBeGreaterThan(100);
  });

  it('shows the time on the way, also after midnight', () => {
    expect([timeAfter('22:00', 0), timeAfter('22:00', 125), timeAfter('22:00', 450), timeAfter('08:59', 0.6)]).toEqual(['22:00', '00:05', '05:30', '09:00']);
  });
});

describe('the ride of the small train', () => {
  const ride = (seconds: number) => {
    let now = { at: 0, speed: 0 };
    const speeds = [0];
    let time = 0;
    while (now.at < 1 && time < 60) {
      now = moveOn(now.at, now.speed, seconds);
      speeds.push(now.speed);
      time += seconds;
    }
    return { time, speeds, now };
  };

  it('starts slowly, stops at the station, and takes as long on a slow computer as on a fast one', () => {
    const [fast, slow] = [ride(1 / 120), ride(1 / 25)];
    for (const { time, now, speeds } of [fast, slow]) {
      expect(now).toEqual({ at: 1, speed: 0 });
      expect(time).toBeGreaterThan(11);
      expect(time).toBeLessThan(15);
      expect(speeds[1]! / Math.max(...speeds)).toBeLessThan(0.05);
      expect(speeds.at(-2)! / Math.max(...speeds)).toBeLessThan(0.2);
    }
    expect(Math.abs(fast.time - slow.time)).toBeLessThan(0.5);
  });

  it('does not start by itself any more after somebody has moved it', () => {
    const own = new Ride();
    globalThis.cancelAnimationFrame = () => {};
    own.goTo(0.4);
    own.startItself();
    expect([own.at, own.isMoving]).toEqual([0.4, false]);
  });
});

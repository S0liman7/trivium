/** A place on the map in public/world.svg: x to the east, y to the south. */
export type Point = { x: number; y: number };

// One step on the map is a hundredth of a degree from north to south, and the same distance to the
// east at the latitude of Türkiye. The map is cut in the Bering Strait, where there is no land.
const NORTH = 84;
const WEST = -168.4;
const STEPS = 100;
const STEPS_EAST = STEPS * Math.cos((39 * Math.PI) / 180);

export const onMap = (latitude: number, longitude: number): Point => ({
  x: ((longitude - WEST + 360) % 360) * STEPS_EAST,
  y: (NORTH - latitude) * STEPS,
});

/** The outline in the map file, and the same as points: every coast, and the shore of the Caspian Sea. */
export type World = { path: string; coasts: Point[][] };

/** The file only holds "M x y l dx dy dx dy … z", again and again. */
export const readCoasts = (path: string): Point[][] =>
  path
    .split('z')
    .filter(Boolean)
    .map((coast) => {
      const numbers = (coast.match(/-?\d+/g) ?? []).map(Number);
      const point = { x: 0, y: 0 };
      return Array.from({ length: numbers.length / 2 }, (_, i) => {
        point.x += numbers[2 * i]!;
        point.y += numbers[2 * i + 1]!;
        return { ...point };
      });
    });

/** Crossing an odd number of coasts on the way out means standing on land. */
export function isOnLand({ x, y }: Point, coasts: Point[][]): boolean {
  let isLand = false;
  for (const coast of coasts) {
    for (let i = 0, last = coast.length - 1; i < coast.length; last = i, i += 1) {
      const [a, b] = [coast[i]!, coast[last]!];
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) isLand = !isLand;
    }
  }
  return isLand;
}

let asked: Promise<World> | null = null;
/** Never fails: without the file there is a line and a train, and no land under them. */
export const loadWorld = (): Promise<World> =>
  (asked ??= fetch('/world.svg')
    .then(async (answer) => {
      const path = / d="([^"]+)"/.exec(await answer.text())?.[1];
      if (!answer.ok || !path) throw new Error('The map could not be loaded.');
      return { path, coasts: readCoasts(path) };
    })
    .catch(() => {
      asked = null; // so the next page tries again
      return { path: '', coasts: [] };
    }));

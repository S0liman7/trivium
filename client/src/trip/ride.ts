/** At full speed the small train takes this long from station to station. */
const SECONDS = 11;
const TOP_SPEED = 1 / SECONDS;
const PULL = TOP_SPEED / 1.6;

/** One moment further. The train starts slowly, and brakes so that it stops at the station. */
export function moveOn(at: number, speed: number, seconds: number): { at: number; speed: number } {
  const next = Math.min(speed + PULL * seconds, TOP_SPEED, Math.sqrt(2 * PULL * (1 - at)));
  const there = at + next * seconds;
  return there > 0.9995 ? { at: 1, speed: 0 } : { at: there, speed: next };
}

/** The ride of the small train: 0 is the first station, 1 the second. Whoever draws it can listen. */
export class Ride {
  at: number;
  isMoving = false;
  /** Somebody has used the controls, so the train no longer starts by itself. */
  private isTaken = false;
  private speed = 0;
  private picture = 0;
  private last = 0;
  private readonly listeners = new Set<() => void>();

  constructor(at = 0) {
    this.at = at;
  }

  // Those that are handed out are arrow functions, so they keep their `this`.
  readonly listen = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  readonly startItself = () => {
    if (!this.isTaken) this.start();
  };
  readonly start = () => {
    this.isTaken = true;
    if (this.isMoving) return;
    if (this.at === 1) this.at = 0;
    this.isMoving = true;
    this.speed = 0;
    this.last = performance.now();
    this.picture = requestAnimationFrame(this.step);
    this.tell();
  };
  stop() {
    this.isTaken = true;
    cancelAnimationFrame(this.picture);
    this.isMoving = false;
    this.tell();
  }
  goTo(at: number) {
    this.at = at;
    this.stop();
  }

  private readonly step = (now: number) => {
    // After a pause, such as another tab, the train goes on where it was.
    Object.assign(this, moveOn(this.at, this.speed, Math.min((now - this.last) / 1000, 0.05)));
    this.last = now;
    this.isMoving = this.at < 1;
    if (this.isMoving) this.picture = requestAnimationFrame(this.step);
    this.tell();
  };
  private tell() {
    for (const listener of this.listeners) listener();
  }
}

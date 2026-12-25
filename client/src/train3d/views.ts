import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { SeatPosition } from '../lib/api';

/** Cars, platform and track all repeat at this distance, in metres. The engine stands at 0. */
export const CAR_SPACING = 18.2;
/** Where a carriage stands. The first one is right behind the engine. */
export const carX = (index: number) => -CAR_SPACING * (index + 1);

/** What the camera shows: the whole train, one carriage from above, or the view from a seat. */
export type View = { at: 'train' } | { at: 'carriage'; index: number } | { at: 'seat'; index: number; seat: Vector3; position: SeatPosition };

/** How far the passenger has moved the camera away from its usual place. */
export type Look = {
  /** Along the train in metres, for screens that can't show a whole carriage at once. */
  along: number;
  /** Turned sideways and tilted up, in degrees. */
  turn: number;
  tilt: number;
};
export const STRAIGHT: Look = { along: 0, turn: 0, tilt: 0 };

/** The part of the picture that nothing covers, in pixels, and how large a metre has to be there. */
export type Room = { width: number; height: number; minScale: number };

export type Pose = {
  position: Vector3;
  rotation: Quaternion;
  /** How much one metre away fits between the middle and the top of the room. */
  spread: number;
  /** Anything closer to the camera is not drawn. */
  near: number;
  /** How far away the thing is that the camera looks at. */
  focus: number;
};

const clamp = MathUtils.clamp;
export const halfAngle = (degrees: number) => Math.tan(MathUtils.degToRad(degrees / 2));

/** Facing 0 looks at the platform (-Z), 90 to the back of the train (-X), -90 to the front (+X). */
export const facing = (sideways: number, up: number) =>
  new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(up), MathUtils.degToRad(sideways), 0, 'YXZ'));

export const box = (x: [number, number], y: [number, number], z: [number, number]) =>
  x.flatMap((a) => y.flatMap((b) => z.map((c) => new Vector3(a, b, c))));

/**
 * The nearest place for the camera, looking in a fixed direction, from where every point is in the
 * picture. `up` moves the points from the middle of the picture (0) to its top edge (1).
 */
export function standBack(points: Vector3[], rotation: Quaternion, spread: number, aspect: number, up = 0): Vector3 {
  const own = rotation.clone().invert();
  const wide = spread * aspect;
  let [right, left, top, bottom] = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (const point of points) {
    // Seen from the camera: x to the right, y up, z towards it. Each edge of the picture is a limit.
    const { x, y, z } = point.clone().applyQuaternion(own);
    right = Math.max(right, x + wide * z);
    left = Math.max(left, -x + wide * z);
    top = Math.max(top, y + spread * z);
    bottom = Math.max(bottom, -y + spread * z);
  }
  const back = Math.max((right + left) / (2 * wide), (top + bottom) / (2 * spread));
  const middle = MathUtils.lerp((top - bottom) / 2, top - spread * back, up);
  return new Vector3((right - left) / 2, middle, back).applyQuaternion(rotation);
}

/** The whole train from the side of its nose, so the far carriages stay large enough to click. */
export function trainPose(carriages: number, room: Room, { turn, tilt }: Look = STRAIGHT): Pose {
  const aspect = room.width / room.height;
  const fromAxis = clamp(12 + 8 * aspect, 17, 30);
  // On a phone the camera is higher, so the train runs from corner to corner instead of straight across.
  const fromAbove = clamp(28 - 9 * aspect, 9, 19);
  const rotation = facing(90 - fromAxis - turn, -fromAbove - tilt);
  const spread = halfAngle(20);
  const tail = carX(carriages - 1) - CAR_SPACING / 2;
  // Rather near the top than in the middle: on a phone the lower part is often behind the bar at the bottom.
  const position = standBack(box([tail, 10.4], [-0.6, 5.2], [-2, 2.2]), rotation, spread, aspect, 0.6);
  return { position, rotation, spread, near: 4, focus: position.distanceTo(new Vector3((tail + 10.4) / 2, 2, 0)) };
}

/** The nose of the train from close by, with the platform and its signs behind it. */
export function frontPose(room: Room): Pose {
  const rotation = facing(50, -8);
  const spread = halfAngle(30);
  const position = standBack(box([-5, 10.4], [0, 4.6], [-2, 1.6]), rotation, spread, room.width / room.height);
  return { position, rotation, spread, near: 2, focus: position.distanceTo(new Vector3(3, 2, 0)) };
}

const HALF_CARRIAGE = 9.4;

/**
 * One carriage from above, through its open side. When the screen is too narrow to show all of it
 * with seats that are large enough, `reach` tells how far there is to go to each side.
 */
export function carriagePose(index: number, room: Room, look: Look = STRAIGHT): { pose: Pose; reach: number; scale: number } {
  const aspect = room.width / room.height;
  const rotation = facing(9 + look.turn, -49 - look.tilt);
  const spread = halfAngle(30);
  const middle = new Vector3(carX(index), 2, 0);
  const all = box([-HALF_CARRIAGE, HALF_CARRIAGE], [0.3, 3.2], [-1.6, 1.5]).map((corner) => corner.add(new Vector3(middle.x, 0, 0)));
  const position = standBack(all, rotation, spread, aspect);

  const backwards = new Vector3(0, 0, 1).applyQuaternion(rotation);
  const distance = position.clone().sub(middle).dot(backwards);
  const furthest = room.height / (2 * spread * room.minScale);
  if (distance <= furthest) return { pose: { position, rotation, spread, near: 2, focus: distance }, reach: 0, scale: room.height / (2 * spread * distance) };

  const reach = Math.max(0, HALF_CARRIAGE - room.width / (2 * room.minScale));
  // The carriage a little above the middle, so the buttons at the bottom don't cover its row numbers.
  const upwards = new Vector3(0, 1, 0).applyQuaternion(rotation);
  position.copy(middle).addScaledVector(backwards, furthest).addScaledVector(upwards, -0.42);
  position.x += clamp(look.along, -reach, reach);
  return { pose: { position, rotation, spread, near: 2, focus: furthest }, reach, scale: room.minScale };
}

const EYES = 1.2;
const TO_THE_WINDOW = 35;

/** From the eyes of somebody in the seat: straight ahead, or a little towards the window next to it. */
export function seatPose(seat: Vector3, position: SeatPosition, room: Room, { turn, tilt }: Look = STRAIGHT): Pose {
  const side = Math.sign(seat.z); // seats on the platform side have a negative z
  const sideways = -90 - (position === 'WINDOW' ? side * TO_THE_WINDOW : 0);
  const aspect = room.width / room.height;
  return {
    position: seat.clone().add(new Vector3(0, EYES, 0)),
    rotation: facing(sideways + turn, -tilt),
    spread: Math.min(halfAngle(68), halfAngle(84) / aspect),
    near: 0.06,
    focus: 1,
  };
}

/** Slow at both ends, like a camera on a rail. */
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

const lookedAt = ({ position, rotation, focus }: Pose) => new Vector3(0, 0, -focus).applyQuaternion(rotation).add(position);

/** For flights: the camera turns to a carriage sooner than it comes closer. */
export const TURN_FIRST = 1.7;

/**
 * Puts `into` between two poses. The camera turns around what it looks at, and that moves from one
 * thing to the other as fast as the distance changes. With `turnFirst` above 1 it is there earlier on
 * the way in, and leaves later on the way out, so it stays in the picture.
 */
export function mixPoses(from: Pose, to: Pose, t: number, into: Pose, turnFirst = 1): void {
  const focus = from.focus * (to.focus / from.focus) ** t;
  const change = to.focus - from.focus;
  const passed = Math.abs(change) < 1e-3 ? t : (focus - from.focus) / change;
  const moved = Math.abs(change) < 1e-3 ? t : change < 0 ? 1 - (1 - passed) ** turnFirst : passed ** turnFirst;
  const target = lookedAt(from).lerp(lookedAt(to), moved);
  into.rotation.slerpQuaternions(from.rotation, to.rotation, t);
  into.position.set(0, 0, focus).applyQuaternion(into.rotation).add(target);
  into.spread = MathUtils.lerp(from.spread, to.spread, t);
  into.near = from.near * (to.near / from.near) ** t;
  into.focus = focus;
}

/** The part of a picture that nothing covers, in pixels. */
export type Free = { left: number; top: number; width: number; height: number };

/** Puts the camera where the pose fills the free part of the picture. The rest of it shows what is around that. */
export function aim(camera: PerspectiveCamera, { position, rotation, spread, near }: Pose, free: Free, size: { width: number; height: number }): void {
  camera.position.copy(position);
  camera.quaternion.copy(rotation);
  camera.fov = (Math.atan(spread) * 360) / Math.PI;
  camera.near = near;
  camera.far = 420;
  camera.setViewOffset(free.width, free.height, -free.left, -free.top, size.width, size.height);
  camera.updateMatrixWorld();
}

export const copyPose = (pose: Pose): Pose => ({ ...pose, position: pose.position.clone(), rotation: pose.rotation.clone() });

import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { carriagePose, carX, copyPose, ease, frontPose, mixPoses, seatPose, trainPose, TURN_FIRST } from '../src/train3d/views';
import type { Pose, Room } from '../src/train3d/views';

const COMPUTER: Room = { width: 860, height: 440, minScale: 32 };
const PHONE: Room = { width: 360, height: 380, minScale: 76 };

/** Where a point of the train is in the picture: -1 to 1 from left to right and from bottom to top. */
function inPicture({ position, rotation, spread, near }: Pose, room: Room, point: Vector3): Vector3 {
  const camera = new PerspectiveCamera((Math.atan(spread) * 360) / Math.PI, room.width / room.height, near, 500);
  camera.position.copy(position);
  camera.quaternion.copy(rotation);
  camera.updateMatrixWorld();
  return point.clone().project(camera);
}
const direction = (pose: Pose) => new Vector3(0, 0, -1).applyQuaternion(pose.rotation);

describe('the whole train', () => {
  it.each([['computer', COMPUTER], ['phone', PHONE]])('fits in the picture on a %s, with the nose on the right', (_, room) => {
    for (const carriages of [1, 4, 8]) {
      const pose = trainPose(carriages, room);
      const nose = inPicture(pose, room, new Vector3(9.6, 1, 0));
      const tail = inPicture(pose, room, new Vector3(carX(carriages - 1) - 9.1, 1, 0));
      for (const { x, y } of [nose, tail]) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(1);
      expect(nose.x - tail.x).toBeGreaterThan(1.2); // and fills most of it
    }
  });
});

it.each([['computer', COMPUTER], ['phone', PHONE]])('shows the whole nose of the train on a %s', (_, room) => {
  const pose = frontPose(room);
  for (const x of [-4.5, 9.6]) for (const y of [0.1, 3.8]) for (const z of [-1.4, 1.4]) {
    const seen = inPicture(pose, room, new Vector3(x, y, z));
    expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThanOrEqual(1);
  }
});

describe('one carriage', () => {
  it('is completely in the picture on a computer', () => {
    const { pose, reach } = carriagePose(1, COMPUTER);
    expect(reach).toBe(0);
    for (const x of [-9.1, 9.1]) for (const y of [0.5, 3.1]) for (const z of [-1.45, 1.45]) {
      const seen = inPicture(pose, COMPUTER, new Vector3(carX(1) + x, y, z));
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThanOrEqual(1);
    }
  });

  it('is large enough to tap on a phone, and reaches both ends when moved along', () => {
    const { reach, scale } = carriagePose(1, PHONE);
    expect(scale).toBe(76);
    const seats = { front: new Vector3(carX(1) + 5.775, 2, 0), back: new Vector3(carX(1) - 5.775, 2, 0) };
    const seen = (along: number, seat: Vector3) => Math.abs(inPicture(carriagePose(1, PHONE, { along, turn: 0, tilt: 0 }).pose, PHONE, seat).x);
    expect(seen(reach, seats.front)).toBeLessThan(0.9);
    expect(seen(-reach, seats.back)).toBeLessThan(0.9);
    // Dragging further than the end does nothing.
    expect(carriagePose(1, PHONE, { along: 99, turn: 0, tilt: 0 }).pose.position.x).toBeCloseTo(carriagePose(1, PHONE, { along: reach, turn: 0, tilt: 0 }).pose.position.x);
  });
});

describe('the view from a seat', () => {
  const platformSide = new Vector3(-30, 1.1, -1.065);
  const otherSide = new Vector3(-30, 1.1, 1.065);
  const degrees = (pose: Pose) => (Math.atan2(direction(pose).z, direction(pose).x) * 180) / Math.PI;

  it('is 1.2 metres above the seat and looks to the front of the train', () => {
    const pose = seatPose(new Vector3(-30, 1.1, -0.535), 'AISLE', COMPUTER);
    expect(pose.position.toArray()).toEqual([-30, 2.3, -0.535].map((value) => expect.closeTo(value)));
    expect(direction(pose).toArray()).toEqual([1, 0, 0].map((value) => expect.closeTo(value)));
  });

  it('turns 35 degrees towards the window on either side', () => {
    expect(degrees(seatPose(platformSide, 'WINDOW', COMPUTER))).toBeCloseTo(-35);
    expect(degrees(seatPose(otherSide, 'WINDOW', COMPUTER))).toBeCloseTo(35);
  });
});

it('starts and ends a flight slowly and exactly', () => {
  expect([ease(0), ease(0.5), ease(1)]).toEqual([0, 0.5, 1]);
  expect(ease(0.1)).toBeLessThan(0.01);
});

describe('flying from one view to the next', () => {
  const between = (from: Pose, to: Pose, t: number) => {
    const pose = copyPose(from);
    mixPoses(from, to, t, pose, TURN_FIRST);
    return pose;
  };

  it.each([['computer', COMPUTER], ['phone', PHONE]])('starts and ends exactly at the views on a %s', (_, room) => {
    const views = [trainPose(4, room), carriagePose(1, room).pose, carriagePose(3, room).pose, seatPose(new Vector3(-36, 1.1, 1.065), 'WINDOW', room)];
    for (const from of views) {
      for (const to of views) {
        for (const [t, goal] of [[0, from], [1, to]] as const) {
          const pose = between(from, to, t);
          expect(pose.position.distanceTo(goal.position)).toBeLessThan(1e-6);
          expect(pose.rotation.angleTo(goal.rotation)).toBeLessThan(1e-6);
          expect([pose.spread, pose.near, pose.focus]).toEqual([goal.spread, goal.near, goal.focus].map((value) => expect.closeTo(value)));
        }
      }
    }
  });

  it.each([['computer', COMPUTER], ['phone', PHONE]])('keeps the carriage in the picture on the way in and out on a %s', (_, room) => {
    const train = trainPose(4, room);
    for (const index of [0, 1, 2, 3]) {
      const carriage = carriagePose(index, room).pose;
      for (let t = 0; t <= 1; t += 0.05) {
        for (const pose of [between(train, carriage, t), between(carriage, train, t)]) {
          const seen = inPicture(pose, room, new Vector3(carX(index), 2, 0));
          expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThan(0.95);
        }
      }
    }
  });

  it('follows a hand that drags without falling behind', () => {
    const start = carriagePose(1, PHONE).pose;
    const goal = carriagePose(1, PHONE, { along: 1, turn: 0, tilt: 0 }).pose;
    const pose = copyPose(start);
    mixPoses(start, goal, 0.25, pose);
    expect(pose.position.x - start.position.x).toBeCloseTo(0.25);
  });
});

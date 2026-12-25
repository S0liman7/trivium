import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import { aim, carriagePose, copyPose, ease, mixPoses, seatPose, trainPose, TURN_FIRST } from './views';
import type { Look, Pose, Room, View } from './views';

type Props = {
  view: View;
  carriages: number;
  /** Changed directly while dragging, without going through React. */
  look: React.RefObject<Look>;
  /** Pixels on the right that lie behind the summary. */
  covered: number;
  minScale: number;
  still: boolean;
  /** Called with the name of the view when the camera stands still there. */
  onArrive: (name: string) => void;
};

function poseFor(view: View, carriages: number, room: Room, look: Look): Pose {
  if (view.at === 'train') return trainPose(carriages, room, look);
  if (view.at === 'carriage') return carriagePose(view.index, room, look).pose;
  return seatPose(view.seat, view.position, room, look);
}

export const nameOf = (view: View) => (view.at === 'train' ? 'train' : view.at === 'carriage' ? `carriage ${view.index}` : `seat ${view.seat.toArray()}`);
const isNextDoor = (from: string, to: string) => from.startsWith('carriage') && to.startsWith('carriage');

/** Flies the camera from view to view, and follows the hand while dragging. */
export function CameraRig({ view, carriages, look, covered, minScale, still, onArrive }: Props) {
  const invalidate = useThree((state) => state.invalidate);
  const now = useRef<{ pose: Pose; name: string; size: string; flight: { from: Pose; done: number; seconds: number } | null }>(null);
  const name = nameOf(view);
  useEffect(() => invalidate(), [name, carriages, covered, minScale, invalidate]);

  useFrame(({ camera, size }, passed) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const room: Room = { width: size.width - covered, height: size.height, minScale };
    const goal = poseFor(view, carriages, room, look.current);
    const sizeNow = `${room.width} ${room.height}`;
    if (!now.current) onArrive(name);
    const rig = (now.current ??= { pose: copyPose(goal), name, size: sizeNow, flight: null });

    if (rig.name !== name) {
      rig.flight = still ? null : { from: copyPose(rig.pose), done: 0, seconds: isNextDoor(rig.name, name) ? 0.8 : 1.25 };
      if (still) {
        rig.pose = copyPose(goal);
        onArrive(name);
      }
      rig.name = name;
    }
    // After a pause the first frame would count the whole pause.
    const seconds = Math.min(passed, 0.05);
    if (rig.flight) {
      rig.flight.done += seconds / rig.flight.seconds;
      mixPoses(rig.flight.from, goal, ease(Math.min(1, rig.flight.done)), rig.pose, TURN_FIRST);
      if (rig.flight.done >= 1) {
        rig.flight = null;
        onArrive(name);
      }
      invalidate();
    } else {
      const isThere = rig.pose.position.distanceTo(goal.position) < 0.002 && rig.pose.rotation.angleTo(goal.rotation) < 0.0005;
      const isNewSize = rig.size !== sizeNow;
      mixPoses(copyPose(rig.pose), goal, isThere || isNewSize || still ? 1 : 1 - Math.exp(-16 * seconds), rig.pose);
      if (!isThere && !isNewSize) invalidate();
    }
    rig.size = sizeNow;

    aim(camera, rig.pose, { left: 0, top: 0, width: room.width, height: room.height }, size);
  }, -1);
  return null;
}

import type { ThreeEvent } from '@react-three/fiber';
import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { BackSide, Color, Matrix4, Mesh, MeshBasicMaterial } from 'three';
import type { Group, InstancedMesh, Material, Vector3 } from 'three';
import type { CarriageOnMap, SeatClass, SeatOnMap, SeatState } from '../lib/api';
import { useModel } from './models';

/** The colours of the seats, the same as in index.css and in the legend. */
const COLOUR: Record<SeatState, Color> = {
  available: new Color('#f2f2ee'),
  selected: new Color('#f6b90c'),
  held: new Color('#8fa1b3'),
  booked: new Color('#3a3f45'),
};
const OUTLINE = new MeshBasicMaterial({ color: '#15181c', side: BackSide });

/** Where the seats of a carriage stand, by the name the database gives them: "4A". */
export function useSeatPlaces(seatClass: SeatClass): Map<string, Vector3> {
  const model = useModel(seatClass === 'FIRST' ? 'carriage-first' : 'carriage-standard');
  return useMemo(() => new Map((model.getObjectByName('Seats')?.children ?? []).map((node) => [node.name.replace('Seat_', ''), node.position])), [model]);
}
export const placeName = (seat: SeatOnMap) => `${seat.row}${seat.letter}`;

type Props = {
  carriage: CarriageOnMap;
  stateOf: (seat: SeatOnMap) => SeatState;
  /** The seat under the mouse or with the keyboard focus. */
  pointed: SeatOnMap | null;
  /** Null while the camera is somewhere else, so the seats can't be clicked by accident. */
  onPoint: ((seat: SeatOnMap | null) => void) | null;
  onChoose: (seat: SeatOnMap) => void;
};

/** All seats of a carriage in two draw calls: one for the fabric and one for the frames. */
export function Seats({ carriage, stateOf, pointed, onPoint, onChoose }: Props) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const model = useModel(carriage.seatClass === 'FIRST' ? 'seat-first' : 'seat-standard');
  const places = useSeatPlaces(carriage.seatClass);
  const [fabricPart, framePart] = useMemo(() => ['SeatFabric', 'SeatFrame'].map((name) => part(model, name)) as [Mesh, Mesh], [model]);
  const fabric = useRef<InstancedMesh>(null);
  const frame = useRef<InstancedMesh>(null);

  // Instance 7 of both meshes is seats[7].
  const seats = carriage.seats.filter((seat) => places.has(placeName(seat)));
  const order = seats.map((seat) => seat.id).join();
  const states = seats.map(stateOf).join();

  useLayoutEffect(() => {
    const at = new Matrix4();
    for (const mesh of [fabric.current!, frame.current!]) {
      seats.forEach((seat, i) => mesh.setMatrixAt(i, at.setPosition(places.get(placeName(seat))!)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    gl.shadowMap.needsUpdate = true;
  }, [order, places]);

  useLayoutEffect(() => {
    seats.forEach((seat, i) => fabric.current!.setColorAt(i, COLOUR[stateOf(seat)]));
    fabric.current!.instanceColor!.needsUpdate = true;
    invalidate();
  }, [order, states]);

  const seatAt = (event: ThreeEvent<PointerEvent | MouseEvent>) => (event.instanceId === undefined ? undefined : seats[event.instanceId]);
  const events = onPoint && {
    // A finger has no "over": it only points at a seat by tapping it.
    onPointerOver: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      if (event.pointerType === 'mouse') onPoint(seatAt(event) ?? null);
    },
    onPointerOut: (event: ThreeEvent<PointerEvent>) => {
      if (event.pointerType === 'mouse') onPoint(null);
    },
    onClick: (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();
      const seat = seatAt(event);
      if (!seat || event.delta > MAX_CLICK_MOVE) return; // the end of a drag
      onPoint(seat);
      onChoose(seat);
    },
  };

  const size = [undefined, undefined, seats.length] as [undefined, undefined, number];
  const pointedPlace = pointed && places.get(placeName(pointed));
  return (
    <group {...events}>
      <instancedMesh ref={fabric} args={size} geometry={fabricPart.geometry} material={fabricPart.material as Material} castShadow receiveShadow />
      <instancedMesh ref={frame} args={size} geometry={framePart.geometry} material={framePart.material as Material} castShadow receiveShadow />
      {pointedPlace && (
        <group position={pointedPlace}>
          {[fabricPart, framePart].map((one) => (
            // Slightly larger, and only its far side is drawn: what sticks out looks like a drawn line.
            <mesh key={one.name} geometry={one.geometry} material={OUTLINE} scale={1.07} position={[0.006, -0.05, 0]} />
          ))}
        </group>
      )}
    </group>
  );
}

/** A click that moved further than this many pixels was a drag. */
export const MAX_CLICK_MOVE = 8;

function part(model: Group, name: string): Mesh {
  const found = model.getObjectByName(name);
  if (!(found instanceof Mesh)) throw new Error(`The seat model has no ${name}.`);
  return found;
}

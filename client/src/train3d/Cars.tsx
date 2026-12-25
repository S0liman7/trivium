import { Clone } from '@react-three/drei/core/Clone';
import { useFrame, useThree } from '@react-three/fiber';
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { MathUtils, Mesh } from 'three';
import type { Camera, Group, Material, Object3D } from 'three';
import type { SeatClass } from '../lib/api';
import { standStill, useModel } from './models';

/** Copies a car. It never renders again by itself, so what is changed on its parts stays changed. */
export const Car = memo(function Car({ model, copy }: { model: Group; copy: React.RefObject<Group | null> }) {
  useLayoutEffect(() => standStill(copy.current!), [model, copy]);
  return <Clone ref={copy as React.RefObject<Group>} object={model} castShadow receiveShadow />;
});

export function Engine() {
  const model = useModel('train-engine');
  const copy = useRef<Group>(null);
  useLayoutEffect(() => {
    // The train is about to leave, nose first.
    copy.current!.getObjectByName('Taillights')!.visible = false;
  }, []);
  return <Car model={model} copy={copy} />;
}

const WHEEL_RADIUS = 0.46;
/** Turns the wheels of all cars in `train`, which rolls this many metres forward. */
export function rollWheels(train: Object3D, metres: number): void {
  train.traverse((part) => {
    if (!part.name.startsWith('Wheels_')) return;
    part.rotation.z -= metres / WHEEL_RADIUS;
    part.updateMatrix();
  });
}

/** What is in the way when looking in: the roof, and the wall on the side of the camera. */
const COVER = ['Roof', 'Side_R'];
const FADE_SECONDS = 0.55;
/** Whether the camera is in a carriage: under its roof and between its walls. */
export const isInside = ({ position: { y, z } }: Camera) => y < 3.4 && Math.abs(z) < 1.45;

type CoverPart = { object: Object3D; meshes: Mesh[]; paints: { material: Material; opacity: number }[] };

type CarriageProps = {
  seatClass: SeatClass;
  x: number;
  /** How far its roof and near wall have faded: 0 closed, 1 gone. 'inside' closes it when the camera is in. */
  open: number | 'inside';
  still: boolean;
  /** What is inside. Only drawn when there is something to see. */
  children: ReactNode;
  showInside: boolean;
};

export function Carriage({ seatClass, x, open, still, children, showInside }: CarriageProps) {
  const model = useModel(seatClass === 'FIRST' ? 'carriage-first' : 'carriage-standard');
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const copy = useRef<Group>(null);
  const inside = useRef<Group>(null);
  const cover = useRef<CoverPart[]>([]);
  const now = useRef(0);
  const pictures = useRef(0);

  useLayoutEffect(() => {
    const car = copy.current!;
    cover.current = COVER.map((name) => {
      const object = car.getObjectByName(name)!;
      const meshes: Mesh[] = [];
      // Its own copy of the paint, or the other carriages would fade too.
      const own = new Map<Material, Material>();
      object.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        const paint = part.material as Material;
        if (!own.has(paint)) own.set(paint, Object.assign(paint.clone(), { transparent: true }));
        part.material = own.get(paint)!;
        // Drawn before the windows, which are see-through as well.
        if (!paint.transparent) part.renderOrder = -1;
        meshes.push(part);
      });
      return { object, meshes, paints: [...own].map(([, material]) => ({ material, opacity: material.opacity })) };
    });
    return () => cover.current.forEach(({ paints }) => paints.forEach(({ material }) => material.dispose()));
  }, [model]);

  function show(amount: number) {
    // Drawing the shadows takes as long as drawing the picture. Once at the start and once at the end is enough.
    if (now.current === 0 || amount === 0 || amount === open) gl.shadowMap.needsUpdate = true;
    now.current = amount;
    for (const { object, meshes, paints } of cover.current) {
      object.visible = amount < 1;
      for (const mesh of meshes) mesh.castShadow = amount === 0;
      for (const { material, opacity } of paints) material.opacity = opacity * (1 - amount);
    }
    // The first picture draws what is inside as well. Then it is ready when the roof opens, and nothing has to wait for it.
    inside.current!.visible = showInside || amount > 0 || pictures.current < 2;
    openDoors(copy.current!, amount);
  }

  useLayoutEffect(() => {
    show(now.current);
    invalidate();
  }, [showInside, model]);
  useEffect(() => invalidate(), [open, invalidate]);
  useFrame(({ camera }, seconds) => {
    pictures.current += 1;
    if (pictures.current === 1) invalidate();
    if (pictures.current === 2) show(now.current);
    const goal = open === 'inside' ? Number(!isInside(camera)) : open;
    if (now.current === goal) return;
    const step = still ? 1 : Math.min(seconds, 0.05) / FADE_SECONDS;
    show(now.current < goal ? Math.min(goal, now.current + step) : Math.max(goal, now.current - step));
    invalidate();
  });

  return (
    <group position-x={x}>
      <Car model={model} copy={copy} />
      <group ref={inside} visible={false}>
        {children}
      </group>
    </group>
  );
}

/** The doors to the platform: first a little outward, then towards the middle of the carriage. */
function openDoors(car: Object3D, amount: number) {
  const outward = MathUtils.smoothstep(amount, 0.2, 0.4);
  const along = MathUtils.smoothstep(amount, 0.35, 1);
  for (const [name, x] of [['Door_L1', 7.5], ['Door_L2', -7.5]] as const) {
    const door = car.getObjectByName(name);
    door?.position.set(x - Math.sign(x) * along, 2.06, -1.45 - 0.08 * outward);
    door?.updateMatrix();
  }
}

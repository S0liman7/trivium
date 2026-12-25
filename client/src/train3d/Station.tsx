import { Clone } from '@react-three/drei/core/Clone';
import { useFrame, useThree } from '@react-three/fiber';
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BackSide, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, SphereGeometry } from 'three';
import type { Group } from 'three';
import type { Place, Trip } from '../lib/api';
import { isInside } from './Cars';
import { loadFonts } from './lettering';
import { standStill, useModel } from './models';
import { board, drawBoard, drawSign, sign } from './signs';
import { CAR_SPACING } from './views';

type Props = {
  station: Place | null;
  departures: Trip[];
  carriages: number;
  /** How much track is seen behind the platform, in tiles. */
  line?: number;
};

/** The platform next to the train and the track under it. */
export function Station({ station, departures, carriages, line = 0 }: Props) {
  const all = useRef<Group>(null);
  useLiveTexts(station, departures);
  useClocks(all);
  // One tile behind the last carriage, and two in front of the engine.
  return (
    <group ref={all}>
      <Tiles from={-carriages - 1} to={2} line={line} />
    </group>
  );
}

/**
 * Track and platform, tile after tile. These are hundreds of parts, so they must not be compared again
 * each time a seat is pointed at.
 */
const Tiles = memo(function Tiles({ from, to, line = 0, isAcross = false }: { from: number; to: number; line?: number; isAcross?: boolean }) {
  const track = useModel('track');
  const platform = usePlatform();
  const all = useRef<Group>(null);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    standStill(all.current!);
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, track, platform, from, to, line]);
  return (
    <group ref={all}>
      {Array.from({ length: line }, (_, i) => (
        <Clone key={`line ${i}`} object={track} position-x={(from - 1 - i) * CAR_SPACING} />
      ))}
      {Array.from({ length: to - from + 1 }, (_, i) => (
        <group key={i} position-x={(from + i) * CAR_SPACING}>
          <Clone object={track} receiveShadow={!isAcross} />
          <Clone object={platform} rotation-y={isAcross ? Math.PI : 0} castShadow={!isAcross} receiveShadow={!isAcross} />
        </group>
      ))}
    </group>
  );
});

/** The platform with our own texts on its signs. All copies of it share them. */
function usePlatform(): Group {
  const platform = useModel('station-platform');
  return useMemo(() => {
    for (const [name, { material }] of [['BoardScreen', board], ['SignFace', sign]] as const) {
      for (const side of ['A', 'B']) {
        const face = platform.getObjectByName(`${name}_${side}`);
        if (face instanceof Mesh) face.material = material;
      }
    }
    return platform;
  }, [platform]);
}

function useLiveTexts(station: Place | null, departures: Trip[]) {
  const invalidate = useThree((state) => state.invalidate);
  const text = JSON.stringify([station, departures.map(({ to, train, departure, arrival }) => [to.city, train, departure, arrival])]);
  useEffect(() => {
    const draw = () => {
      if (station) drawSign(station);
      drawBoard(departures);
      invalidate();
    };
    draw();
    let isGone = false;
    // Again when the lettering has been downloaded. Without it the system font stays.
    loadFonts(text).then(() => isGone || draw(), () => {});
    return () => {
      isGone = true;
    };
  }, [text, invalidate]);
}

const stationClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** All clocks show the time at the station. */
function useClocks(all: React.RefObject<Group | null>) {
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    let shown = '';
    const set = () => {
      const time = stationClock.format(new Date());
      if (time === shown) return;
      shown = time;
      const [hours, minutes] = time.split(':').map(Number) as [number, number];
      const turns = { Hour: ((hours % 12) + minutes / 60) / 12, Minute: minutes / 60 };
      all.current?.traverse((part) => {
        const hand = /^(Hour|Minute)Hand_/.exec(part.name)?.[1] as keyof typeof turns | undefined;
        if (!hand) return;
        part.rotation.z = -2 * Math.PI * turns[hand];
        part.updateMatrix();
      });
      invalidate();
    };
    set();
    const timer = window.setInterval(set, 1000);
    return () => window.clearInterval(timer);
  }, [all, invalidate]);
}

/** What a passenger sees through the windows: a second track, the platform across, hills and the sky. */
export function Surroundings({ x }: { x: number }) {
  const all = useRef<Group>(null);
  const [land, hills, sky] = useMemo(() => [disc('#c3c8ac', 300), ridge(), dome()], []);
  useClocks(all);
  useFrame(({ camera }) => {
    // From above, the other platform would stand in front of the train.
    all.current!.visible = isInside(camera);
  });
  return (
    <group ref={all} position-x={x} visible={false}>
      <mesh geometry={sky} renderOrder={-3}>
        <meshBasicMaterial vertexColors toneMapped={false} side={BackSide} depthWrite={false} />
      </mesh>
      <group position-z={5.1}>
        <Tiles from={-3} to={4} isAcross />
      </group>
      <mesh geometry={land} position-y={-0.62}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
      <mesh geometry={hills}>
        <meshBasicMaterial vertexColors toneMapped={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

const HORIZON = '#e6eceb';
const HIGH_SKY = '#a5c3d6';

function dome(): BufferGeometry {
  const sphere = new SphereGeometry(330, 24, 24);
  const { position } = sphere.attributes;
  const colours: number[] = [];
  for (let i = 0; i < position!.count; i += 1) {
    colours.push(...new Color(HORIZON).lerp(new Color(HIGH_SKY), MathUtils.smoothstep(position!.getY(i) / 330, 0, 0.55)).toArray());
  }
  return sphere.setAttribute('color', new Float32BufferAttribute(colours, 3));
}

/** Flat land that gets the colour of the sky towards the horizon. */
function disc(colour: string, radius: number): BufferGeometry {
  const rings = [0, 30, 80, 160, radius];
  const around = 48;
  const positions: number[] = [];
  const colours: number[] = [];
  const at = (ring: number, step: number) => {
    const angle = (step / around) * 2 * Math.PI;
    positions.push(Math.cos(angle) * rings[ring]!, 0, Math.sin(angle) * rings[ring]!);
    colours.push(...new Color(colour).lerp(new Color(HORIZON), (rings[ring]! / radius) ** 0.8 * 0.85).toArray());
  };
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) at(ring + a, step + b);
    }
  }
  return coloured(positions, colours);
}

/** Two rows of hills on the horizon, the far one paler. */
function ridge(): BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const around = 96;
  for (const [radius, height, colour] of [[290, 34, '#b9c9cb'], [240, 19, '#a1b3a4']] as const) {
    const top = (step: number) => {
      const angle = (step / around) * 2 * Math.PI;
      return height * (0.62 + 0.24 * Math.sin(angle * 5 + radius) + 0.14 * Math.sin(angle * 13 + height));
    };
    const paint = new Color(colour);
    const at = (step: number, isTop: number) => {
      const angle = (step / around) * 2 * Math.PI;
      positions.push(Math.cos(angle) * radius, isTop ? top(step) : -0.6, Math.sin(angle) * radius);
      colours.push(...paint.toArray());
    };
    for (let step = 0; step < around; step += 1) for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) at(step + a, b);
  }
  return coloured(positions, colours);
}

function coloured(positions: number[], colours: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return geometry;
}

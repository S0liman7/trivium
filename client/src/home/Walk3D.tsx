import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MathUtils, PerspectiveCamera } from 'three';
import type { Group } from 'three';
import type { CarriageOnMap, SeatClass, SeatOnMap, Station as StationInfo, Trip } from '../lib/api';
import { useMedia } from '../lib/useMedia';
import { Carriage, Engine, rollWheels } from '../train3d/Cars';
import { Light } from '../train3d/Light';
import { loadModels } from '../train3d/models';
import { Picture } from '../train3d/Picture';
import { Seats, useSeatPlaces } from '../train3d/Seats';
import { Station, Surroundings } from '../train3d/Station';
import { aim, carriagePose, carX, copyPose, frontPose, mixPoses, seatPose, trainPose, TURN_FIRST } from '../train3d/views';
import type { Pose } from '../train3d/views';
import { CatchBroken } from '../ui/CatchBroken';
import { metresToGo, nearestStop, walkTo } from './along';
import type { Stop, Walking } from './along';

loadModels();

type Props = {
  /** The part of the page with the signs. */
  walk: React.RefObject<HTMLElement | null>;
  station: StationInfo | null;
  departures: Trip[];
  /** The classes of the carriages from the front, such as "FIRST,STANDARD". */
  classes: string;
  carriages: CarriageOnMap[] | null;
  stops: Stop[];
  onBroken: () => void;
  ready: boolean;
  onReady: () => void;
};

/** The next train at the platform. It pulls in when it is first seen, and scrolling moves the camera along it. */
export default function Walk3D({ walk, station, departures, carriages, stops, onBroken, ready, onReady, ...props }: Props) {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [{ nearest, ahead, isThere }, setCamera] = useState<CameraPlace>({ nearest: 0, ahead: 0, isThere: true });
  const [hasArrived, setHasArrived] = useState(still);
  const classes = props.classes.split(',') as SeatClass[];
  const carriageAt = (stop: number) => {
    const at = stops[stop - 1];
    return at && at.at !== 'front' ? at.index : null;
  };
  const index = carriageAt(nearest) ?? 0;
  // The roof closes as soon as the camera leaves, and the next one opens when that carriage is the nearest.
  const isOpen = hasArrived && carriageAt(ahead) === index;

  return (
    <Picture shadows dpr={sharpness()} resize={{ scroll: false }} ready={ready} onReady={onReady} onBroken={onBroken}>
      <WalkCamera walk={walk} classes={classes} stops={stops} still={still} onMove={(next) => setCamera((last) => (isSamePlace(last, next) ? last : next))} />
      <Light carriages={classes.length} near={isOpen && isThere ? carX(index) : null} />
      <Arriving walk={walk} still={still} onArrive={() => setHasArrived(true)}>
        <Engine />
        {classes.map((seatClass, i) => {
          const isHere = i === index;
          const open = !isHere || !isOpen ? 0 : stops[ahead - 1]?.at === 'seat' ? 'inside' : 1;
          const seats = carriages?.[i];
          return (
            <Carriage key={i} seatClass={seatClass} x={carX(i)} open={open} still={still} showInside={isHere}>
              {/* Seats are only put into the carriage that is near. */}
              {isHere && seats && <Seats carriage={seats} stateOf={stateOf} pointed={null} onPoint={null} onChoose={() => {}} />}
            </Carriage>
          );
        })}
      </Arriving>
      <CatchBroken>
        <Suspense fallback={null}>
          <Station station={station} departures={departures} carriages={classes.length} line={8} />
          <Surroundings x={carX(index)} />
        </Suspense>
      </CatchBroken>
    </Picture>
  );
}

const stateOf = (seat: SeatOnMap) => seat.state;

/** Large windows get fewer dots per pixel, so that the picture still moves smoothly. */
const MOST_PIXELS = 2_200_000;
const sharpness = () => Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight))));

const stageOf = (walk: React.RefObject<HTMLElement | null>) => walk.current!.querySelector<HTMLElement>('.walk-stage')!;
/** How much of the stage is in the window. At the top of the page that is only its upper part. */
const seenHeight = (stage: HTMLElement) => window.innerHeight - stage.getBoundingClientRect().top;

/** The train rolls in from the back, and stands still at 0. */
function Arriving({ walk, still, onArrive, children }: Pick<Props, 'walk'> & { still: boolean; onArrive: () => void; children: React.ReactNode }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const train = useRef<Group>(null);
  const seconds = useRef(still ? Infinity : 0);
  const slowPictures = useRef(0);

  useLayoutEffect(() => {
    train.current!.position.x = -metresToGo(seconds.current);
  }, []);
  useFrame((_, passed) => {
    if (seconds.current === Infinity) return;
    if (seenHeight(stageOf(walk)) < 150) return; // on a phone the train waits until somebody scrolls down to it
    const before = metresToGo(seconds.current);
    seconds.current += Math.min(passed, 0.05);
    const left = metresToGo(seconds.current);
    train.current!.position.x = -left;
    rollWheels(train.current!, before - left);
    // Its shadow comes along where that does not slow it down. Else it falls when the train has stopped.
    if (passed > 0.03) slowPictures.current += 1;
    if (left === 0 || slowPictures.current < 4) gl.shadowMap.needsUpdate = true;
    if (left === 0) {
      seconds.current = Infinity;
      onArrive();
    }
    invalidate();
  });
  return <group ref={train}>{children}</group>;
}

type CameraProps = Pick<Props, 'walk' | 'stops'> & { classes: SeatClass[]; still: boolean; onMove: (place: CameraPlace) => void };

/** The stop that is nearest to the camera, and the next one on its way. When it is there, both are the stop it is at. */
type CameraPlace = { nearest: number; ahead: number; isThere: boolean };
const isSamePlace = (a: CameraPlace, b: CameraPlace) => a.nearest === b.nearest && a.ahead === b.ahead && a.isThere === b.isThere;

const GAP = 24;
/** So large a metre has to be in the picture of a carriage, in pixels. */
const MIN_SCALE = 44;

type Size = { width: number; height: number };
/** What the signs leave free of the picture: first without a sign, then for every stop. */
function freeParts(walk: HTMLElement, seen: number, { width: all, height: high }: Size): Size[] {
  return [
    { width: all, height: MathUtils.clamp(seen, 120, high) },
    ...[...walk.querySelectorAll('.enamel-sign')].map((sign) => {
      const { left, width, height } = sign.getBoundingClientRect();
      // On a phone the signs are as wide as the picture and stand at its foot.
      return width < all * 0.6 ? { width: left - GAP, height: high } : { width: all, height: high - height - GAP };
    }),
  ];
}

function WalkCamera({ walk, classes, stops, still, onMove }: CameraProps) {
  const invalidate = useThree((state) => state.invalidate);
  const seatStop = stops.find((stop) => stop.at === 'seat');
  const places = useSeatPlaces(classes[seatStop?.index ?? 0] ?? 'STANDARD');
  const now = useRef<Walking>(null);
  const pose = useRef<Pose>(null);

  useEffect(() => {
    const look = () => invalidate();
    window.addEventListener('scroll', look, { passive: true });
    const observer = new ResizeObserver(look); // the signs grow when their text arrives
    for (const sign of walk.current!.querySelectorAll('.enamel-sign')) observer.observe(sign);
    look();
    return () => {
      window.removeEventListener('scroll', look);
      observer.disconnect();
    };
  }, [walk, stops, invalidate]);

  useFrame(({ camera, size }, passed) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const tops = [...walk.current!.querySelectorAll('.walk-stop')].map((section) => section.getBoundingClientRect().top + window.scrollY);
    const goal = nearestStop(window.scrollY, tops);
    now.current = still || !now.current ? { place: goal, speed: 0 } : walkTo(goal, now.current, Math.min(passed, 0.05));
    const { place } = now.current;
    if (place !== goal) invalidate();
    onMove({ nearest: Math.round(place), ahead: place < goal ? Math.floor(place) + 1 : place > goal ? Math.ceil(place) - 1 : goal, isThere: place === goal });

    // Below the form the roof of the platform fades out instead of being cut off.
    const stage = stageOf(walk);
    const { top } = stage.getBoundingClientRect();
    stage.style.maskImage = top < 1 ? 'none' : `linear-gradient(transparent, #000 ${Math.min(top, 64)}px)`;

    const free = freeParts(walk.current!, seenHeight(stage), size);
    const poseAt = (i: number): Pose => {
      const room = { ...free[i]!, minScale: MIN_SCALE };
      const stop = stops[i - 1];
      if (!stop) return trainPose(classes.length, room);
      if (stop.at === 'front') return frontPose(room);
      if (stop.at === 'carriage') return carriagePose(stop.index, room).pose;
      const seat = places.get('6A')!;
      return seatPose(seat.clone().setX(seat.x + carX(stop.index)), 'WINDOW', room);
    };
    const from = MathUtils.clamp(Math.floor(place), 0, stops.length - 1);
    const way = MathUtils.smoothstep(place - from, 0, 1);
    const start = poseAt(from);
    pose.current ??= copyPose(start);
    mixPoses(start, poseAt(from + 1), way, pose.current, TURN_FIRST);
    const [a, b] = [free[from]!, free[from + 1]!];
    aim(camera, pose.current, { left: 0, top: 0, width: MathUtils.lerp(a.width, b.width, way), height: MathUtils.lerp(a.height, b.height, way) }, size);
  }, -1);
  return null;
}

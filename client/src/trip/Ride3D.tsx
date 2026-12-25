import { Clone } from '@react-three/drei/core/Clone';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BufferGeometry, Color, ExtrudeGeometry, Float32BufferAttribute, Fog, InstancedMesh, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, Shape, Vector2, Vector3 } from 'three';
import type { Group, Material } from 'three';
import type { Trip } from '../lib/api';
import { Car, Engine, rollWheels } from '../train3d/Cars';
import { LANDSCAPE } from '../train3d/files';
import { loadModels, standStill, useModel } from '../train3d/models';
import { Picture } from '../train3d/Picture';
import { useReflections } from '../train3d/reflections';
import { aim, CAR_SPACING, copyPose, facing, halfAngle, mixPoses, standBack } from '../train3d/views';
import type { Pose } from '../train3d/views';
import { CatchBroken } from '../ui/CatchBroken';
import { placeCar, pointAt } from './line';
import type { Line, Spot } from './line';
import type { Ride } from './ride';
import { putSigns, Signs } from './Signs';
import { isOnLand } from './world';
import type { Point, World } from './world';

loadModels(LANDSCAPE);

type Props = { trip: Trip; world: World; line: Line; ride: Ride; still: boolean; ready: boolean; onReady: () => void; onBroken: () => void };

/** One step on the map in the 3D scene. */
const STEP = 0.1;
/** How much of the line the train covers. */
const TRAIN = 0.22;
/** The ground is this far below the top of the rails, in metres of the train. */
const GROUND = 0.6;
/** From the middle of a car to its bogies, in metres. */
const ENGINE = { front: 3.7, back: 6 };
const CARRIAGE = { front: 6, back: 6 };

/** Everything that depends on where the line lies, worked out once. */
function planScene(trip: Trip, line: Line) {
  const middle = pointAt(line, line.length / 2);
  const cars = trip.train.carriages.length + 1;
  /** How many steps on the map a metre of the small train takes. */
  const metre = (line.length * TRAIN) / (cars * CAR_SPACING);
  const place = ({ x, y }: Point, metres = 0) => new Vector3((x - middle.x) * STEP, metres * metre * STEP, (y - middle.y) * STEP);
  const ends = [pointAt(line, 0), pointAt(line, line.length)] as [Point, Point];
  const heading = Math.atan2(ends[1].y - ends[0].y, ends[1].x - ends[0].x);
  return { middle, cars, metre, place, ends, heading, size: line.length * STEP };
}
type Plan = ReturnType<typeof planScene>;

export default function Ride3D({ trip, world, line, ride, still, ready, onReady, onBroken }: Props) {
  const signs = useRef<HTMLDivElement>(null);
  const plan = useMemo(() => planScene(trip, line), [line, trip.train.carriages.length]);
  return (
    <div className="ride-view" data-ready={ready}>
      <Picture resize={{ scroll: false }} ready={ready} onReady={onReady} onBroken={onBroken}>
        <Daylight />
        <Land world={world} plan={plan} />
        <Track line={line} ride={ride} plan={plan} />
        <SmallTrain trip={trip} line={line} ride={ride} plan={plan} />
        <CatchBroken>
          <Suspense fallback={null}>
            <Platforms line={line} plan={plan} />
          </Suspense>
        </CatchBroken>
        <RideCamera trip={trip} line={line} ride={ride} plan={plan} still={still} signs={signs} />
      </Picture>
      <Signs ref={signs} trip={trip} />
    </div>
  );
}

function Daylight() {
  useReflections();
  return (
    <>
      <hemisphereLight args={['#ffffff', '#9c9789', 1.5]} />
      <directionalLight color="#fff4e2" intensity={2.1} position={[16, 40, 26]} />
    </>
  );
}

const PAGE = '#f6f5ef';
const LAND = '#e3e0d4';
const COAST = '#bdb8a6';

/** The land lies on the page like a thick plate, in the colour it has on the flat map. The page is the sea. */
function Land({ world, plan }: { world: World; plan: Plan }) {
  const [plate, grid] = useMemo(() => {
    const deep = plan.size * 0.012;
    const outline = (coast: Point[]) => coast.map((point) => plan.place(point)).map(({ x, z }) => new Vector2(x, -z));
    // A shore with land around it belongs to a lake. The only one is the Caspian Sea.
    const isLake = (coast: Point[]) => isOnLand(coast[0]!, world.coasts.filter((other) => other !== coast));
    const lakes = world.coasts.filter(isLake);
    const largest = world.coasts.reduce((a, b) => (b.length > a.length ? b : a), []);
    const shapes = world.coasts.filter((coast) => !lakes.includes(coast)).map((coast) => {
      const shape = new Shape(outline(coast));
      if (coast === largest) shape.holes = lakes.map((lake) => new Shape(outline(lake)));
      return shape;
    });
    const plate = new ExtrudeGeometry(shapes, { depth: deep, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -deep, 0);
    const up = plate.getAttribute('normal');
    const [top, side] = [new Color(LAND).toArray(), new Color(COAST).toArray()];
    plate.setAttribute('color', new Float32BufferAttribute(Array.from({ length: up.count }, (_, i) => (up.getY(i) > 0.5 ? top : side)).flat(), 3));
    return [plate, gridLines(plan)];
  }, [world, plan]);
  useEffect(
    () => () => {
      plate.dispose();
      grid.dispose();
    },
    [plate, grid],
  );
  return (
    <>
      <mesh geometry={plate}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
      <lineSegments geometry={grid}>
        <lineBasicMaterial color={COAST} transparent opacity={0.55} toneMapped={false} />
      </lineSegments>
    </>
  );
}

/** Thin lines on the map, half a degree apart. They show how fast the train goes. */
function gridLines(plan: Plan): BufferGeometry {
  const reach = 4000;
  const apart = 50;
  const points: Vector3[] = [];
  const from = (value: number) => Math.floor((value - reach) / apart) * apart;
  for (let x = from(plan.middle.x); x < plan.middle.x + reach; x += apart) points.push(plan.place({ x, y: plan.middle.y - reach }, 0.02), plan.place({ x, y: plan.middle.y + reach }, 0.02));
  for (let y = from(plan.middle.y); y < plan.middle.y + reach; y += apart) points.push(plan.place({ x: plan.middle.x - reach, y }, 0.02), plan.place({ x: plan.middle.x + reach, y }, 0.02));
  return new BufferGeometry().setFromPoints(points);
}

/** Half as wide as the coloured strip under the track, in metres. */
const STRIP = 3.8;

/** The line as on a map, and real track on it. Behind the train the line is yellow. */
function Track({ line, ride, plan }: { line: Line; ride: Ride; plan: Plan }) {
  const model = useModel('track');
  const passed = useRef<Mesh>(null);
  const strip = useMemo(() => stripAlong(line, plan), [line, plan]);
  const invalidate = useThree((state) => state.invalidate);

  const rails = useMemo(() => {
    const tile = CAR_SPACING * plan.metre;
    const start = line.distances[0]!;
    const amount = Math.ceil((line.distances.at(-1)! - start) / tile);
    const size = new Vector3(1.02, 1, 1).multiplyScalar(plan.metre * STEP);
    const places = Array.from({ length: amount }, (_, i) => {
      const spot = placeCar(line, start + (i + 0.5) * tile, tile / 2, tile / 2);
      return new Matrix4().compose(plan.place(spot, GROUND), turned(spot), size);
    });
    const copies: InstancedMesh[] = [];
    model.updateMatrixWorld(true);
    model.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const copy = new InstancedMesh(part.geometry, part.material as Material, amount);
      places.forEach((place, i) => copy.setMatrixAt(i, place.clone().multiply(part.matrixWorld)));
      copy.frustumCulled = false;
      copies.push(copy);
    });
    return copies;
  }, [model, line, plan]);
  useEffect(() => () => rails.forEach((copy) => copy.dispose()), [rails]);
  useEffect(() => () => strip.dispose(), [strip]);

  useFrame(() => {
    // From the first station to the middle of the train, which hides where exactly it ends.
    const done = line.distances.findLastIndex((distance) => distance <= ride.at * line.length + 1e-6);
    passed.current!.geometry.setDrawRange(6, (done - 1) * 6);
  });
  useEffect(() => ride.listen(invalidate), [ride, invalidate]);
  const passedStrip = useMemo(() => strip.clone(), [strip]);
  return (
    <>
      <mesh geometry={strip} position-y={0.12 * plan.metre * STEP}>
        <meshBasicMaterial color="#15181c" toneMapped={false} />
      </mesh>
      <mesh ref={passed} geometry={passedStrip} position-y={0.22 * plan.metre * STEP}>
        <meshBasicMaterial color="#f5b700" toneMapped={false} />
      </mesh>
      {rails.map((copy) => (
        <primitive key={copy.uuid} object={copy} />
      ))}
    </>
  );
}

/** A flat strip along the line, two triangles from each point to the next. */
function stripAlong(line: Line, plan: Plan): BufferGeometry {
  const half = STRIP * plan.metre;
  const positions = line.points.flatMap((point, i) => {
    const [a, b] = [line.points[Math.max(0, i - 1)]!, line.points[Math.min(line.points.length - 1, i + 1)]!];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const [outX, outY] = [(-(b.y - a.y) / long) * half, ((b.x - a.x) / long) * half];
    return [plan.place({ x: point.x + outX, y: point.y + outY }), plan.place({ x: point.x - outX, y: point.y - outY })].flatMap((corner) => corner.toArray());
  });
  const triangles = line.points.slice(1).flatMap((_, i) => [2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3]);
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(triangles);
}

const UP = new Vector3(0, 1, 0);
const turned = ({ heading }: Spot) => new Quaternion().setFromAxisAngle(UP, -heading);

function SmallTrain({ trip, line, ride, plan }: { trip: Trip; line: Line; ride: Ride; plan: Plan }) {
  const train = useRef<Group>(null);
  const rolled = useRef(ride.at);
  useFrame(() => {
    const cars = train.current!.children;
    cars.forEach((car, i) => {
      const { front, back } = i === 0 ? ENGINE : CARRIAGE;
      const middle = ride.at * line.length + ((cars.length - 1) / 2 - i) * CAR_SPACING * plan.metre;
      const spot = placeCar(line, middle, front * plan.metre, back * plan.metre);
      car.position.copy(plan.place(spot, GROUND));
      car.quaternion.copy(turned(spot));
    });
    rollWheels(train.current!, ((ride.at - rolled.current) * line.length) / plan.metre);
    rolled.current = ride.at;
  });
  const size = plan.metre * STEP;
  return (
    <group ref={train}>
      <group scale={size}>
        <Engine />
      </group>
      {trip.train.carriages.map((seatClass, i) => (
        <group key={i} scale={size}>
          <SmallCarriage name={seatClass === 'FIRST' ? 'carriage-first' : 'carriage-standard'} />
        </group>
      ))}
    </group>
  );
}

function SmallCarriage({ name }: { name: 'carriage-first' | 'carriage-standard' }) {
  const copy = useRef<Group>(null);
  return <Car model={useModel(name)} copy={copy} />;
}

/** A short platform at both stations, on the side of the track that is away from the camera. */
function Platforms({ line, plan }: { line: Line; plan: Plan }) {
  const model = useModel('station-platform');
  const all = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    standStill(all.current!);
    invalidate();
  }, [model, line, plan, invalidate]);
  const tile = CAR_SPACING * plan.metre;
  return (
    <group ref={all}>
      {[0, line.length].flatMap((station) =>
        [-0.5, 0.5].map((shift) => {
          const spot = placeCar(line, station + shift * tile, tile / 2, tile / 2);
          const away = Math.cos(spot.heading) < 0 ? Math.PI : 0;
          return (
            <group key={`${station} ${shift}`} position={plan.place(spot, GROUND)} rotation-y={away - spot.heading} scale={plan.metre * STEP}>
              <Clone object={model} />
            </group>
          );
        }),
      )}
    </group>
  );
}

/** Room for the signs, and for the controls below, in pixels. */
const ROOM = { side: (width: number) => MathUtils.clamp(width * 0.08, 60, 140), top: 108, bottom: 88 };
const FROM_ABOVE = -48;
/** The camera looks north, or at most this far to the side, so the map stays easy to read. */
const MOST_TURN = 65;

/** Where the camera looks when it is close: at the nose of the train, a little from the side. */
function closeView(heading: number): { turn: number; tilt: number } {
  const degrees = MathUtils.radToDeg(heading);
  const [noseRight, noseLeft] = [50 - degrees, 130 - degrees].map((angle) => MathUtils.euclideanModulo(angle + 180, 360) - 180) as [number, number];
  const best = Math.abs(noseRight) < Math.abs(noseLeft) ? noseRight : noseLeft;
  const turn = MathUtils.clamp(best, -MOST_TURN, MOST_TURN);
  // A train to the north-west is seen exactly from the side. Then the view is better from a little higher.
  return { turn, tilt: MathUtils.mapLinear(Math.min(Math.abs(best - turn), 35), 0, 35, -15, -27) };
}

type CameraProps = { trip: Trip; line: Line; ride: Ride; plan: Plan; still: boolean; signs: React.RefObject<HTMLDivElement | null> };

/** Shows the whole line first, then flies down to the train and goes along, and rises again at the end. */
function RideCamera({ trip, line, ride, plan, still, signs }: CameraProps) {
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const pose = useRef<Pose>(null);
  useLayoutEffect(() => {
    scene.fog = new Fog(PAGE);
    return () => {
      scene.fog = null;
    };
  }, [scene]);
  useEffect(() => invalidate(), [plan, invalidate]);

  useFrame(({ camera, size }) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const side = ROOM.side(size.width);
    const free = { left: side, top: ROOM.top, width: size.width - 2 * side, height: size.height - ROOM.top - ROOM.bottom };
    const aspect = free.width / free.height;
    const { turn, tilt } = closeView(plan.heading);

    const above: Pose = { position: new Vector3(), rotation: facing(turn * 0.25, FROM_ABOVE), spread: halfAngle(30), near: 1, focus: 1 };
    above.position = standBack(line.points.filter((_, i) => i % 5 === 0).map((point) => plan.place(point)), above.rotation, above.spread, aspect);
    above.focus = above.position.length();
    above.near = above.focus * 0.2;

    // The nearer half of the train is what it looks at. On a phone the tail may leave the picture.
    const trainLong = plan.cars * CAR_SPACING * plan.metre;
    const trainAt = pointAt(line, ride.at * line.length);
    const close: Pose = { position: new Vector3(), rotation: facing(turn, tilt), spread: halfAngle(34), near: 1, focus: 1 };
    const looked = plan.place(pointAt(line, ride.at * line.length + trainLong * MathUtils.mapLinear(MathUtils.clamp(aspect, 1, 2.4), 1, 2.4, 0.3, 0.14)), 2);
    close.focus = (trainLong * STEP * 0.42) / (close.spread * MathUtils.clamp(aspect, 1.3, 2.4));
    close.position.set(0, 0, close.focus).applyQuaternion(close.rotation).add(looked);
    close.near = close.focus * 0.05;

    const closeness = still ? 0 : MathUtils.smoothstep(ride.at, 0, 0.22) * (1 - MathUtils.smoothstep(ride.at, 0.8, 1));
    pose.current ??= copyPose(above);
    mixPoses(above, close, closeness, pose.current);
    aim(camera, pose.current, free, size);
    camera.far = pose.current.focus * 12;
    camera.updateProjectionMatrix();
    const fog = scene.fog as Fog;
    fog.near = pose.current.focus * 1.5;
    fog.far = pose.current.focus * 6;

    const inPicture = (point: Vector3) => {
      const seen = point.project(camera);
      return { x: ((seen.x + 1) / 2) * size.width, y: ((1 - seen.y) / 2) * size.height * (seen.z < 1 ? 1 : NaN) };
    };
    const [from, to] = plan.ends;
    putSigns(signs.current!, { from: inPicture(plan.place(from, 5.4)), to: inPicture(plan.place(to, 5.4)), train: inPicture(plan.place(trainAt, 5)) }, trip, ride.at, size.width, size.height);
  }, -1);
  return null;
}

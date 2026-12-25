import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { MathUtils, Vector3 } from 'three';
import type { CarriageOnMap, SeatOnMap, SeatState, Trip } from '../lib/api';
import { CLASS_NAME, money, POSITION_NAME } from '../lib/format';
import { useLive } from '../lib/useLive';
import { useMedia } from '../lib/useMedia';
import { CatchBroken } from '../ui/CatchBroken';
import { ArrowIcon } from '../ui/icons';
import { CameraRig, nameOf } from './CameraRig';
import { Carriage, Engine } from './Cars';
import { Light } from './Light';
import { loadModels } from './models';
import { Picture } from './Picture';
import { MAX_CLICK_MOVE, placeName, Seats, useSeatPlaces } from './Seats';
import { Station, Surroundings } from './Station';
import { useDrag } from './useDrag';
import { carriagePose, carX, STRAIGHT } from './views';
import type { Look, View } from './views';

loadModels();

export type Train3DProps = {
  trip: Trip | null;
  carriages: CarriageOnMap[];
  stateOf: (seat: SeatOnMap) => SeatState;
  stateName: Record<SeatState, string>;
  /** Whose seat it is, as a number. Only with more than one passenger. */
  ownerOf: (seat: SeatOnMap) => number | null;
  /** The number of the carriage to look into, or null for the whole train. */
  opened: number | null;
  onOpen: (number: number | null) => void;
  /** Look around as if sitting in this seat. */
  seenFrom: SeatOnMap | null;
  onSeeFrom: (seat: SeatOnMap | null) => void;
  /** The seat the button "View from seat …" is about. */
  viewSeat: SeatOnMap | null;
  /** What the mouse or the keyboard points at. */
  pointed: SeatOnMap | null;
  onPoint: (seat: SeatOnMap | null) => void;
  pointedCarriage: number | null;
  onPointCarriage: (number: number | null) => void;
  onChoose: (seat: SeatOnMap) => void;
  /** The graphics chip gave up. */
  onBroken: () => void;
  ready: boolean;
  onReady: () => void;
  /** The same seats for the keyboard and for screen readers. */
  children?: ReactNode;
};

/** The train in 3D, with the buttons that move the camera. Loaded only when somebody looks at it. */
export default function Train3D(props: Train3DProps) {
  const { opened, carriages, seenFrom, viewSeat, onSeeFrom, onOpen, ready, pointed, stateOf, ownerOf } = props;
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const minScale = useMedia('(pointer: coarse)') ? 76 : 32;
  const column = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const { covered, room } = useRoom(column, picture);

  const index = carriages.findIndex((carriage) => carriage.number === opened);
  const carriage = carriages[index];
  const look = useRef<Look>({ ...STRAIGHT });
  const redraw = useRef(() => {});
  const viewName = `${index} ${seenFrom?.id}`;
  useLayoutEffect(() => {
    look.current = { ...STRAIGHT };
  }, [viewName]);

  const { reach, scale } = index >= 0 && !seenFrom ? carriagePose(index, { ...room, minScale }) : { reach: 0, scale: minScale };
  // In degrees. The whole train is seen from low down already, and from below the ground there is nothing to see.
  const limits = seenFrom ? { turn: 150, up: 40, down: 40 } : index >= 0 ? { turn: 38, up: 24, down: 24 } : { turn: 12, up: 16, down: 5 };
  function move({ along = 0, turn = 0, tilt = 0 }: Partial<Look>) {
    const now = look.current;
    now.along = MathUtils.clamp(now.along + along, -reach, reach);
    now.turn = MathUtils.clamp(now.turn + turn, -limits.turn, limits.turn);
    now.tilt = MathUtils.clamp(now.tilt + tilt, -limits.down, limits.up);
    redraw.current();
  }
  const drag = useDrag((dx, dy) => {
    if (seenFrom) move({ turn: dx * 0.16, tilt: -dy * 0.12 });
    else if (reach > 0) move({ along: -dx / scale });
    else move({ turn: -dx * 0.18, tilt: dy * 0.14 });
  });
  function sitDown(seat: SeatOnMap | null) {
    // The button that is pressed goes away with its view. Its counterpart gets the focus, if the seat is still there.
    flushSync(() => onSeeFrom(seat));
    const button = (!seat && tools.current?.querySelector<HTMLElement>('.stage-view')) || tools.current?.querySelector<HTMLElement>('.stage-back');
    button?.focus({ preventScroll: true });
  }
  const goBack = () => (seenFrom ? sitDown(null) : onOpen(null));
  // The same without dragging: one step to the front or to the back, or a turn of the head.
  const step = (side: 1 | -1) => (seenFrom ? move({ turn: -side * 45 }) : move({ along: side * (room.width / scale) * 0.75 }));

  return (
    <div ref={column} className="stage-column" onKeyDown={(event) => event.key === 'Escape' && index >= 0 && goBack()}>
      <div ref={picture} className="stage-picture" {...drag}>
        <Picture shadows ready={ready} onReady={props.onReady} onBroken={props.onBroken}>
          <Scene {...props} index={index} look={look} covered={covered} minScale={minScale} still={still} redraw={redraw} onReach={(x) => move({ along: x - look.current.along })} labels={labels} />
        </Picture>
        <div ref={labels} aria-hidden="true" className="stage-labels">
          {!carriage &&
            carriages.map(({ number }) => (
              <span key={number} data-at={number} data-pointed={number === props.pointedCarriage} className="stage-number">
                {number}
              </span>
            ))}
          {carriage &&
            !seenFrom &&
            [...new Set(carriage.seats.map((seat) => seat.row))].map((row) => (
              <span key={row} data-at={`${carriage.number}-${row}`} className="stage-row">
                {row}
              </span>
            ))}
          {carriage &&
            !seenFrom &&
            carriage.seats.map(
              (seat) =>
                ownerOf(seat) &&
                seat.id !== pointed?.id && (
                  <span key={seat.id} data-at={seat.id} className="stage-badge">
                    {ownerOf(seat)}
                  </span>
                ),
            )}
          {carriage && !seenFrom && pointed && (
            <span key="pointed" data-at={pointed.id} className="stage-label">
              <strong>{pointed.id}</strong> {props.stateName[stateOf(pointed)]}
              <br />
              {POSITION_NAME[pointed.position]}, {CLASS_NAME[carriage.seatClass].toLowerCase()}, {money(carriage.priceKurus)}
            </span>
          )}
        </div>
      </div>
      {ready && (
        <div ref={tools} className="stage-tools">
          {index >= 0 && (
            <button type="button" className="stage-button stage-back" onClick={goBack}>
              <ArrowIcon className="size-5 rotate-180" />
              {seenFrom ? 'Back to the seats' : 'Whole train'}
            </button>
          )}
          {(reach > 0 || seenFrom) && (
            <div className="stage-steps">
              <button type="button" className="stage-button" aria-label={seenFrom ? 'Look left' : 'Towards the back'} onClick={() => step(-1)}>
                <ArrowIcon className="rotate-180" />
              </button>
              <button type="button" className="stage-button" aria-label={seenFrom ? 'Look right' : 'Towards the front'} onClick={() => step(1)}>
                <ArrowIcon />
              </button>
            </div>
          )}
          {viewSeat && !seenFrom && (
            <button type="button" className="stage-button stage-view" onClick={() => sitDown(viewSeat)}>
              View from seat {viewSeat.id}
            </button>
          )}
        </div>
      )}
      <div className="stage-keys">{props.children}</div>
    </div>
  );
}

type SceneProps = Train3DProps & {
  index: number;
  look: React.RefObject<Look>;
  covered: number;
  minScale: number;
  still: boolean;
  redraw: React.RefObject<() => void>;
  /** Show the part of the carriage at this distance from its middle. */
  onReach: (x: number) => void;
  labels: React.RefObject<HTMLDivElement | null>;
};

function Scene({ index, look, covered, minScale, still, redraw, onReach, labels, ...props }: SceneProps) {
  const { trip, carriages, seenFrom, viewSeat, pointed, pointedCarriage, stateOf } = props;
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const places = useSeatPlaces(carriages[index]?.seatClass ?? 'STANDARD');
  const place = seenFrom && places.get(placeName(seenFrom));
  const view: View =
    index < 0
      ? { at: 'train' }
      : seenFrom && place
        ? { at: 'seat', index, seat: place.clone().setX(place.x + carX(index)), position: seenFrom.position }
        : { at: 'carriage', index };

  useEffect(() => {
    redraw.current = invalidate;
  }, [redraw, invalidate]);
  // A small screen shows only a part of the carriage: the part with the own seat, or with the one the keyboard is on.
  useEffect(() => {
    const own = view.at === 'carriage' && viewSeat && places.get(placeName(viewSeat));
    if (own) onReach(own.x);
  }, [nameOf(view)]);
  useEffect(() => {
    if (pointed && document.activeElement?.closest('.stage-keys')) onReach(places.get(placeName(pointed))?.x ?? 0);
  }, [pointed]);
  useEffect(() => invalidate()); // something has changed, or this would not have been rendered
  useFrame(({ size }) => {
    // All sizes are read before the first label moves. Otherwise the browser lays out the page again for each of them.
    const all = [...labels.current!.children].map((label) => ({ label: label as HTMLElement, width: (label as HTMLElement).offsetWidth, height: (label as HTMLElement).offsetHeight }));
    for (const { label, width, height } of all) {
      const [number, inside] = label.dataset.at!.split('-');
      const x = carX(carriages.findIndex((carriage) => carriage.number === Number(number)));
      const seat = inside && places.get(inside);
      const row = inside && places.get(`${inside}A`);
      const place = seat ? new Vector3(seat.x - 0.3, seat.y + 1.36, seat.z) : row ? new Vector3(row.x, 0.7, 1.5) : new Vector3(0, 4.35, 0);
      const seen = place.setX(place.x + x).project(camera);
      const at = { x: ((seen.x + 1) / 2) * size.width, y: ((1 - seen.y) / 2) * size.height };
      putLabel(label, at, width / 2 + 6, height, size.width - covered);
    }
  });
  const [arrivedAt, setArrivedAt] = useState('');
  const hasArrived = arrivedAt === nameOf(view);
  useEffect(() => {
    labels.current!.dataset.arrived = String(hasArrived);
  }, [labels, hasArrived]);
  const isOverSomething = pointed !== null || pointedCarriage !== null;
  useEffect(() => {
    gl.domElement.parentElement!.style.cursor = isOverSomething ? 'pointer' : '';
  }, [gl, isOverSomething]);

  return (
    <>
      <Light carriages={carriages.length} near={index >= 0 && hasArrived ? carX(index) : null} />
      <CameraRig view={view} carriages={carriages.length} look={look} covered={covered} minScale={minScale} still={still} onArrive={setArrivedAt} />
      <Engine />
      {carriages.map((carriage, i) => {
        const isHere = i === index;
        const isSeenFromAbove = isHere && view.at === 'carriage';
        const isPointed = view.at === 'train' && carriage.number === pointedCarriage;
        return (
          <group key={carriage.number}>
            <Carriage seatClass={carriage.seatClass} x={carX(i)} open={isSeenFromAbove ? 1 : isHere ? 'inside' : isPointed ? 0.45 : 0} still={still} showInside={isHere}>
              <Seats
                carriage={carriage}
                stateOf={stateOf}
                pointed={isSeenFromAbove ? pointed : null}
                onPoint={isSeenFromAbove ? props.onPoint : null}
                onChoose={props.onChoose}
              />
            </Carriage>
            {!isHere && view.at !== 'seat' && (
              <Entrance number={carriage.number} x={carX(i)} onPointCarriage={props.onPointCarriage} onOpen={props.onOpen} />
            )}
          </group>
        );
      })}
      {/* The train is what matters. If the platform can't be loaded, the train stands there without it. */}
      <CatchBroken>
        <Suspense fallback={null}>
          <LiveStation trip={trip} carriages={carriages.length} />
          <Surroundings x={carX(Math.max(0, index))} />
        </Suspense>
      </CatchBroken>
    </>
  );
}

/** The height of the button in the corner, in pixels. */
const BUTTON_ROW = 62;

/**
 * Puts a label above its place in the picture, but never partly outside it or behind the button. Row
 * numbers hang below their place, and go out of the picture with it.
 */
function putLabel(label: HTMLElement, { x, y }: { x: number; y: number }, half: number, height: number, free: number) {
  if (label.className === 'stage-row') {
    label.style.transform = `translate(${x}px, ${y}px) translate(-50%, 0)`;
    label.style.visibility = x < half || x > free - half ? 'hidden' : 'visible';
    return;
  }
  const top = height + (label.dataset.at!.includes('-') ? BUTTON_ROW : 0);
  label.style.transform = `translate(${MathUtils.clamp(x, half, free - half)}px, ${Math.max(y, top)}px) translate(-50%, -100%)`;
  label.style.visibility = 'visible';
}

/** A whole carriage as one large button. */
function Entrance({ number, x, onPointCarriage, onOpen }: Pick<Train3DProps, 'onPointCarriage' | 'onOpen'> & { number: number; x: number }) {
  return (
    <mesh
      visible={false}
      position={[x, 2.2, 0]}
      onPointerOver={(event) => {
        event.stopPropagation();
        if (event.pointerType === 'mouse') onPointCarriage(number);
      }}
      onPointerOut={() => onPointCarriage(null)}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta > MAX_CLICK_MOVE) return;
        onPointCarriage(null);
        onOpen(number);
      }}
    >
      <boxGeometry args={[18, 4, 3]} />
    </mesh>
  );
}

function LiveStation({ trip, carriages }: { trip: Trip | null; carriages: number }) {
  const { data } = useLive<{ departures: Trip[] }>(trip && `/departures?station=${trip.from.code}&limit=4`, 60);
  return <Station station={trip?.from ?? null} departures={data?.departures ?? []} carriages={carriages} />;
}

/** How much of the picture is free. On wide screens the summary covers the right side. */
function useRoom(column: React.RefObject<HTMLElement | null>, picture: React.RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState({ covered: 0, room: { width: 800, height: 400 } });
  useLayoutEffect(() => {
    const measure = () => {
      const all = picture.current!.getBoundingClientRect();
      const gap = all.right - column.current!.getBoundingClientRect().right;
      const covered = gap > 60 ? gap : 0;
      setRoom((last) =>
        last.covered === covered && last.room.width === all.width - covered && last.room.height === all.height
          ? last
          : { covered, room: { width: all.width - covered, height: all.height } },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column.current!);
    observer.observe(picture.current!);
    return () => observer.disconnect();
  }, [column, picture]);
  return room;
}


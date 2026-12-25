import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CanvasTexture, MathUtils, Mesh, MeshLambertMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Group } from 'three';
import type { Ticket, Trip } from '../lib/api';
import { drawable, hasFonts, loadFonts } from '../train3d/lettering';
import { loadModels, useModel } from '../train3d/models';
import { Picture } from '../train3d/Picture';
import { useDrag } from '../train3d/useDrag';
import { aim, halfAngle } from '../train3d/views';
import { loadWorld } from '../trip/world';
import { drawBack, drawFront } from './print';

loadModels(['ticket']);

type Props = {
  trip: Trip;
  ticket: Ticket;
  /** How often it has been turned over. With an odd number the back is seen. */
  turns: number;
  onTurn: (turns: number) => void;
  still: boolean;
  ready: boolean;
  onReady: () => void;
  onBroken: () => void;
};

/** How far a finger may slip and still count as a tap. */
const TAP = 6;
/** The height of the QR code on the ticket, and how large it should be in the picture, in pixels. */
const CODE = 0.69;
const EASY_TO_SCAN = 260;
/** Moving across this much of the picture turns the ticket over once. */
const HALF_TURN = 0.55;

/** A paper ticket to turn over: with a tap, by dragging, or with the button next to it. */
export default function Ticket3D({ ready, onReady, onBroken, ...props }: Props) {
  const { turns, onTurn } = props;
  const box = useRef<HTMLDivElement>(null);
  const hand = useRef<Hand>({ turned: 0, far: 0, leanX: 0, leanY: 0, redraw: () => {} });
  const drag = useDrag(
    (dx, dy) => {
      const { current } = hand;
      current.turned += dx / (box.current!.clientWidth * HALF_TURN);
      current.far += Math.abs(dx) + Math.abs(dy);
      current.redraw();
    },
    () => {
      const { turned, far } = hand.current;
      Object.assign(hand.current, { turned: 0, far: 0 });
      if (far < TAP) onTurn(turns + 1);
      // A third of the way is enough. The rest it does by itself.
      else onTurn(turns + Math.sign(turned) * Math.floor(Math.abs(turned) + 0.67));
      hand.current.redraw();
    },
  );
  const lean = (x: number, y: number) => {
    Object.assign(hand.current, { leanX: x, leanY: y });
    hand.current.redraw();
  };
  return (
    <div
      ref={box}
      aria-hidden="true"
      className="ticket-picture"
      {...drag}
      onPointerMove={({ pointerType, clientX, clientY }) => {
        if (pointerType !== 'mouse') return;
        const { left, top, width, height } = box.current!.getBoundingClientRect();
        lean(((clientX - left) / width) * 2 - 1, ((clientY - top) / height) * 2 - 1);
      }}
      onPointerLeave={() => lean(0, 0)}
    >
      <Picture ready={ready} onReady={onReady} onBroken={onBroken}>
        <PaperTicket {...props} hand={hand} />
      </Picture>
    </div>
  );
}

/** What the hand or the mouse does with the ticket: turning it, in half turns, and leaning it a little. */
type Hand = { turned: number; far: number; leanX: number; leanY: number; redraw: () => void };

function PaperTicket({ trip, ticket, turns, still, hand }: Omit<Props, 'ready' | 'onReady' | 'onBroken'> & { hand: React.RefObject<Hand> }) {
  const model = useModel('ticket');
  const invalidate = useThree((state) => state.invalidate);
  const paper = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);

  const sides = useMemo(() => ({ front: drawable(2048, 880), back: drawable(2048, 880) }), []);
  const copy = useMemo(() => {
    const copy = model.clone();
    for (const [name, side] of [['TicketFront', sides.front], ['TicketBack', sides.back]] as const) {
      const face = copy.getObjectByName(name);
      if (face instanceof Mesh) face.material = new MeshLambertMaterial({ map: side.texture, toneMapped: false });
    }
    return copy;
  }, [model, sides]);
  const blot = useMemo(softBlot, []);
  useEffect(
    () => () => {
      for (const { texture } of [sides.front, sides.back, { texture: blot }]) texture.dispose();
    },
    [sides, blot],
  );

  // Each side is printed while it can't be seen. So another ticket shows up as this one turns round.
  const toPrint = useRef({ front: true, back: true });
  const print = useRef((_side: 'front' | 'back') => {});
  const world = useRef('');
  const now = useRef({ turns: still ? turns : turns - 0.62, leanX: 0, leanY: 0, isNew: true });
  useLayoutEffect(() => {
    print.current = (side) => {
      (side === 'front' ? drawFront : drawBack)(sides[side], trip, ticket, world.current);
      sides[side].texture.needsUpdate = true;
      toPrint.current[side] = false;
    };
    const printBoth = () => {
      print.current('front');
      print.current('back');
      invalidate();
    };
    let isGone = false;
    if (now.current.isNew || still) printBoth();
    else toPrint.current = { front: true, back: true };
    now.current.isNew = false;
    invalidate();
    // Again when the lettering and the map are there. Usually they have been loaded long ago.
    const text = JSON.stringify([trip, ticket]);
    const isComplete = hasFonts(text) && world.current !== '';
    Promise.all([loadFonts(text), loadWorld()]).then(
      ([, { path }]) => {
        world.current = path;
        if (!isGone && !isComplete) printBoth();
      },
      () => {},
    );
    return () => {
      isGone = true;
    };
  }, [ticket.code, sides, invalidate]);

  useEffect(() => {
    hand.current.redraw = invalidate;
    invalidate();
  }, [hand, invalidate, turns]);

  useFrame(({ camera, gl, size }, passed) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    // The picture reaches below its place on the page, so the shadow is not cut off.
    const height = gl.domElement.closest('.ticket-stage')?.clientHeight ?? size.height;
    const seconds = Math.min(passed, 0.05);
    const { turned, leanX, leanY } = hand.current;
    const goal = { turns: turns + turned, leanX, leanY };
    const last = now.current;
    const move = (name: 'turns' | 'leanX' | 'leanY', speed: number) => {
      const next = still ? goal[name] : MathUtils.damp(last[name], goal[name], speed, seconds);
      last[name] = Math.abs(goal[name] - next) < 0.0004 ? goal[name] : next;
    };
    move('turns', turned === 0 ? 5.5 : 24);
    move('leanX', 6);
    move('leanY', 6);
    if (last.turns !== goal.turns || last.leanX !== leanX || last.leanY !== leanY) invalidate();

    const angle = last.turns * Math.PI;
    const facing = Math.cos(angle); // 1 the front, -1 the back
    if (toPrint.current.front && facing < 0) print.current('front');
    if (toPrint.current.back && facing > 0) print.current('back');
    // The front lies a little askew, like in a hand. The code is held straight, so it can be scanned.
    const isFront = MathUtils.smoothstep(facing, -0.2, 1);
    paper.current!.rotation.set(-0.05 * isFront + last.leanY * 0.09, angle - 0.1 * isFront + last.leanX * 0.13, 0);
    shadow.current!.scale.x = Math.max(0.12, Math.abs(Math.cos(paper.current!.rotation.y)));

    // As close as the whole ticket fits, and a little further away while it turns.
    const spread = halfAngle(26);
    const aspect = size.width / height;
    const away = (wide: number, high: number) => Math.max(wide / (2 * spread * aspect), high / (2 * spread));
    const whole = away(2.28, 1.12);
    // On a phone the code would be small like that, so there it comes closer.
    const codeSize = (CODE * height) / (2 * spread * whole);
    const near = Math.max(away(0.92, 0.92), whole * Math.min(1, codeSize / EASY_TO_SCAN));
    const distance = MathUtils.lerp(whole, near, MathUtils.smoothstep(-facing, -0.3, 1)) + 0.45 * Math.abs(Math.sin(angle));
    aim(camera, { position: new Vector3(0, 0, distance), rotation: new Quaternion(), spread, near: 0.1, focus: distance }, { left: 0, top: 0, width: size.width, height }, size);
  });

  return (
    <>
      {/* Facing the camera, the paper gets exactly as much light as it needs to show its real colours. */}
      <hemisphereLight args={['#ffffff', '#ffffff', 2]} />
      <directionalLight intensity={1.31} position={[1.5, 3, 6]} />
      {/* So far back that the ticket never touches it while it turns. */}
      <mesh ref={shadow} position={[0.03, -0.12, -1.05]}>
        <planeGeometry args={[3.5, 1.9]} />
        <meshBasicMaterial map={blot} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={paper}>
        <primitive object={copy} />
      </group>
    </>
  );
}

/** A soft shadow, dark in the middle. */
function softBlot(): CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 });
  const c = canvas.getContext('2d')!;
  c.filter = 'blur(9px)';
  c.fillStyle = 'rgb(21 24 28 / 0.34)';
  c.fillRect(30, 24, 196, 80);
  return new CanvasTexture(canvas);
}

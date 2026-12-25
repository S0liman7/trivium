import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { CanvasProps } from '@react-three/fiber';
import { Suspense, useEffect, useRef } from 'react';
import { NeutralToneMapping } from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { forgetFailedModels, releaseModels } from './models';

type Props = Pick<CanvasProps, 'dpr' | 'resize' | 'children'> & {
  shadows?: boolean;
  /** Set this to true once `onReady` was called. Until then nothing is drawn. */
  ready: boolean;
  onReady: () => void;
  /** The graphics chip gave up. */
  onBroken: () => void;
};

/** The canvas of every 3D view. It only draws a new picture when something has changed. */
export function Picture({ shadows = false, dpr = [1, 2], ready, onReady, onBroken, children, ...props }: Props) {
  // When this goes away because a model is missing, the next try really downloads it again.
  useEffect(() => forgetFailedModels, []);
  return (
    <Canvas
      frameloop={ready ? 'demand' : 'never'}
      dpr={dpr}
      shadows={shadows && 'percentage'}
      // The check is for people who write shaders. It waits for every one of them, which takes long.
      gl={{ toneMapping: NeutralToneMapping, debug: { checkShaderErrors: false, onShaderError: null } }}
      camera={{ fov: 30, near: 1, far: 420 }}
      {...props}
    >
      <Suspense fallback={null}>
        {children}
        <Watch onReady={onReady} onBroken={onBroken} />
        <KeepUp />
      </Suspense>
    </Canvas>
  );
}

/** How sharp this device draws while something moves. 1 is as sharp as when it stands still. */
let sharpness = 1;

/**
 * A graphics chip that can't keep up draws fewer dots while something moves. That is hard to see in
 * a moving picture, and a moment after everything stands still it is drawn sharply again.
 *
 * The canvas keeps its size, because making another one takes as long as several pictures. Only a
 * part of it is drawn, and stretched over the whole.
 */
function KeepUp() {
  const canvas = useThree((state) => state.gl.domElement);
  const pace = useRef(1 / 60); // seconds from one picture to the next, on average
  const timer = useRef<number>(undefined);
  useEffect(() => {
    canvas.style.transformOrigin = 'bottom left';
    canvas.style.pointerEvents = 'none'; // the element around it takes them, and is never stretched
    return () => window.clearTimeout(timer.current);
  }, [canvas]);

  useFrame(({ gl, invalidate }, passed) => {
    const isMoving = passed < 0.1;
    if (isMoving) pace.current += (Math.min(passed, 1 / 30) - pace.current) * 0.06;
    if (pace.current > 1 / 48 && sharpness > 0.55) {
      sharpness *= 0.8;
      pace.current = 1 / 60;
    }
    const share = isMoving ? sharpness : 1;
    const [width, height] = [Math.round(canvas.width * share), Math.round(canvas.height * share)];
    gl.setViewport(0, 0, width / gl.getPixelRatio(), height / gl.getPixelRatio());
    canvas.style.transform = share === 1 ? '' : `scale(${canvas.width / width}, ${canvas.height / height})`;
    window.clearTimeout(timer.current);
    if (share < 1) timer.current = window.setTimeout(invalidate, 180); // the sharp one
  });
  return null;
}

function Watch({ onReady, onBroken }: Pick<Props, 'onReady' | 'onBroken'>) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  // Everything is prepared before the first picture, so the page does not freeze.
  useEffect(() => prepare(gl, scene, camera, onReady), []);
  useEffect(
    () => () => {
      // In development React rehearses this once, while the canvas is still in the page.
      if (!gl.domElement.isConnected) releaseModels(gl);
    },
    [gl],
  );
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', onBroken);
    return () => canvas.removeEventListener('webglcontextlost', onBroken);
  }, [gl, onBroken]);
  return null;
}

/**
 * Gets all shaders ready without freezing the page, then calls `done`. three has `compileAsync` for
 * this, but that breaks off when a part of the scene is thrown away in the meantime.
 */
function prepare(gl: WebGLRenderer, scene: Scene, camera: Camera, done: () => void): () => void {
  const waiting = gl.compile(scene, camera);
  const check = () => {
    for (const material of waiting) {
      const { currentProgram } = gl.properties.get(material) as { currentProgram?: { isReady(): boolean } };
      if (!currentProgram || currentProgram.isReady()) waiting.delete(material);
    }
    if (waiting.size > 0) return;
    window.clearInterval(timer);
    done();
  };
  const timer = window.setInterval(check, 16);
  return () => window.clearInterval(timer);
}

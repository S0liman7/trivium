import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import { Vector3 } from 'three';
import type { DirectionalLight } from 'three';
import { useReflections } from './reflections';
import { CAR_SPACING } from './views';

const SUN = new Vector3(16, 40, 26);

/**
 * Daylight with soft shadows. The shadows are only drawn again when something has moved. `near` is
 * where the camera is close: all the detail goes to the shadows there. Null is the whole train.
 */
export function Light({ carriages, near }: { carriages: number; near: number | null }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const sun = useRef<DirectionalLight>(null);
  const half = near === null ? ((carriages + 2) * CAR_SPACING) / 2 : CAR_SPACING;
  const middle = near ?? (-carriages * CAR_SPACING) / 2;

  useReflections();
  useLayoutEffect(() => {
    const { shadow, target, position } = sun.current!;
    target.position.set(middle, 0, 0);
    target.updateMatrixWorld();
    position.copy(SUN).add(target.position);
    // Turned so that the train lies straight in the shadow picture. Then a long, low picture is enough.
    const towardsSun = SUN.clone().normalize();
    const alongTrain = new Vector3(1, 0, 0).addScaledVector(towardsSun, -towardsSun.x).normalize();
    const { camera } = shadow;
    camera.up.crossVectors(towardsSun, alongTrain);
    [camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far] = [-half, half, 12, -9, 1, 2 * SUN.length()];
    camera.updateProjectionMatrix();
    shadow.normalBias = 0.03;
    shadow.radius = 2;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, half, middle, invalidate]);

  return (
    <>
      <hemisphereLight args={['#ffffff', '#9c9789', 1.35]} />
      <directionalLight ref={sun} color="#fff4e2" intensity={2.1} castShadow shadow-mapSize={[4096, 1024]} />
    </>
  );
}

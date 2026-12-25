import { useThree } from '@react-three/fiber';
import { use, useLayoutEffect } from 'react';
import { CubeUVReflectionMapping, DataTexture, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { REFLECTIONS } from './files';

const [WIDTH, HEIGHT] = [336, 256];
const ONE = 0x3c00; // the number 1 in the short form that the graphics chip reads

/**
 * What paint, glass and rails reflect: the RoomEnvironment of three, blurred for every kind of
 * surface. three can do that itself (`PMREMGenerator`), but it froze the page for a second at the
 * first visit. So it was done once, with tools/reflections.html.
 */
const room = load();

async function load(): Promise<Uint16Array | null> {
  try {
    const { body } = await fetch(REFLECTIONS);
    const unpacked = new Response(body!.pipeThrough(new DecompressionStream('gzip')));
    const greys = new Uint16Array(await unpacked.arrayBuffer());
    const pixels = new Uint16Array(greys.length * 4).fill(ONE);
    greys.forEach((grey, i) => pixels.fill(grey, i * 4, i * 4 + 3));
    return pixels;
  } catch {
    return null; // then everything looks duller, but it is all there
  }
}

export function useReflections(): void {
  const scene = useThree((state) => state.scene);
  const pixels = use(room);
  useLayoutEffect(() => {
    if (!pixels) return;
    const texture = new DataTexture(pixels, WIDTH, HEIGHT, RGBAFormat, HalfFloatType);
    texture.mapping = CubeUVReflectionMapping;
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    scene.environment = texture;
    scene.environmentIntensity = 0.45;
    return () => {
      scene.environment = null;
      texture.dispose();
    };
  }, [scene, pixels]);
}

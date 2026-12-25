import { useLoader } from '@react-three/fiber';
import { Mesh, Texture } from 'three';
import type { Group, Material, Object3D, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { address, TRAIN } from './files';
import type { ModelName } from './files';
import { joinParts } from './join';

const loaded = new Set<Group>();
const failed = new Set<string>();

class ModelLoader extends GLTFLoader {
  override load(...[url, onLoad, onProgress, onError]: Parameters<GLTFLoader['load']>) {
    const done: typeof onLoad = (file) => {
      joinParts(file.scene);
      loaded.add(file.scene);
      onLoad(file);
    };
    super.load(url, done, onProgress, (error) => {
      failed.add(url);
      onError?.(error);
    });
  }
}

/** The loaded file. Everybody gets the same objects, so use them through `<Clone>`. */
export const useModel = (name: ModelName): Group => useLoader(ModelLoader, address(name)).scene;

/** Starts all downloads at once, instead of one after the other as they are needed. */
export function loadModels(names: readonly ModelName[] = TRAIN): void {
  for (const name of names) useLoader.preload(ModelLoader, address(name));
}

/**
 * Tells three that these parts stand still, so it does not work out their places again for every
 * picture. A part that is moved after all needs `updateMatrix()`.
 */
export function standStill(object: Object3D): void {
  object.traverse((part) => {
    part.updateMatrix();
    part.matrixAutoUpdate = false;
  });
}

/**
 * All pictures share the models, and three notes on every part which renderer has drawn it. When a
 * picture goes away that has to be undone, or its whole page would stay in memory.
 */
export function releaseModels({ properties }: WebGLRenderer): void {
  for (const model of loaded) {
    model.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.dispose();
      const paint = part.material as Material;
      // three has a table for reflections, which all renderers share as well.
      const { uniforms } = properties.get(paint) as { uniforms?: { dfgLUT?: { value: Texture | null } } };
      uniforms?.dfgLUT?.value?.dispose();
      for (const value of Object.values(paint)) if (value instanceof Texture) value.dispose();
      paint.dispose();
    });
  }
}

/** A failed download is remembered as failed. This makes the next try a real one. */
export function forgetFailedModels(): void {
  for (const url of failed) useLoader.clear(ModelLoader, url);
  failed.clear();
}

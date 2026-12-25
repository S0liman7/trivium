import { readFileSync } from 'node:fs';
import { DataUtils, Mesh, Vector3 } from 'three';
import type { BufferAttribute, DataTexture, Group, MeshStandardMaterial, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { joinParts } from '../src/train3d/join';

async function load(name: string): Promise<Group> {
  const file = readFileSync(new URL(`../public/models/${name}.glb`, import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
  return scene;
}
const meshes = (model: Object3D) => {
  const all: Mesh<Mesh['geometry'], MeshStandardMaterial>[] = [];
  model.traverse((part) => part instanceof Mesh && all.push(part));
  return all;
};

/** For every paint: how many triangles have it, how large they are together, where their middle is and where they face. */
function painted(model: Object3D) {
  model.updateMatrixWorld(true);
  const all = new Map<string, { triangles: number; area: number; middle: Vector3; facing: Vector3 }>();
  for (const { geometry, material, matrixWorld } of meshes(model)) {
    const { position, normal, uv } = geometry.attributes as Record<string, BufferAttribute>;
    const corners = Array.from(geometry.index!.array);
    for (let i = 0; i < corners.length; i += 3) {
      const triangle = corners.slice(i, i + 3);
      const [p, q, r] = triangle.map((corner) => new Vector3().fromBufferAttribute(position!, corner).applyMatrix4(matrixWorld)) as [Vector3, Vector3, Vector3];
      const area = q.clone().sub(p).cross(r.clone().sub(p)).length() / 2;
      const paints = triangle.map((corner) => paintAt(material, uv?.getX(corner) ?? 0).join(' '));
      expect(new Set(paints).size).toBe(1);
      const sum = all.get(paints[0]!) ?? { triangles: 0, area: 0, middle: new Vector3(), facing: new Vector3() };
      all.set(paints[0]!, sum);
      sum.triangles += 1;
      sum.area += area;
      sum.middle.addScaledVector(p.add(q).add(r), area / 3);
      for (const corner of triangle) sum.facing.addScaledVector(new Vector3().fromBufferAttribute(normal!, corner).transformDirection(matrixWorld), area / 3);
    }
  }
  return Object.fromEntries([...all].map(([paint, { triangles, area, middle, facing }]) => [paint, [triangles, area, ...middle.toArray(), ...facing.toArray()]]));
}

const half = (value: number) => DataUtils.fromHalfFloat(DataUtils.toHalfFloat(value));
/** Colour, roughness, metalness and glow: from the paint itself, or from its place in the tables. */
function paintAt({ map, roughnessMap, emissiveMap, ...paint }: MeshStandardMaterial, u: number): number[] {
  const { color, opacity, roughness, metalness, emissive, emissiveIntensity, transparent } = paint;
  if (!map) return [...color.toArray(), opacity, roughness, metalness, ...emissive.toArray().map((light) => light * emissiveIntensity)].map(half).concat(Number(transparent));
  const [colour, surface, glow] = [map, roughnessMap, emissiveMap].map((texture) => {
    const { data, width } = (texture as DataTexture).image;
    return Array.from((data as Uint16Array).slice(4 * Math.floor(u * width), 4 * Math.floor(u * width) + 4), DataUtils.fromHalfFloat);
  }) as [number[], number[], number[]];
  return [...colour, ...surface.slice(1, 3), ...glow.slice(0, 3), Number(transparent)];
}

describe('joining the parts of the models', () => {
  it.each([
    ['train-engine', 17, 7],
    ['carriage-first', 48, 15],
    ['carriage-standard', 48, 15],
    ['station-platform', 28, 9],
    ['track', 4, 1],
  ])('makes fewer parts of %s, and it still looks the same', async (name, before, after) => {
    const [original, joined] = [await load(name), await load(name)];
    joinParts(joined);
    expect([meshes(original).length, meshes(joined).length]).toEqual([before, after]);
    const goal = Object.entries(painted(original)).map(([paint, numbers]) => [paint, numbers.map((value) => expect.closeTo(value, 3))]);
    expect(painted(joined)).toEqual(Object.fromEntries(goal));
  });

  it('keeps everything that moves, fades or gets another paint', async () => {
    const names = {
      'train-engine': ['Headlights', 'Taillights', 'Wheels_1', 'Wheels_2', 'Wheels_3', 'Wheels_4'],
      'carriage-standard': ['Roof', 'Side_L', 'Side_R', 'Door_L1', 'Door_L2', 'Wheels_1', 'Wheels_4', 'Seats', 'Seat_1A', 'Seat_12D'],
      'station-platform': ['BoardScreen_A', 'BoardScreen_B', 'SignFace_A', 'SignFace_B', 'HourHand_A', 'MinuteHand_A', 'HourHand_B', 'MinuteHand_B'],
    };
    for (const [file, parts] of Object.entries(names)) {
      const [original, joined] = [await load(file), await load(file)];
      joinParts(joined);
      for (const part of parts) {
        const [before, now] = [original, joined].map((model) => model.getObjectByName(part)) as [Object3D, Object3D | undefined];
        expect(now?.position, part).toEqual(before.position);
      }
    }
  });

  it.each(['seat-first', 'seat-standard', 'ticket'])('leaves %s as it is', async (name) => {
    const [original, joined] = [await load(name), await load(name)];
    joinParts(joined);
    expect(meshes(joined).map((mesh) => [mesh.name, mesh.material.name])).toEqual(meshes(original).map((mesh) => [mesh.name, mesh.material.name]));
  });
});

import { BufferAttribute, DataTexture, DataUtils, DoubleSide, HalfFloatType, Mesh, MeshStandardMaterial } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** These move, fade or go away, so they stay parts of their own. Everything else joins the part it is in. */
const OWN_PART = /^(Roof|Side_[LR]|Door_L\d|Wheels_\d|Headlights|Taillights|(Hour|Minute)Hand_[AB])$/;
/** These get another paint later: the seats, the ticket and everything with live text. */
const LEFT_ALONE = /^(Seat|Ticket|BoardScreen|SignFace)/;

/** Room for this many paints. All models together have 27 different ones. */
const ROOM = 64;
const table = () => new DataTexture(new Uint16Array(4 * ROOM), ROOM, 1, undefined, HalfFloatType);
const [colours, surfaces, glows] = [table(), table(), table()];
const places = new Map<string, number>();

/**
 * One paint for all: every point of a joined part knows its place in these tables, which say what
 * colour it has there, how rough and how metallic it is, and how much it glows.
 */
const SOLID = new MeshStandardMaterial({ map: colours, roughnessMap: surfaces, metalnessMap: surfaces, emissiveMap: glows, roughness: 1, metalness: 1, emissive: '#ffffff' });
const GLASS = Object.assign(SOLID.clone(), {
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
  // Else three draws the back first and then the front, and gets the paint ready again for each of them.
  forceSinglePass: true,
});

/** Where a paint is in the tables, from 0 to 1. */
function placeOf({ color, opacity, roughness, metalness, emissive, emissiveIntensity }: MeshStandardMaterial): number {
  // Which of the four numbers in a dot is the roughness and which the metalness is up to three.
  const dots = [[...color.toArray(), opacity], [0, roughness, metalness, 0], [...emissive.toArray().map((light) => light * emissiveIntensity), 0]];
  const key = dots.join();
  const place = places.get(key) ?? places.size;
  if (!places.has(key)) {
    if (place === ROOM) throw new Error('The models have more paints than there is room for.');
    places.set(key, place);
    [colours, surfaces, glows].forEach((texture, i) => {
      (texture.image.data as Uint16Array).set(dots[i]!.map(DataUtils.toHalfFloat), 4 * place);
      texture.needsUpdate = true;
    });
  }
  return (place + 0.5) / ROOM;
}

/** Gives a shape the place of its paint, and says which paint to use from now on. */
function repaint(geometry: BufferGeometry, paint: MeshStandardMaterial): MeshStandardMaterial {
  const place = placeOf(paint);
  const { count } = geometry.getAttribute('position');
  geometry.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: 2 * count }, (_, i) => (i % 2 ? 0.5 : place)), 2));
  return paint.transparent ? GLASS : SOLID;
}

/**
 * Joins everything in a model that always stays together. The files have a part for every paint, and
 * each part costs the processor time in every single picture. That is what slows down a phone.
 */
export function joinParts(model: Object3D): void {
  model.updateMatrixWorld(true);
  const parts: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  model.traverse((part) => {
    if (part instanceof Mesh && !LEFT_ALONE.test(part.name)) parts.push(part);
  });

  const heaps = new Map<Object3D, Map<MeshStandardMaterial, BufferGeometry[]>>();
  for (const part of parts) {
    let owner: Object3D = part;
    while (owner !== model && !OWN_PART.test(owner.name)) owner = owner.parent!;
    if (owner === part) {
      part.material = repaint(part.geometry, part.material);
      continue;
    }
    const shape = part.geometry.clone().applyMatrix4(owner.matrixWorld.clone().invert().multiply(part.matrixWorld));
    const paint = repaint(shape, part.material);
    if (!heaps.has(owner)) heaps.set(owner, new Map([[SOLID, []], [GLASS, []]]));
    heaps.get(owner)!.get(paint)!.push(shape);
    // The part goes, and with it every group that is empty now.
    for (let empty: Object3D = part; empty !== owner && empty.children.length === 0; ) {
      const above = empty.parent!;
      empty.removeFromParent();
      empty = above;
    }
  }
  for (const [owner, heap] of heaps) {
    for (const [paint, shapes] of heap) if (shapes.length > 0) owner.add(new Mesh(mergeGeometries(shapes), paint));
  }
}

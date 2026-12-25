import { CanvasTexture, SRGBColorSpace } from 'three';

/** Something in a scene that shows text. The text is drawn on a canvas. */
export function drawable(width: number, height: number) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { context: canvas.getContext('2d')!, texture, width, height };
}
export type Drawable = ReturnType<typeof drawable>;

export const FONT = '"Barlow Condensed", system-ui, sans-serif';
export const capitals = (city: string) => city.toLocaleUpperCase('tr');

const USED = [500, 600].map((weight) => `${weight} 90px ${FONT}`);
/** A canvas does not wait for a web font by itself, and Turkish letters are in a second font file. */
export const loadFonts = (text: string) => Promise.all(USED.map((font) => document.fonts.load(font, text)));
export const hasFonts = (text: string) => USED.every((font) => document.fonts.check(font, text));

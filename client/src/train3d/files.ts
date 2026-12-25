import { preload } from 'react-dom';
import REFLECTIONS from './reflections.bin?url';

export { REFLECTIONS };

/** The files in public/models that the train and its station need. */
export const TRAIN = ['train-engine', 'carriage-first', 'carriage-standard', 'seat-first', 'seat-standard', 'station-platform', 'track'] as const;
/** The trip page shows them from far away, where no seats can be seen. */
export const LANDSCAPE = ['train-engine', 'carriage-first', 'carriage-standard', 'station-platform', 'track'] as const;
export type ModelName = (typeof TRAIN)[number] | 'ticket';
export const address = (name: ModelName) => `/models/${name}.glb`;

/** Starts the downloads while the 3D program itself is still on its way, instead of after it. */
export function fetchEarly(models: readonly ModelName[] = TRAIN): void {
  const files = models.map(address);
  if (models.includes('train-engine')) files.push(REFLECTIONS); // the paper ticket reflects nothing
  for (const file of files) preload(file, { as: 'fetch', crossOrigin: 'anonymous' });
}

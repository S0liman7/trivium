import type { Journey } from './flow';

export type StepName = 'seats' | 'passengers' | 'payment';

/** The address of a step. `leg` 1 is the way back. */
export function stepAddress({ tripIds, passengers }: Journey, step: StepName, leg = 0): string {
  const params = new URLSearchParams({ out: String(tripIds[0]) });
  if (tripIds[1]) params.set('back', String(tripIds[1]));
  params.set('passengers', String(passengers));
  if (step === 'seats' && leg === 1) params.set('leg', 'back');
  return `/book/${step}?${params}`;
}

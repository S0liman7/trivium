import { useId } from 'react';
import type { View3D } from '../lib/view3d';

type Props = { legend: string; names: Record<View3D, string>; view: View3D; onChoose: (view: View3D) => void; className?: string };

/** Switches between a 3D view and its flat version. */
export function ViewSwitch({ legend, names, view, onChoose, className = '' }: Props) {
  const group = useId();
  return (
    <fieldset className={`flex w-fit ${className}`}>
      <legend className="sr-only">{legend}</legend>
      {(['3d', 'flat'] as const).map((value) => (
        <label
          key={value}
          className="flex min-h-12 cursor-pointer items-center border-2 border-ink px-5 text-lg font-medium first-of-type:rounded-l-sm last-of-type:-ml-0.5 last-of-type:rounded-r-sm has-checked:bg-ink has-checked:text-enamel has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
        >
          <input type="radio" name={group} checked={view === value} onChange={() => onChoose(value)} className="sr-only" />
          {names[value]}
        </label>
      ))}
    </fieldset>
  );
}

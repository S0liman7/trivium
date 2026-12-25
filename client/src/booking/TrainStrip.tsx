import type { KeyboardEvent, ReactNode } from 'react';
import type { CarriageOnMap } from '../lib/api';
import { CLASS_NAME, CLASS_SHORT, count } from '../lib/format';

type Props = {
  carriages: CarriageOnMap[];
  free: (carriage: CarriageOnMap) => number;
  /** Shows a mark on carriages where the passenger has a seat. */
  hasMine: (carriage: CarriageOnMap) => boolean;
  /** Null while the whole train is in view. */
  chosen: number | null;
  onChoose: (number: number) => void;
  /** The carriage under the mouse, here or in the 3D view. */
  pointed: number | null;
  onPoint: (number: number | null) => void;
};

type SideProps = { label: string; role?: string; onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void; children: ReactNode };

/** A train from the side, the nose on the right as in the 3D view. A long one can be scrolled. */
export const TrainSide = ({ label, role = 'group', children, onKeyDown }: SideProps) => (
  <div className="train">
    <div role={role} aria-label={label} onKeyDown={onKeyDown} className="train-carriages">
      {children}
    </div>
    <div aria-hidden="true" className="train-nose">
      <svg viewBox="0 0 48 96" preserveAspectRatio="none">
        <path d="M1.5 1.5H14C30 1.5 46.5 52 46.5 80V94.5H1.5Z" fill="var(--color-steel)" stroke="var(--color-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d="M17 13C27 20 35 38 38 50L17 50Z" fill="var(--color-ink)" />
      </svg>
    </div>
  </div>
);

/** The whole train to choose from. Each carriage is a tab. */
export function TrainStrip({ carriages, free, hasMine, chosen, onChoose, pointed, onPoint }: Props) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Carriage 1 is right behind the engine, so to the right means a lower number.
    const step = { ArrowRight: -1, ArrowLeft: 1 }[event.key];
    const numbers = carriages.map((carriage) => carriage.number);
    const here = numbers.indexOf(Number((event.target as HTMLElement).dataset.carriage));
    const next = event.key === 'Home' ? numbers.at(-1) : event.key === 'End' ? numbers[0] : step && numbers[here + step];
    if (!next) return;
    event.preventDefault();
    onChoose(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-carriage="${next}"]`)?.focus();
  }

  return (
    <TrainSide role="tablist" label="Carriages, from the front of the train" onKeyDown={onKeyDown}>
      {carriages.map((carriage, i) => {
        const { number, seatClass } = carriage;
        const isChosen = number === chosen;
        return (
          <button
            key={number}
            type="button"
            role="tab"
            id={`carriage-tab-${number}`}
            aria-controls="carriage-panel"
            aria-selected={isChosen}
            tabIndex={isChosen || (chosen === null && i === 0) ? 0 : -1}
            data-carriage={number}
            data-class={seatClass}
            data-pointed={number === pointed}
            onClick={() => onChoose(number)}
            onPointerEnter={(event) => event.pointerType === 'mouse' && onPoint(number)}
            onPointerLeave={() => onPoint(null)}
            className="train-carriage"
          >
            <span aria-hidden="true" className="train-windows" />
            <span aria-hidden="true" className="font-sign text-2xl leading-none font-semibold">
              {number}
              {hasMine(carriage) && <span className="ml-1.5 inline-block size-3 rounded-full border-2 border-ink bg-safety align-middle" />}
            </span>
            <span aria-hidden="true" className="text-[clamp(0.7rem,3.6vw,0.8125rem)] leading-tight whitespace-nowrap sm:text-base">
              {CLASS_SHORT[seatClass]}
              <br />
              {free(carriage)} free
            </span>
            <span className="sr-only">
              Carriage {number}, {CLASS_NAME[seatClass]}, {count(free(carriage), 'free seat')}
              {hasMine(carriage) && ', your seat is here'}
            </span>
          </button>
        );
      })}
    </TrainSide>
  );
}

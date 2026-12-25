import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { CarriageOnMap, SeatOnMap, SeatState } from '../lib/api';
import { CLASS_NAME, money, POSITION_NAME } from '../lib/format';
import { ArrowIcon, CheckIcon, ClockIcon, CrossIcon } from '../ui/icons';
import { carriageRows, seatInDirection } from './seat-order';

export const STATE_NAME: Record<SeatState, string> = {
  available: 'available',
  selected: 'your seat',
  held: 'on hold for someone else',
  booked: 'booked',
};

type Props = {
  carriage: CarriageOnMap;
  stateOf: (seat: SeatOnMap) => SeatState;
  /** Whose seat it is: "Passenger 2". Only with more than one passenger. */
  ownerOf: (seat: SeatOnMap) => number | null;
  onChoose: (seat: SeatOnMap) => void;
  /** The mouse or the keyboard is on this seat. Null when it has left. */
  onPoint: (seat: SeatOnMap | null) => void;
  /** Page Up and Page Down: one carriage forward or back. */
  onWalk: (step: -1 | 1) => void;
  /** Take the keyboard focus when the carriage appears, after walking into it. */
  takeFocus: boolean;
  /** The front is on the right, whatever the width of the screen: the keyboard side of the 3D view. Without it the screen decides. */
  lying?: boolean;
};

/**
 * One carriage from above. On a phone it stands upright with the front at the top; on a wide screen
 * it lies down with the front on the right, like the train above it.
 *
 * One Tab stop: the arrow keys move between seats, Enter or Space chooses.
 */
export function SeatPlan({ carriage, stateOf, ownerOf, onChoose, onPoint, onWalk, takeFocus, lying }: Props) {
  const plan = useRef<HTMLDivElement>(null);
  const { rows, aisleBefore } = useMemo(() => carriageRows(carriage.seats), [carriage.seats]);
  const [lastFocused, setLastFocused] = useState<string | null>(null);
  const isHere = carriage.seats.some((seat) => seat.id === lastFocused);
  const start = carriage.seats.find((seat) => stateOf(seat) === 'selected') ?? carriage.seats.find((seat) => stateOf(seat) === 'available') ?? carriage.seats[0];
  const tabStop = isHere ? lastFocused : start?.id;

  const focusSeat = (id: string | undefined) => plan.current?.querySelector<HTMLElement>(`[data-seat="${id}"]`)?.focus();
  const { number } = carriage;
  useEffect(() => {
    if (takeFocus) focusSeat(start?.id);
    // Only when another carriage appears, not when a seat in it changes.
  }, [number, takeFocus]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      onWalk(event.key === 'PageUp' ? -1 : 1);
      return;
    }
    const from = (event.target as HTMLElement).dataset.seat;
    if (!from || event.altKey || event.metaKey) return;
    const isLying = lying ?? getComputedStyle(event.currentTarget).flexDirection.startsWith('row');
    const next = seatInDirection(rows, from, event.key, event.ctrlKey, isLying);
    if (!next) return;
    event.preventDefault();
    focusSeat(next.id);
  }

  return (
    <div
      ref={plan}
      role="grid"
      aria-label={`Seats in carriage ${number}, ${CLASS_NAME[carriage.seatClass]}, row 1 at the front`}
      onKeyDown={onKeyDown}
      data-class={carriage.seatClass}
      className="plan"
    >
      <div aria-hidden="true" className="plan-end">
        <span className="plan-front">
          <ArrowIcon className="size-5" />
          <span>Front</span>
        </span>
      </div>
      {rows.map((row) => (
        <div role="row" key={row[0]!.row} className="plan-row">
          {row.map((seat, i) => (
            <div role="gridcell" key={seat.id} className={i === aisleBefore ? 'plan-after-aisle' : undefined}>
              <SeatButton
                seat={seat}
                state={stateOf(seat)}
                owner={ownerOf(seat)}
                priceKurus={carriage.priceKurus}
                isTabStop={seat.id === tabStop}
                onChoose={onChoose}
                onPoint={onPoint}
                onFocus={() => setLastFocused(seat.id)}
              />
            </div>
          ))}
        </div>
      ))}
      <div aria-hidden="true" className="plan-end" />
    </div>
  );
}

type SeatProps = {
  seat: SeatOnMap;
  state: SeatState;
  owner: number | null;
  priceKurus: number;
  isTabStop: boolean;
  onChoose: (seat: SeatOnMap) => void;
  onPoint: (seat: SeatOnMap | null) => void;
  onFocus: () => void;
};

function SeatButton({ seat, state, owner, priceKurus, isTabStop, onChoose, onPoint, onFocus }: SeatProps) {
  const free = state === 'available' || state === 'selected';
  const name = `Seat ${seat.row}${seat.letter}, ${POSITION_NAME[seat.position].toLowerCase()}, ${money(priceKurus)}, ${STATE_NAME[state]}${owner ? `, passenger ${owner}` : ''}`;
  return (
    <button
      type="button"
      data-seat={seat.id}
      data-state={state}
      aria-label={name}
      aria-pressed={state === 'selected'}
      // Taken seats can still be reached, to find out that they are taken.
      aria-disabled={!free}
      tabIndex={isTabStop ? 0 : -1}
      onClick={() => onChoose(seat)}
      onFocus={() => {
        onFocus();
        onPoint(seat);
      }}
      onBlur={() => onPoint(null)}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPoint(seat)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onPoint(null)}
      className="seat"
    >
      <SeatFace label={`${seat.row}${seat.letter}`} state={state} owner={owner} />
    </button>
  );
}

/** What is drawn on a seat. Every state has its own sign as well as its own colour. */
export function SeatFace({ label, state, owner = null }: { label: string; state: SeatState; owner?: number | null }) {
  if (state === 'booked') return <CrossIcon className="size-5" />;
  if (state === 'held') return <ClockIcon className="size-5" />;
  return (
    <>
      {label}
      {state === 'selected' && (
        // The number is drawn by the styles. As text, voice control would read "9C" and passenger 6 as "9C6".
        <span data-passenger={owner ?? undefined} className="seat-badge">
          {owner === null && <CheckIcon className="size-3.5" />}
        </span>
      )}
    </>
  );
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAccount } from '../account/account';
import type { ApiError, Holds, Offer } from '../lib/api';
import { seatList } from '../lib/format';
import { useLive } from '../lib/useLive';
import type { Live } from '../lib/useLive';
import { secondsUntil } from '../lib/useSecondsLeft';
import { arrangeSeats, seatsAfter } from './seat-order';
import type { Change, SeatOrder } from './seat-order';
import { useStored } from './stored';

/** One trip, or two for a return journey, for a number of passengers. */
export type Journey = { tripIds: number[]; passengers: number };
type ChangeOnLeg = Change & { leg: number };

export type Leg = {
  tripId: number;
  trip: Offer | null;
  /** The seats in passenger order. */
  seats: SeatOrder;
  /** Seats on hold for which there is no passenger. */
  extra: string[];
  complete: boolean;
};

export type Flow = {
  journey: Journey;
  legs: Leg[];
  holds: Live<Holds>;
  /** When the first of the chosen seats is released. */
  expiresAt: string | null;
  complete: boolean;
  /** Says what happened to the seats. It stays while moving between the steps. */
  notice: string | null;
  setNotice: (message: string | null) => void;
  tripError: ApiError | null;
  /** Puts a passenger on a seat. Null is no seat. */
  setSeat: (leg: number, passenger: number, seat: string | null) => void;
  /** Gives whoever has `seat` another one instead, or none. Does nothing when nobody has it. */
  replaceSeat: (leg: number, seat: string, by: string | null) => void;
  /**
   * Shows a change at once, and sends it. `request` handles its own errors and tells whether it
   * worked: if so, the change stays on screen until the real holds are in.
   */
  whileChanging: (change: ChangeOnLeg, request: () => Promise<boolean>) => void;
  /** True until the server has confirmed the seats on screen. */
  changing: boolean;
};

const seatsOnHold = (holds: Holds | null, tripId: number): string[] =>
  holds?.legs.find((leg) => leg.trip.id === tripId)?.seats.map((seat) => seat.seatId) ?? [];

const FlowContext = createContext<Flow | null>(null);
export const FlowProvider = FlowContext.Provider;

export function useFlow(): Flow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error('useFlow needs a FlowProvider around it.');
  return flow;
}

export function useNewFlow(journey: Journey): Flow {
  const { user } = useAccount();
  const { tripIds, passengers } = journey;
  const [out, back] = tripIds;
  const outTrip = useLive<{ trip: Offer }>(`/trips/${out}`, 60);
  const backTrip = useLive<{ trip: Offer }>(back ? `/trips/${back}` : null, 60);
  const holds = useLive<Holds>(user ? `/holds?trips=${tripIds.join(',')}` : null, 15);

  const [order, setOrder] = useStored<SeatOrder[]>(`seats.${tripIds.join('.')}`, []);
  const [changes, setChanges] = useState<ChangeOnLeg[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const { setSeat, replaceSeat } = useMemo(() => {
    const change = (leg: number, update: (seats: SeatOrder) => SeatOrder) =>
      setOrder((orders) => tripIds.map((_, i) => (i === leg ? update(orders[i] ?? []) : (orders[i] ?? []))));
    return {
      setSeat: (leg: number, passenger: number, seat: string | null) =>
        change(leg, (seats) => Array.from({ length: Math.max(seats.length, passenger + 1) }, (_, i) => (i === passenger ? seat : (seats[i] ?? null)))),
      replaceSeat: (leg: number, seat: string, by: string | null) => change(leg, (seats) => seats.map((one) => (one === seat ? by : one))),
    };
  }, [setOrder, tripIds]);

  const legs = tripIds.map((tripId, i): Leg => {
    const mine = seatsAfter(seatsOnHold(holds.data, tripId), changes.filter((change) => change.leg === i));
    const { seats, extra } = arrangeSeats(order[i] ?? [], mine, passengers);
    return {
      tripId,
      trip: (i === 0 ? outTrip : backTrip).data?.trip ?? null,
      seats,
      extra,
      complete: extra.length === 0 && seats.every((seat) => seat !== null),
    };
  });

  // A seat that was chosen but is not on hold any more: say so, and take it off the list.
  const { data: onHoldNow, error: holdsError } = holds;
  const heldUntil = useRef(new Map<string, string>());
  useEffect(() => {
    if (!onHoldNow || holdsError || changes.length > 0) return;
    const lost = tripIds.flatMap((tripId, i) => {
      const onHold = seatsOnHold(onHoldNow, tripId);
      return (order[i] ?? []).flatMap((seat) => (seat && !onHold.includes(seat) ? [{ leg: i, seat }] : []));
    });
    for (const { trip, seats } of onHoldNow.legs) for (const { seatId, holdExpiresAt } of seats) heldUntil.current.set(`${trip.id}/${seatId}`, holdExpiresAt);
    if (lost.length === 0) return;
    for (const { leg, seat } of lost) replaceSeat(leg, seat, null);
    // It can also have been released or booked on another device, or before a refresh.
    const timeIsUp = lost.every(({ leg, seat }) => {
      const until = heldUntil.current.get(`${tripIds[leg]}/${seat}`);
      return until !== undefined && until <= onHoldNow.serverTime;
    });
    const one = lost.length === 1;
    const names = lost.map(({ seat }) => seat);
    setNotice(
      (timeIsUp
        ? `Your 10 minutes are over, so ${seatList(names)} ${one ? 'was' : 'were'} released.`
        : `${seatList(names, 'Seat')} ${one ? 'is' : 'are'} no longer on hold for you.`) + ` Choose ${one ? 'it' : 'them'} again if still free.`,
    );
  }, [onHoldNow, holdsError, changes, order, tripIds, replaceSeat]);

  // Changes go to the server one after the other, in the order they were clicked.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const { reload } = holds;
  const whileChanging = useCallback(
    (change: ChangeOnLeg, request: () => Promise<boolean>) => {
      const finish = () => setChanges((list) => list.filter((item) => item !== change));
      setChanges((list) => [...list, change]);
      const sent = queue.current.then(request);
      queue.current = sent;
      void sent.then(async (worked) => {
        if (!worked) finish();
        // The connection can be lost right after it worked. Then keep showing it, and keep asking.
        while (!(await reload()) && worked) await new Promise((resolve) => setTimeout(resolve, 3000));
        finish();
      });
    },
    [reload],
  );

  // Ask again as soon as the first hold runs out.
  const expiresAt = holds.data?.legs.flatMap((leg) => leg.seats.map((seat) => seat.holdExpiresAt)).sort()[0] ?? null;
  const serverTime = holds.data?.serverTime;
  const { receivedAt } = holds;
  useEffect(() => {
    if (!expiresAt || !serverTime) return;
    const seconds = secondsUntil(expiresAt, serverTime, receivedAt, performance.now());
    const timer = window.setTimeout(() => void reload(), seconds * 1000 + 200);
    return () => window.clearTimeout(timer);
  }, [expiresAt, serverTime, receivedAt, reload]);

  return {
    journey,
    legs,
    holds,
    expiresAt,
    complete: legs.every((leg) => leg.complete),
    notice,
    setNotice,
    tripError: outTrip.error ?? backTrip.error,
    setSeat,
    replaceSeat,
    whileChanging,
    changing: changes.length > 0,
  };
}

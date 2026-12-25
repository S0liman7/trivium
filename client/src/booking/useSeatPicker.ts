import { useState } from 'react';
import { useAccount } from '../account/account';
import { post, send, toApiError } from '../lib/api';
import type { SeatMap, SeatOnMap, SeatState } from '../lib/api';
import { useLive } from '../lib/useLive';
import { useFlow } from './flow';

/**
 * Choosing seats on one trip. The 2D seat map uses this, and so will the 3D carriage: both only
 * call `choose` with a seat and draw what `stateOf` says.
 */
export function useSeatPicker(legIndex: number) {
  const { legs, holds, setSeat, replaceSeat, whileChanging, setNotice } = useFlow();
  const { user, sessionEnded } = useAccount();
  const { tripId, seats, extra } = legs[legIndex]!;
  const map = useLive<SeatMap>(`/trips/${tripId}/seats`, 4);
  const [active, setActive] = useState<number | null>(null);
  /** The seat a guest clicked. It is chosen for them after logging in. */
  const [wantsLogin, setWantsLogin] = useState<string | null>(null);

  const firstGap = seats.indexOf(null);
  /** The passenger who gets the next seat that is chosen. */
  const passenger = active !== null && active < seats.length ? active : Math.max(0, firstGap);

  function stateOf(seat: SeatOnMap): SeatState {
    if (seats.includes(seat.id) || extra.includes(seat.id)) return 'selected';
    // Given up a moment ago, but the map does not know it yet.
    return seat.state === 'selected' && holds.data ? 'available' : seat.state;
  }

  function onProblem(problem: unknown, keeps?: string | null) {
    const error = toApiError(problem);
    for (const fresh of error.seatMaps) if (fresh.tripId === tripId) map.update(fresh);
    setNotice(keeps ? `${error.message} You still have seat ${keeps}.` : error.message);
  }

  function release(seat: string) {
    const from = seats.indexOf(seat);
    if (from >= 0) setActive(from);
    replaceSeat(legIndex, seat, null);
    whileChanging({ leg: legIndex, remove: seat }, async () => {
      try {
        map.update((await send<{ seatMap: SeatMap }>('DELETE', `/trips/${tripId}/holds/${seat}`)).seatMap);
        return true;
      } catch (problem) {
        onProblem(problem);
        return false;
      }
    });
  }

  function take(seat: string) {
    const old = seats[passenger] ?? undefined;
    setSeat(legIndex, passenger, seat);
    const nextGap = seats.findIndex((other, i) => other === null && i !== passenger);
    setActive(nextGap >= 0 ? nextGap : passenger);
    whileChanging({ leg: legIndex, add: seat, remove: old }, async () => {
      try {
        // The server swaps both seats in one step, so nobody ends up without either.
        map.update((await post<{ seatMap: SeatMap }>(`/trips/${tripId}/holds`, { seatId: seat, replaces: old })).seatMap);
        return true;
      } catch (problem) {
        replaceSeat(legIndex, seat, old ?? null);
        setActive(passenger);
        if (toApiError(problem).code === 'LOGIN_REQUIRED') {
          sessionEnded();
          setWantsLogin(seat);
        } else {
          onProblem(problem, old);
        }
        return false;
      }
    });
  }

  /** A click on a seat, wherever it is drawn. */
  function choose(seat: SeatOnMap) {
    setNotice(null);
    const state = stateOf(seat);
    if (state === 'booked') setNotice(`Seat ${seat.id} is already booked. Please choose another seat.`);
    else if (state === 'held') setNotice(`Someone else is choosing seat ${seat.id} right now. Please choose another seat.`);
    else if (user === null) setWantsLogin(seat.id); // not yet known (undefined) is for the server to decide
    else if (state === 'selected') release(seat.id);
    else take(seat.id);
  }

  return {
    map,
    passenger,
    setPassenger: setActive,
    stateOf,
    choose,
    release,
    wantsLogin,
    closeLogin: () => setWantsLogin(null),
    /** After logging in: take the seat they clicked. */
    afterLogin() {
      const seat = wantsLogin;
      setWantsLogin(null);
      if (seat) take(seat);
    },
  };
}

export type SeatPicker = ReturnType<typeof useSeatPicker>;

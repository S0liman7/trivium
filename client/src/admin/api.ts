import { useEffect, useState } from 'react';
import { useAccount } from '../account/account';
import type { Booking, Offer, Place, SeatClass } from '../lib/api';
import { useLive } from '../lib/useLive';

/** The shapes the admin part of the API answers with. */
export type AdminStation = Place & { id: number };
export type AdminRoute = { id: number; from: AdminStation; to: AdminStation; distanceKm: number; durationMinutes: number; basePriceKurus: number };
export type AdminCarriage = { id: number; number: number; seatClass: SeatClass; seats: number };
export type AdminTrain = { id: number; code: string; name: string; carriages: AdminCarriage[] };
export type AdminTrip = Offer & { routeId: number; trainId: number; basePriceKurus: number };
export type AdminBooking = Booking & { account: { name: string; email: string } };
/** `occupancy` is the share of the seats that is sold, from 0 to 1. */
export type Sales = { seats: number; booked: number; occupancy: number; revenueKurus: number };
export type Dashboard = {
  from: string;
  to: string;
  trips: number;
  bookings: { confirmed: number; cancelled: number };
  total: Sales;
  byDay: (Sales & { date: string })[];
  byRoute: (Sales & { from: string; to: string })[];
};

/**
 * Like useLive, for administrators. When the login has ended, the page asks for it again. `shown`
 * is the last answer: it stays while another day or page is on its way, so nothing jumps.
 */
export function useAdmin<T>(url: string, refreshSeconds?: number) {
  const live = useLive<T>(url, refreshSeconds);
  const [shown, setShown] = useState(live.data);
  if (live.data && live.data !== shown) setShown(live.data);

  const { sessionEnded } = useAccount();
  const isOver = live.error?.status === 401;
  useEffect(() => {
    if (isOver) sessionEnded();
  }, [isOver, sessionEnded]);
  return { ...live, shown };
}

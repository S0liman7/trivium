import type { ClassOffer, Offer } from '../lib/api';
import type { Filters } from './search-url';

export const TIMES_OF_DAY = {
  any: { label: 'Any time', matches: () => true },
  morning: { label: 'Before 12:00', matches: (time: string) => time < '12:00' },
  afternoon: { label: '12:00 to 18:00', matches: (time: string) => time >= '12:00' && time < '18:00' },
  evening: { label: 'After 18:00', matches: (time: string) => time >= '18:00' },
};

/** The classes that count for this search: the chosen one, or both. */
const classesFor = (trip: Offer, seatClass: Filters['seatClass']): ClassOffer[] =>
  trip.classes.filter((offer) => seatClass === 'any' || offer.seatClass === seatClass);

export const freeSeats = (trip: Offer, seatClass: Filters['seatClass']): number =>
  classesFor(trip, seatClass).reduce((sum, offer) => sum + offer.available, 0);

export const lowestPrice = (trip: Offer, seatClass: Filters['seatClass']): number =>
  Math.min(...classesFor(trip, seatClass).map((offer) => offer.priceKurus));

/** The trips to show, in the chosen order. Equal ones stay in order of departure. */
export function arrangeTrips(trips: readonly Offer[], { seatClass, time, sort }: Filters): Offer[] {
  const value = (trip: Offer) => {
    if (sort === 'price') return lowestPrice(trip, seatClass);
    return sort === 'duration' ? trip.durationMinutes : 0;
  };
  return trips
    .filter((trip) => classesFor(trip, seatClass).length > 0 && TIMES_OF_DAY[time].matches(trip.departure.time))
    .sort((a, b) => value(a) - value(b) || a.departureAt.localeCompare(b.departureAt));
}

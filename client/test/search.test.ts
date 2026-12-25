import { describe, expect, it } from 'vitest';
import type { Offer } from '../src/lib/api';
import { arrangeTrips, freeSeats, lowestPrice } from '../src/search/arrange-trips';
import { NO_FILTERS, readFilters, readId, readPassengers, readSearch, resultsAddress, seatsAddress } from '../src/search/search-url';
import type { Filters, Search } from '../src/search/search-url';

const queryOf = (address: string) => new URLSearchParams(address.split('?')[1]);

describe('the search in the address bar', () => {
  const search: Search = { from: 'IST', to: 'ANK', date: '2026-12-27', returnDate: '2026-12-29', passengers: 3 };
  const filters: Filters = { seatClass: 'FIRST', time: 'evening', sort: 'price' };

  it('reads back exactly what it wrote', () => {
    const query = queryOf(resultsAddress(search, filters, 41));
    expect(readSearch(query)).toEqual(search);
    expect(readFilters(query)).toEqual(filters);
    expect(readId(query, 'out')).toBe(41);
  });

  it('leaves out what was not chosen', () => {
    expect(resultsAddress({ ...search, returnDate: null, passengers: 1 })).toBe('/search?from=IST&to=ANK&date=2026-12-27&passengers=1');
    expect(seatsAddress([7], 2)).toBe('/book/seats?out=7&passengers=2');
    expect(seatsAddress([7, 9], 2, 'FIRST')).toBe('/book/seats?out=7&back=9&passengers=2&class=FIRST');
  });

  it('is not a search when a part is missing or unreadable', () => {
    for (const query of ['', 'from=IST&to=ANK', 'from=IST&to=ANK&date=tomorrow', 'from=IST&to=ANK&date=2026-12-27&return=later', 'from=IST&to=ANK&date=2026-13-45', 'from=IST&to=ANK&date=2027-02-29']) {
      expect(readSearch(new URLSearchParams(query)), query).toBeNull();
    }
  });

  it('turns nonsense into something usable', () => {
    const passengers = ['0', '-2', '99', '2.5', 'many', ''].map((value) => readPassengers(new URLSearchParams({ passengers: value })));
    expect(passengers).toEqual([1, 1, 6, 1, 1, 1]);
    expect(readFilters(new URLSearchParams('class=GOLD&time=noon&sort=luck'))).toEqual(NO_FILTERS);
    expect(['0', '-1', 'x', '1.5'].map((id) => readId(new URLSearchParams({ id }), 'id'))).toEqual([null, null, null, null]);
  });
});

describe('filtering and sorting trips', () => {
  const trip = (time: string, durationMinutes: number, standard: [price: number, free: number], first: [price: number, free: number] | null) =>
    ({
      departureAt: `2026-12-27T${time}:00.000Z`,
      departure: { date: '2026-12-27', time },
      durationMinutes,
      classes: [
        { seatClass: 'STANDARD', priceKurus: standard[0], available: standard[1], seats: 144 },
        ...(first ? [{ seatClass: 'FIRST', priceKurus: first[0], available: first[1], seats: 27 }] : []),
      ],
    }) as Offer;
  const early = trip('06:00', 240, [900, 10], [2000, 1]);
  const noon = trip('12:00', 200, [1100, 0], [1500, 5]);
  const six = trip('18:00', 240, [900, 144], null);
  const trips = [six, early, noon];
  const times = (filters: Partial<Filters>) => arrangeTrips(trips, { ...NO_FILTERS, ...filters }).map((one) => one.departure.time);

  it('sorts by departure, price and travel time, and equal trips by departure', () => {
    expect(times({})).toEqual(['06:00', '12:00', '18:00']);
    expect(times({ sort: 'price' })).toEqual(['06:00', '18:00', '12:00']);
    expect(times({ sort: 'duration' })).toEqual(['12:00', '06:00', '18:00']);
  });

  it('compares the prices of the chosen class only, and leaves out trains without it', () => {
    expect(times({ sort: 'price', seatClass: 'FIRST' })).toEqual(['12:00', '06:00']);
    expect([lowestPrice(noon, 'any'), lowestPrice(noon, 'FIRST'), freeSeats(noon, 'any'), freeSeats(noon, 'STANDARD')]).toEqual([1100, 1500, 5, 0]);
  });

  it('puts 12:00 in the afternoon and 18:00 in the evening', () => {
    expect([times({ time: 'morning' }), times({ time: 'afternoon' }), times({ time: 'evening' })]).toEqual([['06:00'], ['12:00'], ['18:00']]);
  });

  it('does not change the list it was given', () => {
    arrangeTrips(trips, { ...NO_FILTERS, sort: 'price' });
    expect(trips).toEqual([six, early, noon]);
  });
});

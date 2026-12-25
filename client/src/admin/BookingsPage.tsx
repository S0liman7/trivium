import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Trip } from '../lib/api';
import { CLASS_NAME, count, money, showDate, showMoment } from '../lib/format';
import { useLive } from '../lib/useLive';
import { readId } from '../search/search-url';
import { ButtonLink, Field, Notice, SelectField, TEXT_BUTTON } from '../ui/controls';
import { DownIcon } from '../ui/icons';
import { City, TrainName } from '../ui/page';
import { useAdmin } from './api';
import type { AdminBooking } from './api';
import { AdminPage, Waiting } from './parts';

type Answer = { total: number; page: number; pageSize: number; bookings: AdminBooking[] };

const STATUSES = { CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled' };
const number = new Intl.NumberFormat('en-GB');

export function Component() {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const status = Object.keys(STATUSES).find((name) => name === params.get('status')) ?? '';
  const tripId = readId(params, 'trip');
  const page = readId(params, 'page') ?? 1;

  /** The address with something else chosen. Another search starts at the first page again. */
  const withChange = (change: Record<string, string | number | null>) => {
    const next = { search, status, trip: tripId, page: null, ...change };
    return new URLSearchParams(Object.entries(next).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])));
  };
  const { data, shown, error } = useAdmin<Answer>(`/admin/bookings?${withChange({ page })}`, 30);
  const trip = useLive<{ trip: Trip }>(tripId === null ? null : `/trips/${tripId}`).data?.trip;

  const [typed, setTyped] = useState(search);
  useEffect(() => {
    if (typed.trim() === search) return;
    const timer = window.setTimeout(() => setParams(withChange({ search: typed.trim() }), { replace: true, preventScrollReset: true }), 300);
    return () => window.clearTimeout(timer);
  });

  return (
    <AdminPage title="Bookings" note={<span role="status">{shown ? `${number.format(shown.total)} found, the newest first` : 'Everybody’s bookings'}</span>}>
      <form role="search" onSubmit={(event) => event.preventDefault()} className="grid items-end gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Field label="Reference, name or email address" type="search" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
        <SelectField label="Status" value={status} onChange={(event) => setParams(withChange({ status: event.target.value }), { replace: true, preventScrollReset: true })}>
          <option value="">All</option>
          {Object.entries(STATUSES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </SelectField>
      </form>
      {tripId && (
        <p className="mt-4 flex flex-wrap items-center gap-x-4 border-l-[6px] border-safety pl-3 text-lg">
          {trip ? `Only ${trip.from.city} to ${trip.to.city}, ${showDate(trip.departure.date)} at ${trip.departure.time}` : 'Only one trip'}
          <Link to={`?${withChange({ trip: null })}`} replace preventScrollReset className={TEXT_BUTTON}>
            Show all trips
          </Link>
        </p>
      )}
      <div className="mt-7">
        {error && shown && <div className="mb-6"><Notice>{error.message}</Notice></div>}
        {!shown && <Waiting error={error} />}
        {shown && (
          <div aria-busy={!data} className={`transition-opacity ${data ? '' : 'opacity-55'}`}>
            <ul className="border-t-4 border-ink">
              {shown.bookings.map((booking) => (
                <BookingRow key={booking.reference} booking={booking} />
              ))}
              {shown.bookings.length === 0 && <li className="py-4 text-lg">{search || status || tripId ? 'No booking fits this.' : 'Nobody has booked yet.'}</li>}
            </ul>
            <Pages answer={shown} addressOf={(next) => `?${withChange({ page: next })}`} />
          </div>
        )}
      </div>
    </AdminPage>
  );
}

function Pages({ answer: { total, page, pageSize }, addressOf }: { answer: Answer; addressOf: (page: number) => string }) {
  const last = Math.ceil(total / pageSize);
  if (last < 2) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex flex-wrap items-center gap-4 text-lg">
      {page > 1 && <ButtonLink to={addressOf(Math.min(page - 1, last))}>Newer</ButtonLink>}
      {page < last && <ButtonLink to={addressOf(page + 1)}>Older</ButtonLink>}
      <span>
        Page {number.format(page)} of {number.format(last)}
      </span>
    </nav>
  );
}

function BookingRow({ booking }: { booking: AdminBooking }) {
  const [first, back] = booking.legs;
  const tickets = booking.legs.flatMap((leg) => leg.tickets);
  const isCancelled = booking.status === 'CANCELLED';
  return (
    <li className="border-b-2 border-paving">
      <details className="group">
        <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto_1.25rem] items-baseline gap-x-3 gap-y-0.5 py-3 text-lg hover:bg-white sm:-mx-3 sm:px-3 lg:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1.4fr)_5rem_6rem_1.25rem] lg:gap-x-6">
          <span className="font-semibold">{booking.reference}</span>
          <span className="min-w-0 truncate max-lg:col-span-2 max-lg:row-start-2">{booking.account.name}</span>
          {first && (
            <span className={`min-w-0 max-lg:col-span-2 ${isCancelled ? 'line-through' : ''}`}>
              <City>{first.trip.from.city}</City> to <City>{first.trip.to.city}</City>, {showDate(first.trip.departure.date)}
              {back && ` and back on ${showDate(back.trip.departure.date)}`}
            </span>
          )}
          <span className="max-lg:hidden">{count(tickets.length, 'seat')}</span>
          <span className="text-right font-semibold max-lg:col-start-2 max-lg:row-start-1">{isCancelled ? 'Cancelled' : money(booking.totalKurus)}</span>
          <DownIcon className="size-5 self-center group-open:rotate-180 max-lg:col-start-3 max-lg:row-span-3 max-lg:row-start-1" />
        </summary>
        <div className="grid grid-cols-1 gap-x-12 gap-y-4 pt-1 pb-6 text-lg wrap-anywhere lg:grid-cols-[minmax(0,1fr)_20rem] lg:pl-38">
          <div className="space-y-4">
            {booking.legs.map(({ trip, tickets: legTickets }) => (
              <div key={trip.id}>
                <h2 className="font-semibold">
                  <City>{trip.from.city}</City> to <City>{trip.to.city}</City>, {showDate(trip.departure.date)}, {trip.departure.time} to {trip.arrival.time}
                  {trip.dayOffset > 0 && ` +${count(trip.dayOffset, 'day')}`}, <TrainName train={trip.train} />
                </h2>
                <ul>
                  {legTickets.map((ticket) => (
                    <li key={ticket.code}>
                      Seat {ticket.seatId}: {ticket.passenger.firstName} {ticket.passenger.lastName},{' '}
                      <span className="whitespace-nowrap">
                        {CLASS_NAME[ticket.seatClass].toLowerCase()}, {money(ticket.priceKurus)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <dl className="grid content-start gap-x-4 sm:grid-cols-[5.5rem_minmax(0,1fr)] lg:grid-cols-1">
            {[
              ['Contact', [booking.contact.email, booking.contact.phone].filter(Boolean).join(', ')],
              ['Account', booking.account.email],
              ['Total', money(booking.totalKurus)],
              ['Booked', showMoment(booking.createdAt)],
              ['Cancelled', booking.cancelledAt && showMoment(booking.cancelledAt)],
            ].map(
              ([name, value]) =>
                value && (
                  <div key={name} className="contents">
                    <dt className="text-steel max-sm:mt-2">{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
        </div>
      </details>
    </li>
  );
}

import { Link } from 'react-router';
import type { Booking } from '../lib/api';
import { count, seatList, showDateAndYear } from '../lib/format';
import { useLive } from '../lib/useLive';
import { ButtonLink, Notice } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { City, Loading, PageHeading } from '../ui/page';

export function Component() {
  const { data, error } = useLive<{ bookings: Booking[] }>('/bookings');
  const bookings = data?.bookings ?? [];
  const isOver = (booking: Booking) => booking.legs.every((leg) => leg.trip.departed);
  const firstDeparture = (booking: Booking) => booking.legs[0]?.trip.departureAt ?? '';
  const groups = [
    {
      name: 'Coming up',
      rows: bookings
        .filter((booking) => booking.status === 'CONFIRMED' && !isOver(booking))
        .sort((a, b) => firstDeparture(a).localeCompare(firstDeparture(b))),
    },
    { name: 'Past', rows: bookings.filter((booking) => booking.status === 'CONFIRMED' && isOver(booking)) },
    { name: 'Cancelled', rows: bookings.filter((booking) => booking.status === 'CANCELLED') },
  ].filter((group) => group.rows.length > 0);

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
      <PageHeading title="My bookings" />
      {!data && (error ? <div className="mt-6"><Notice>{error.message}</Notice></div> : <Loading />)}
      {data && bookings.length === 0 && (
        <div className="mt-6">
          <p className="text-lg">You have no bookings yet.</p>
          <ButtonLink look="main" to="/" className="mt-5">
            Find a train
          </ButtonLink>
        </div>
      )}
      {groups.map(({ name, rows }) => (
        <section key={name} className="mt-9">
          <h2 className="border-b-4 border-ink pb-2 font-sign text-2xl font-semibold">{name}</h2>
          <ul>
            {rows.map((booking) => (
              <BookingRow key={booking.reference} booking={booking} />
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

function BookingRow({ booking }: { booking: Booking }) {
  const [first] = booking.legs;
  if (!first) return null;
  const cancelled = booking.status === 'CANCELLED';
  return (
    <li className="border-b-2 border-paving">
      <Link
        to={`/bookings/${booking.reference}`}
        className="grid gap-x-8 gap-y-1 py-4 hover:bg-white sm:-mx-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-3"
      >
        <span className="min-w-0">
          <span className={`flex flex-wrap items-center gap-x-2.5 font-sign text-3xl leading-tight font-semibold ${cancelled ? 'line-through decoration-2' : ''}`}>
            <City>{first.trip.from.city}</City>
            <ArrowIcon className="size-6" />
            <span className="sr-only">to</span>
            <City>{first.trip.to.city}</City>
          </span>
          {booking.legs.map(({ trip, tickets }, i) => (
            <span key={trip.id} className="block text-lg">
              {i > 0 && 'Back: '}
              {showDateAndYear(trip.departure.date)}, {trip.departure.time} to {trip.arrival.time}
              {trip.dayOffset > 0 && ` (+${count(trip.dayOffset, 'day')})`}, {seatList(tickets.map((ticket) => ticket.seatId))}
            </span>
          ))}
        </span>
        <span className="text-lg text-steel sm:text-right">
          {booking.reference}
          {cancelled && <strong className="ml-2 font-semibold text-ink sm:ml-0 sm:block">Cancelled</strong>}
        </span>
      </Link>
    </li>
  );
}

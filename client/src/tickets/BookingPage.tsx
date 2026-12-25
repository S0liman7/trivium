import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { post, toApiError } from '../lib/api';
import type { Booking, Ticket as TicketData, Trip } from '../lib/api';
import { CLASS_NAME, count, money, POSITION_NAME, seatList, showDate, showDateAndYear, showMoment } from '../lib/format';
import { useLive } from '../lib/useLive';
import { useView3D } from '../lib/view3d';
import { tripAddress } from '../search/search-url';
import { Button, buttonClass, ButtonLink, Notice, TEXT_BUTTON } from '../ui/controls';
import { Dialog } from '../ui/Dialog';
import { DownloadIcon } from '../ui/icons';
import { City, Loading, PageHeading } from '../ui/page';
import { ViewSwitch } from '../ui/ViewSwitch';
import { Ticket } from './Ticket';
import { TicketStage } from './TicketStage';

export function Component() {
  const { reference = '' } = useParams();
  const url = `/bookings/${encodeURIComponent(reference)}`;
  const { data, error, update } = useLive<{ booking: Booking }>(url);
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const { view, canChoose, isBroken, choose: chooseView, giveUp } = useView3D('ticket');
  const justBooked = (useLocation().state as { justBooked?: boolean } | null)?.justBooked ?? false;
  const booking = data?.booking;

  if (!booking) {
    return (
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-16 sm:px-8">
        {!error ? (
          <Loading />
        ) : error.isConnectionProblem ? (
          <Notice>{error.message}</Notice>
        ) : (
          <>
            <PageHeading title="We could not find this booking" />
            <ButtonLink look="main" to="/bookings" className="mt-6">
              My bookings
            </ButtonLink>
          </>
        )}
      </main>
    );
  }

  const cancelled = booking.status === 'CANCELLED';
  const tickets = booking.legs.flatMap((leg) => leg.tickets);
  // In 3D there is one ticket at a time. A cancelled one is of no use any more, so it stays flat.
  const is3D = view === '3d' && !cancelled;
  const shown = tickets.find((ticket) => ticket.code === chosen) ?? tickets[0];
  const shownTrip = booking.legs.find((leg) => shown && leg.tickets.includes(shown))?.trip;
  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
      <Link to="/bookings" className={TEXT_BUTTON}>
        My bookings
      </Link>
      <PageHeading title={cancelled ? 'Cancelled booking' : justBooked ? 'You’re booked' : 'Your booking'} className="mt-3" />
      <p className="mt-3 text-lg">
        Booking <strong className="font-semibold">{booking.reference}</strong>, {count(tickets.length, 'ticket')}, {money(booking.totalKurus)}.{' '}
        {cancelled
          ? `Cancelled on ${showMoment(booking.cancelledAt ?? booking.createdAt)}. The seats are free for others again.`
          : `Booked on ${showMoment(booking.createdAt)}.`}
      </p>

      {!cancelled && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-5">
          <div className="flex flex-wrap gap-3">
            <a href={`/api${url}/tickets.pdf`} download className={buttonClass('main')}>
              <DownloadIcon />
              Download PDF
            </a>
            {booking.canCancel && <Button onClick={() => setAsking(true)}>Cancel booking</Button>}
          </div>
          {canChoose && <ViewSwitch legend="How to show the tickets" names={{ '3d': '3D ticket', flat: 'Flat ticket' }} view={view} onChoose={chooseView} />}
        </div>
      )}
      {!cancelled && isBroken && <p className="mt-4 font-medium">The 3D ticket could not be shown. Here is the flat one instead.</p>}
      {is3D && shown && shownTrip && <TicketStage trip={shownTrip} ticket={shown} onBroken={giveUp} />}

      {booking.legs.map(({ trip, tickets: legTickets }) => (
        <section key={trip.id} className="mt-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="font-sign text-3xl leading-tight font-semibold">
              <City>{trip.from.city}</City> to <City>{trip.to.city}</City>
            </h2>
            <Link to={tripAddress(trip.id)} className={TEXT_BUTTON}>
              <span>
                The way on the map<span className="sr-only">, {trip.from.city} to {trip.to.city}</span>
              </span>
            </Link>
          </div>
          {is3D ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {legTickets.map((ticket) => (
                <li key={ticket.code}>
                  <TicketChoice trip={trip} ticket={ticket} isShown={ticket === shown} isOnly={tickets.length === 1} onChoose={() => setChosen(ticket.code)} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-6">
              {legTickets.map((ticket) => (
                <Ticket key={ticket.code} trip={trip} ticket={ticket} cancelled={cancelled} />
              ))}
            </div>
          )}
        </section>
      ))}

      {!cancelled && (
        <p className="mt-8 max-w-prose text-steel">
          Show the QR code to the conductor. Trivium is a demonstration project, so these tickets are not valid for real travel.
        </p>
      )}
      {asking && <CancelDialog booking={booking} url={url} onClose={() => setAsking(false)} onCancelled={update} />}
    </main>
  );
}

type ChoiceProps = { trip: Trip; ticket: TicketData; isShown: boolean; isOnly: boolean; onChoose: () => void };

/** What is on a ticket in words, for everybody who can't read it in the picture. With several tickets it also shows that one. */
function TicketChoice({ trip, ticket, isShown, isOnly, onChoose }: ChoiceProps) {
  const text = (
    <>
      <span className="block font-sign text-2xl leading-tight font-semibold break-words">
        {ticket.passenger.firstName} {ticket.passenger.lastName}
      </span>
      <span className="block">
        Seat {ticket.seatId}, {CLASS_NAME[ticket.seatClass].toLowerCase()}, {POSITION_NAME[ticket.position].toLowerCase()}
      </span>
      <span className="block text-steel">
        {showDate(trip.departure.date)}, {trip.departure.time} to {trip.arrival.time}
        {trip.dayOffset > 0 && ` +${count(trip.dayOffset, 'day')}`}, <span className="whitespace-nowrap">{trip.train.code}</span>
      </span>
    </>
  );
  if (isOnly) return <div className="border-l-[6px] border-safety pl-4 text-lg">{text}</div>;
  return (
    <button
      type="button"
      aria-pressed={isShown}
      onClick={onChoose}
      className="h-full w-full cursor-pointer rounded-sm border-2 border-l-[10px] border-steel px-4 py-3 text-left text-lg hover:border-ink aria-pressed:border-ink aria-pressed:border-l-safety aria-pressed:bg-white"
    >
      {text}
    </button>
  );
}

type DialogProps = { booking: Booking; url: string; onClose: () => void; onCancelled: (answer: { booking: Booking }) => void };

function CancelDialog({ booking, url, onClose, onCancelled }: DialogProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    try {
      onCancelled(await post<{ booking: Booking }>(`${url}/cancel`));
      onClose();
    } catch (error) {
      setProblem(toApiError(error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Cancel this booking?" onClose={onClose}>
      <ul className="space-y-1 text-lg">
        {booking.legs.map(({ trip, tickets }) => (
          <li key={trip.id}>
            {trip.from.city} to {trip.to.city}, {showDateAndYear(trip.departure.date)}: {seatList(tickets.map((ticket) => ticket.seatId))}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-lg">
        The {count(booking.legs.flatMap((leg) => leg.tickets).length, 'seat')} can be booked by others right away. This can’t be undone.
      </p>
      {problem && (
        <div className="mt-4">
          <Notice>{problem}</Notice>
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button look="main" waiting={busy} onClick={cancel}>
          Yes, cancel booking
        </Button>
        <Button onClick={onClose}>Keep booking</Button>
      </div>
    </Dialog>
  );
}

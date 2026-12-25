import type { Ticket as TicketData, Trip } from '../lib/api';
import { CLASS_SHORT, count, money, POSITION_NAME, showDateAndYear } from '../lib/format';
import { ArrowIcon } from '../ui/icons';
import { City } from '../ui/page';
import { QrCode } from './QrCode';

/** One passenger on one trip, like a printed ticket with a stub to tear off. */
export function Ticket({ trip, ticket, cancelled }: { trip: Trip; ticket: TicketData; cancelled: boolean }) {
  const [carriage, seat] = ticket.seatId.split('-');
  const name = `${ticket.passenger.firstName} ${ticket.passenger.lastName}`;
  const facts = [
    ['Train', trip.train.code],
    ['Carriage', carriage],
    ['Seat', seat],
    ['Class', CLASS_SHORT[ticket.seatClass]],
  ];
  return (
    <article aria-label={`Ticket for ${name}, seat ${ticket.seatId}`} data-cancelled={cancelled} className="ticket">
      <div className="min-w-0 p-5 sm:p-7">
        <p className="text-steel">Passenger</p>
        <p className="font-sign text-3xl leading-tight font-semibold break-words">{name}</p>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-start gap-x-3 sm:gap-x-5">
          <Stop label="Leaves" station={trip.from} moment={trip.departure} />
          <ArrowIcon className="mt-9 size-7" />
          <Stop label="Arrives" station={trip.to} moment={trip.arrival} extra={trip.dayOffset > 0 ? `+${count(trip.dayOffset, 'day')}` : undefined} />
        </div>
        <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t-2 border-paving pt-4">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-steel">{label}</dt>
              <dd className="font-sign text-3xl leading-none font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-steel">
          {POSITION_NAME[ticket.position]} seat, {money(ticket.priceKurus)}, train <span className="wrap-anywhere">{trip.train.name}</span>
        </p>
      </div>
      <div className="ticket-stub">
        {cancelled ? (
          <p className="font-sign text-3xl font-semibold">Cancelled</p>
        ) : (
          <>
            <QrCode text={ticket.code} className="w-44 max-w-full" />
            <p className="mt-1 font-mono text-sm break-all text-steel">{ticket.code}</p>
          </>
        )}
        <p className="mt-3 font-sign text-5xl leading-none font-semibold">{ticket.seatId}</p>
      </div>
    </article>
  );
}

type StopProps = { label: string; station: Trip['from']; moment: Trip['departure']; extra?: string | undefined };

function Stop({ label, station, moment, extra }: StopProps) {
  return (
    <div className="min-w-0">
      <p className="text-steel">{label}</p>
      <p className="font-sign text-4xl leading-none font-semibold sm:text-5xl">{moment.time}</p>
      {/* A long name is a little smaller on a phone, so it stays in one piece. */}
      <p className={`mt-1.5 font-sign leading-tight font-semibold uppercase sm:text-2xl ${station.city.length > 9 ? 'text-[min(1.125rem,4.9vw)]' : 'text-2xl'}`}>
        <City>{station.city}</City>
      </p>
      <p>
        {showDateAndYear(moment.date)} {extra && <strong className="whitespace-nowrap rounded-xs bg-safety px-1.5 font-semibold">{extra}</strong>}
      </p>
    </div>
  );
}

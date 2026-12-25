import { Link, useSearchParams } from 'react-router';
import type { CSSProperties } from 'react';
import { addDays, count, duration, money, showDate, stationToday } from '../lib/format';
import { DaySteps } from '../search/ResultsControls';
import { readDay } from '../search/search-url';
import { Button, Field, Notice, TEXT_BUTTON } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { City, TrainName } from '../ui/page';
import { useAdmin } from './api';
import type { AdminRoute, AdminTrain, AdminTrip } from './api';
import { AdminPage, RemoveDialog, RowActions, useChanges, Waiting } from './parts';
import { Roster } from './Roster';
import { TripForm } from './TripForm';

export const nameOf = (trip: AdminTrip) => `the ${trip.departure.time} train from ${trip.from.city} to ${trip.to.city}`;

/** Seats on hold count as taken: nobody else can choose them. */
export function seatsOf({ classes }: AdminTrip) {
  const seats = classes.reduce((sum, offer) => sum + offer.seats, 0);
  return { seats, taken: seats - classes.reduce((sum, offer) => sum + offer.available, 0) };
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const day = readDay(params.get('date')) ?? stationToday();
  const { data, shown, error, reload } = useAdmin<{ date: string; trips: AdminTrip[] }>(`/admin/trips?date=${day}`, 30);
  const routes = useAdmin<{ routes: AdminRoute[] }>('/admin/routes').data?.routes;
  const trains = useAdmin<{ trains: AdminTrain[] }>('/admin/trains').data?.trains;
  const { open, news, show, close, saved } = useChanges<{ change?: AdminTrip; remove?: AdminTrip }>(reload);
  const step = (days: number) => ({ date: addDays(day, days), to: `/admin/trips?date=${addDays(day, days)}` });

  return (
    <AdminPage
      title="Trips"
      note={shown ? `${count(shown.trips.length, 'train')} on the way on ${showDate(shown.date)}` : 'The timetable, day by day'}
      news={news}
      onBoard
      controls={
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <Field
            label="Day"
            type="date"
            value={day}
            // Clearing the field gives an empty value: keep the last day instead.
            onChange={(event) => event.target.value && setParams({ date: event.target.value }, { replace: true, preventScrollReset: true })}
          />
          <DaySteps earlier={step(-1)} later={step(1)} />
          <Button look="main" onClick={() => show({})} waiting={!routes || !trains}>
            Add a trip
          </Button>
        </div>
      }
    >
      {error && shown && <div className="mb-8"><Notice>{error.message}</Notice></div>}
      {!shown && <Waiting error={error} />}
      {shown && (
        <div aria-busy={!data} className={`transition-opacity ${data ? '' : 'opacity-55'}`}>
          {trains && <Roster day={shown.date} trips={shown.trips} trains={trains} onChoose={(trip) => show({ change: trip })} />}
          <ul>
            {shown.trips.map((trip) => (
              <TripRow key={trip.id} trip={trip} day={shown.date} onChange={() => show({ change: trip })} onRemove={() => show({ remove: trip })} />
            ))}
            {shown.trips.length === 0 && <li className="border-t border-white/12 py-6 text-lg">No trains run on this day.</li>}
          </ul>
        </div>
      )}
      {open?.remove && (
        <RemoveDialog what={nameOf(open.remove)} url={`/admin/trips/${open.remove.id}`} onClose={close} onRemoved={saved}>
          It leaves on {showDate(open.remove.departure.date)}. This works only while nobody has a ticket for it.
        </RemoveDialog>
      )}
      {open && !open.remove && routes && trains && (
        <TripForm trip={open.change} day={day} routes={routes} trains={trains} onClose={close} onSaved={saved} />
      )}
    </AdminPage>
  );
}

type RowProps = { trip: AdminTrip; day: string; onChange: () => void; onRemove: () => void };

function TripRow({ trip, day, onChange, onRemove }: RowProps) {
  const { seats, taken } = seatsOf(trip);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-t border-white/12 py-4 text-lg lg:grid-cols-[15.5rem_minmax(0,1fr)_12rem_5rem_9.5rem]">
      <div className="max-lg:col-span-2">
        <p className="flex items-center gap-2.5 font-sign text-3xl leading-none font-semibold">
          <span className="sr-only">From</span>
          {trip.departure.time}
          <ArrowIcon className="size-5 text-white/65" />
          <span className="sr-only">to</span>
          {trip.arrival.time}
          {trip.dayOffset > 0 && <span className="text-lg whitespace-nowrap text-safety">+{count(trip.dayOffset, 'day')}</span>}
        </p>
        {trip.departure.date !== day && <p className="mt-1.5 text-base text-white/75">Left on {showDate(trip.departure.date)}</p>}
      </div>
      <div className="min-w-0 max-lg:col-span-2">
        <h2 className="flex flex-wrap items-center gap-x-2.5 font-sign text-2xl leading-tight font-semibold">
          <City>{trip.from.city}</City>
          <ArrowIcon className="size-5 text-white/65" />
          <span className="sr-only">to</span>
          <City>{trip.to.city}</City>
        </h2>
        <p className="text-white/75">
          {duration(trip.durationMinutes)}, <TrainName train={trip.train} />
        </p>
      </div>
      <div>
        <span aria-hidden="true" className="meter max-lg:max-w-56" style={{ '--share': taken / seats } as CSSProperties} />
        {taken > 0 ? (
          <Link to={`/admin/bookings?trip=${trip.id}`} className={TEXT_BUTTON}>
            <span>
              {taken} of {seats} taken<span className="sr-only"> on {nameOf(trip)}: show the bookings</span>
            </span>
          </Link>
        ) : (
          <span className="flex min-h-11 items-center text-white/75">All {seats} free</span>
        )}
      </div>
      <p className="text-right font-sign text-2xl leading-tight font-semibold">{money(trip.basePriceKurus)}</p>
      <div className="max-lg:col-span-2">
        {trip.departed ? (
          <p className="text-white/75">{trip.arrivalAt > new Date().toISOString() ? 'On its way' : 'Arrived'}</p>
        ) : (
          <RowActions name={nameOf(trip)} onChange={onChange} onRemove={onRemove} />
        )}
      </div>
    </li>
  );
}

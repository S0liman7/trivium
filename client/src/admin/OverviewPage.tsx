import { useId } from 'react';
import type { CSSProperties } from 'react';
import { useSearchParams } from 'react-router';
import { FlapText } from '../board/Flap';
import { addDays, count, money, percent, showDateAndYear, stationToday } from '../lib/format';
import { Notice } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { City } from '../ui/page';
import { useAdmin } from './api';
import type { Dashboard } from './api';
import { DayCharts } from './DayCharts';
import { AdminPage, Waiting } from './parts';

/** The first one applies when nothing is chosen. `start` is the first day, counted from today. */
const PERIODS = [
  { key: 'next30', name: 'Next 30 days', start: 0, days: 30 },
  { key: 'next7', name: 'Next 7 days', start: 0, days: 7 },
  { key: 'last30', name: 'Last 30 days', start: -30, days: 30 },
] as const;

const number = new Intl.NumberFormat('en-GB');

export function Component() {
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find(({ key }) => key === params.get('period')) ?? PERIODS[0];
  const { data, shown, error } = useAdmin<Dashboard>(`/admin/dashboard?from=${addDays(stationToday(), period.start)}&days=${period.days}`, 30);
  return (
    <AdminPage
      title="Overview"
      note={shown ? `${count(shown.trips, 'trip')}, ${showDateAndYear(shown.from)} to ${showDateAndYear(shown.to)}` : 'How full the trains are, and what they earn'}
      onBoard
      controls={<Periods chosen={period.key} onChoose={(key) => setParams(key === PERIODS[0].key ? {} : { period: key }, { replace: true, preventScrollReset: true })} />}
    >
      {error && shown && <div className="mb-8"><Notice>{error.message}</Notice></div>}
      {shown ? (
        <div aria-busy={!data} className={`transition-opacity ${data ? '' : 'opacity-55'}`}>
          <Numbers sales={shown} />
        </div>
      ) : (
        <Waiting error={error} />
      )}
    </AdminPage>
  );
}

function Periods({ chosen, onChoose }: { chosen: string; onChoose: (key: string) => void }) {
  const group = useId();
  return (
    <fieldset className="flex w-full rounded-sm border-2 border-ink sm:w-auto">
      <legend className="sr-only">Which days</legend>
      {PERIODS.map(({ key, name }) => (
        <label
          key={key}
          className="flex min-h-11 flex-1 cursor-pointer items-center justify-center px-1 font-medium whitespace-nowrap has-checked:bg-ink has-checked:text-enamel has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink sm:px-5 sm:text-lg"
        >
          <input type="radio" name={group} checked={chosen === key} onChange={() => onChoose(key)} className="sr-only" />
          {name}
        </label>
      ))}
    </fieldset>
  );
}

function Numbers({ sales: { total, bookings, byDay, byRoute } }: { sales: Dashboard }) {
  return (
    <>
      <dl className="flex flex-wrap gap-x-9 gap-y-7 lg:justify-between">
        <Figure name="Revenue" text={money(total.revenueKurus)} note="without cancelled bookings" />
        <Figure name="Occupancy" text={percent(total.occupancy)} note="of the seats are sold" />
        <Figure name="Seats sold" text={number.format(total.booked)} note={`of ${number.format(total.seats)}`} />
        <Figure name="Bookings" text={number.format(bookings.confirmed)} note={`and ${number.format(bookings.cancelled)} cancelled`} />
      </dl>
      {total.booked > 0 ? (
        <DayCharts days={byDay} />
      ) : (
        <p className="mt-10 border-t border-white/12 pt-6 text-lg">
          {total.seats > 0 ? 'Nothing is sold for these days yet. The charts appear with the first booking.' : 'There are no trips on these days.'}
        </p>
      )}
      {byRoute.length > 0 && (
        <section aria-labelledby="by-route" className="mt-12">
          <h2 id="by-route" className="mb-4 font-sign text-3xl font-semibold">
            Routes
          </h2>
          <ul>
            {byRoute.map((route) => (
              <RouteRow key={`${route.from} ${route.to}`} route={route} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Figure({ name, text, note }: { name: string; text: string; note: string }) {
  return (
    <div>
      <dt className="text-lg text-white/75">{name}</dt>
      <dd className="mt-1.5">
        <FlapText text={text} className="font-sign text-[clamp(2rem,10.5vw,3rem)] leading-none font-semibold" />
        <span className="mt-2 block text-white/75">{note}</span>
      </dd>
    </div>
  );
}

function RouteRow({ route: { from, to, occupancy, booked, seats, revenueKurus } }: { route: Dashboard['byRoute'][number] }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-2 border-t border-white/12 py-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_7rem]">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 font-sign text-2xl leading-tight font-semibold">
        <City>{from}</City>
        <ArrowIcon className="size-5 text-white/65" />
        <span className="sr-only">to</span>
        <City>{to}</City>
      </span>
      <span className="row-start-2 max-lg:col-span-2 lg:row-start-auto lg:grid lg:grid-cols-[minmax(0,1fr)_13rem] lg:items-center lg:gap-x-6">
        <span aria-hidden="true" className="meter" style={{ '--share': occupancy } as CSSProperties} />
        <span className="mt-1.5 block text-white/75 lg:mt-0">
          <strong className="font-semibold text-lamp">{percent(occupancy)}</strong> full, {number.format(booked)} of {number.format(seats)}
        </span>
      </span>
      <span className="text-right font-sign text-2xl leading-tight font-semibold">{money(revenueKurus)}</span>
    </li>
  );
}

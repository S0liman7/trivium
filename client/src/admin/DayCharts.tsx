import { useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { money, percent, showDate } from '../lib/format';
import { TEXT_BUTTON } from '../ui/controls';
import type { Dashboard } from './api';
import { ticksFor } from './scale';

type Day = Dashboard['byDay'][number];
/** The day under the mouse, and in which of the two charts. */
type Pointed = { chart: number; day: number };

const number = new Intl.NumberFormat('en-GB');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' }); // 20K and 1.5M
const seatsSold = (day: Day) => `${number.format(day.booked)} of ${number.format(day.seats)} seats`;

/** Two charts under each other, on the same days: money and seats need scales of their own. */
export function DayCharts({ days }: { days: Day[] }) {
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const lira = ticksFor(Math.max(...days.map((day) => day.revenueKurus)) / 100);
  const most = lira.at(-1)!;
  const charts = [
    { title: 'Revenue per day', ticks: lira.map((tick) => [tick / most, `₺${most < 10_000 ? number.format(tick) : compact.format(tick)}`] as const), share: (day: Day) => day.revenueKurus / 100 / most },
    { title: 'Occupancy per day', ticks: [0, 0.5, 1].map((tick) => [tick, percent(tick)] as const), share: (day: Day) => day.occupancy },
  ];
  // A week or less names every day. Otherwise the Mondays, but not at the very end, where there is no room.
  const isNamed = ({ date }: Day, i: number) => days.length < 9 || (new Date(date).getUTCDay() === 1 && i < days.length - 2);

  const point = (chart: number) => (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const day = Math.max(0, Math.min(days.length - 1, Math.floor(((event.clientX - left) / width) * days.length)));
    const isSame = pointed?.chart === chart && pointed.day === day;
    // A second tap on the same day puts the note away again.
    setPointed(event.type === 'pointerdown' && event.pointerType !== 'mouse' && isSame ? null : { chart, day });
  };

  const day = days[pointed?.day ?? 0]!;
  return (
    <section aria-label="Day by day" className="day-charts mt-12">
      {/* One stop for the keyboard: the arrow keys go from day to day, and screen readers read out the numbers. */}
      <input
        type="range"
        min={0}
        max={days.length - 1}
        value={pointed?.day ?? 0}
        aria-label="Day"
        aria-valuetext={`${showDate(day.date)}: ${money(day.revenueKurus)}, ${percent(day.occupancy)} full, ${seatsSold(day)}`}
        onFocus={() => setPointed((last) => last ?? { chart: 0, day: 0 })}
        onChange={(event) => setPointed({ chart: 0, day: Number(event.target.value) })}
        onBlur={() => setPointed(null)}
        className="sr-only"
      />
      {charts.map(({ title, ticks, share }, chart) => (
        <figure key={title} className="day-chart">
          <figcaption className="font-sign text-2xl font-semibold">{title}</figcaption>
          <div aria-hidden="true" className="day-plot">
            {ticks.map(([at, name]) => (
              <span key={at} className="day-tick" style={{ '--at': at } as CSSProperties}>
                <span>{name}</span>
              </span>
            ))}
            <div
              className="day-columns"
              onPointerMove={(event) => event.pointerType === 'mouse' && point(chart)(event)}
              onPointerDown={point(chart)}
              onPointerLeave={(event) => event.pointerType === 'mouse' && setPointed(null)}
            >
              {days.map((one, i) => (
                <span key={one.date} className="day-column" data-pointed={i === pointed?.day}>
                  <span style={{ '--share': share(one) } as CSSProperties} />
                  {isNamed(one, i) && <DayName date={one.date} withWeekday={days.length < 9} />}
                </span>
              ))}
              {pointed?.chart === chart && (
                <div className="day-note" style={{ '--at': (pointed.day + 0.5) / days.length } as CSSProperties}>
                  <p>{showDate(day.date)}</p>
                  <p>
                    <strong>{money(day.revenueKurus)}</strong> revenue
                  </p>
                  <p>
                    <strong>{percent(day.occupancy)}</strong> full, {seatsSold(day)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </figure>
      ))}
      <DayTable days={days} />
    </section>
  );
}

/** "28 Dec", or "Fri 25 Dec" when every day has its name. On a phone that is "Fri" above "25". */
function DayName({ date, withWeekday }: { date: string; withWeekday: boolean }) {
  const [weekday, day, month] = showDate(date).split(' ');
  return (
    <span className={`day-name ${withWeekday ? 'flex flex-col items-center gap-1 sm:flex-row' : ''}`}>
      {withWeekday && <span>{weekday}</span>}
      <span>
        {day}
        <span className={withWeekday ? 'max-sm:hidden' : ''}> {month}</span>
      </span>
    </span>
  );
}

/** The same numbers to read, copy and search. */
function DayTable({ days }: { days: Day[] }) {
  return (
    <details className="mt-5">
      <summary className={`${TEXT_BUTTON} text-lg`}>All days as a table</summary>
      <div className="mt-3 max-w-2xl">
        <table className="w-full text-left tabular-nums">
          <thead className="text-white/75">
            <tr>
              {['Day', 'Revenue', 'Seats sold', 'Occupancy'].map((name, i) => (
                <th key={name} scope="col" className={`py-2 font-medium ${i > 0 ? 'text-right' : ''}`}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date} className="border-t border-white/12">
                <th scope="row" className="py-2 font-medium whitespace-nowrap">
                  {showDate(day.date)}
                </th>
                <td className="text-right">{money(day.revenueKurus)}</td>
                <td className="text-right">
                  {number.format(day.booked)}
                  <span className="text-white/75"> of {number.format(day.seats)}</span>
                </td>
                <td className="text-right">{percent(day.occupancy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

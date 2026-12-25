import type { CSSProperties } from 'react';
import { stationMinutes } from './inputs';
import type { AdminTrain, AdminTrip } from './api';

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
const DAY = 24 * 60;

type Props = { day: string; trips: AdminTrip[]; trains: AdminTrain[]; onChoose: (trip: AdminTrip) => void };

/**
 * The day from left to right with a line for every train. It shows at a glance where a train is
 * free for one more trip. The list below has the same trips and buttons, for screen readers too.
 */
export function Roster({ day, trips, trains, onChoose }: Props) {
  return (
    <div aria-hidden="true" className="roster">
      <div className="roster-hours">
        {HOURS.map((hour) => (
          <span key={hour} style={{ '--at': hour / 24 } as CSSProperties}>
            {String(hour).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      {trains.map((train) => (
        <div key={train.id} className="roster-train">
          <span className="truncate font-sign text-xl font-semibold">{train.code}</span>
          <div className="roster-day">
            {trips
              .filter((trip) => trip.trainId === train.id)
              .map((trip) => {
                const [leaves, arrives] = [stationMinutes(trip.departure, day), stationMinutes(trip.arrival, day)];
                const [from, to] = [Math.max(0, leaves) / DAY, Math.min(DAY, arrives) / DAY];
                return (
                  <button
                    key={trip.id}
                    type="button"
                    tabIndex={-1}
                    disabled={trip.departed}
                    title={`${trip.departure.time} to ${trip.arrival.time}, ${trip.from.city} to ${trip.to.city}`}
                    onClick={() => onChoose(trip)}
                    data-from={leaves < 0 ? 'yesterday' : undefined}
                    data-until={arrives > DAY ? 'tomorrow' : undefined}
                    className="roster-trip"
                    style={{ '--from': from, '--to': to } as CSSProperties}
                  >
                    <span className="roster-name">
                      <span className="roster-start">{trip.from.code} </span>→ {trip.to.code}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

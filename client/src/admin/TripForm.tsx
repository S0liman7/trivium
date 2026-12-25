import { useState } from 'react';
import { patch, post } from '../lib/api';
import { count, duration, showDate } from '../lib/format';
import { Field, SelectField } from '../ui/controls';
import type { AdminRoute, AdminTrain, AdminTrip } from './api';
import { addMinutes, minutesBetween, readPrice, showPrice, toField, toMoment } from './inputs';
import { FormDialog, wrong } from './parts';
import { seatsOf } from './TripsPage';

type Props = {
  /** Left out for a new trip. */
  trip: AdminTrip | undefined;
  /** The day that is shown behind the form. */
  day: string;
  routes: AdminRoute[];
  trains: AdminTrain[];
  onClose: () => void;
  onSaved: (news: string) => Promise<void>;
};

export function TripForm({ trip, day, routes, trains, onClose, onSaved }: Props) {
  const [routeId, setRouteId] = useState(trip?.routeId ?? 0);
  const [trainId, setTrainId] = useState(trip?.trainId ?? 0);
  const [leaves, setLeaves] = useState(trip ? toField(trip.departure) : `${day}T12:00`);
  /** Null as long as the usual travel time of the route applies. */
  const [chosenArrival, setChosenArrival] = useState(trip ? toField(trip.arrival) : null);
  const route = routes.find(({ id }) => id === routeId);
  const arrives = chosenArrival ?? (route ? addMinutes(leaves, route.durationMinutes) : '');
  const minutes = minutesBetween(leaves, arrives);
  const { taken } = trip ? seatsOf(trip) : { taken: 0 };

  function changeLeaves(next: string) {
    // An arrival that was chosen moves along, so the trip stays as long as it was.
    if (chosenArrival && next && leaves) setChosenArrival(addMinutes(chosenArrival, minutesBetween(leaves, next)));
    setLeaves(next);
  }

  async function save(typed: (name: string) => string) {
    const price = readPrice(typed('price'));
    if (price === null && (trip || typed('price'))) throw wrong('basePriceKurus', 'Enter a price, such as 950.');
    const basePriceKurus = price ?? undefined; // left out: the server works it out
    const journey = { routeId, trainId, departureAt: toMoment(leaves), ...(arrives && { arrivalAt: toMoment(arrives) }) };
    if (trip) {
      const isSame = routeId === trip.routeId && trainId === trip.trainId && leaves === toField(trip.departure) && arrives === toField(trip.arrival);
      // The price alone can always change. The rest only as long as nobody has a ticket.
      await patch(`/admin/trips/${trip.id}`, isSame ? { basePriceKurus } : { ...journey, basePriceKurus });
    } else {
      await post('/admin/trips', { ...journey, basePriceKurus });
    }
    await onSaved(`Saved: ${route?.from.city} to ${route?.to.city}, ${showDate(leaves.slice(0, 10))} at ${leaves.slice(11)}.`);
  }

  return (
    <FormDialog title={trip ? `${trip.from.city} to ${trip.to.city}, ${trip.departure.time}` : 'Add a trip'} action="Save" save={save} onClose={onClose}>
      {(errors) => (
        <>
          {taken > 0 ? (
            <p className="text-lg">
              {count(taken, 'seat')} on this trip {taken === 1 ? 'is' : 'are'} on hold or booked, so only the price can change. People who already have a seat keep their
              price.
            </p>
          ) : (
            <>
              <SelectField
                label="Route"
                value={routeId}
                onChange={(event) => {
                  setRouteId(Number(event.target.value));
                  setChosenArrival(null);
                }}
                error={errors.routeId}
              >
                <option value={0}>Choose a route</option>
                {routes.map(({ id, from, to }) => (
                  <option key={id} value={id} lang="tr">
                    {from.city} → {to.city}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Train" value={trainId} onChange={(event) => setTrainId(Number(event.target.value))} error={errors.trainId}>
                <option value={0}>Choose a train</option>
                {trains.map(({ id, code, name, carriages }) => (
                  <option key={id} value={id}>
                    {code} {name}, {count(carriages.length, 'carriage')}
                  </option>
                ))}
              </SelectField>
              <Field label="Leaves" type="datetime-local" value={leaves} onChange={(event) => changeLeaves(event.target.value)} error={errors.departureAt} />
              <Field
                label="Arrives"
                type="datetime-local"
                value={arrives}
                onChange={(event) => setChosenArrival(event.target.value)}
                hint={minutes > 0 ? `On the way for ${duration(minutes)}` : 'Station time in Türkiye'}
                error={errors.arrivalAt}
              />
            </>
          )}
          <Field
            label="Price in lira"
            hint={`For a seat in standard class, rounded to ₺5.${trip ? '' : ' Leave it empty for the usual price of the route on that day.'}`}
            name="price"
            inputMode="decimal"
            defaultValue={trip && showPrice(trip.basePriceKurus)}
            error={errors.basePriceKurus}
          />
        </>
      )}
    </FormDialog>
  );
}

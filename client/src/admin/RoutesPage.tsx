import { ApiError, patch, post } from '../lib/api';
import { duration, money } from '../lib/format';
import { Button, Field, SelectField } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { City } from '../ui/page';
import { useAdmin } from './api';
import type { AdminRoute, AdminStation } from './api';
import { readPrice, showPrice } from './inputs';
import { AdminPage, FormDialog, RemoveDialog, RowActions, useChanges, Waiting } from './parts';

const nameOf = (route: AdminRoute) => `${route.from.city} to ${route.to.city}`;

export function Component() {
  const { data, error, reload } = useAdmin<{ routes: AdminRoute[] }>('/admin/routes');
  const stations = useAdmin<{ stations: AdminStation[] }>('/admin/stations').data?.stations ?? [];
  const { open, news, show, close, saved } = useChanges<{ change?: AdminRoute; remove?: AdminRoute }>(reload);

  return (
    <AdminPage title="Routes" news={news} controls={<Button look="main" onClick={() => show({})}>Add a route</Button>}>
      {!data && <Waiting error={error} />}
      {data && (
        <ul className="border-t-4 border-ink">
          {data.routes.map((route) => (
            <li
              key={route.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-b-2 border-paving py-3 text-lg lg:grid-cols-[minmax(0,1fr)_16rem_6rem_auto] lg:gap-x-10"
            >
              <h2 className="col-span-2 flex flex-wrap items-center gap-x-2.5 font-sign text-3xl leading-tight font-semibold lg:col-span-1">
                <City>{route.from.city}</City>
                <ArrowIcon className="size-6" />
                <span className="sr-only">to</span>
                <City>{route.to.city}</City>
              </h2>
              <p>
                {route.distanceKm} km, {duration(route.durationMinutes)}
              </p>
              <p className="text-right font-semibold">{money(route.basePriceKurus)}</p>
              <RowActions name={nameOf(route)} onChange={() => show({ change: route })} onRemove={() => show({ remove: route })} />
            </li>
          ))}
          {data.routes.length === 0 && <li className="py-4 text-lg">There are no routes yet.</li>}
        </ul>
      )}
      {open?.remove && (
        <RemoveDialog what={nameOf(open.remove)} url={`/admin/routes/${open.remove.id}`} onClose={close} onRemoved={saved}>
          This works only while no trip uses the route.
        </RemoveDialog>
      )}
      {open && !open.remove && <RouteForm route={open.change} stations={stations} onClose={close} onSaved={saved} />}
    </AdminPage>
  );
}

type FormProps = { route: AdminRoute | undefined; stations: AdminStation[]; onClose: () => void; onSaved: (news: string) => Promise<void> };

function RouteForm({ route, stations, onClose, onSaved }: FormProps) {
  async function save(typed: (name: string) => string) {
    const numbers = {
      distanceKm: Number(typed('distanceKm')),
      durationMinutes: Number(typed('hours')) * 60 + Number(typed('minutes')),
      basePriceKurus: readPrice(typed('price')),
    };
    if (route) {
      await patch(`/admin/routes/${route.id}`, numbers);
      return onSaved(`Saved: ${nameOf(route)}.`);
    }
    const [fromId, toId] = [Number(typed('fromId')), Number(typed('toId'))];
    const { route: added } = await post<{ route: AdminRoute }>('/admin/routes', { fromId, toId, ...numbers });
    if (typed('back')) {
      await post('/admin/routes', { fromId: toId, toId: fromId, ...numbers }).catch((problem: unknown) => {
        // It may have been there all along.
        if (!(problem instanceof ApiError) || problem.code !== 'ALREADY_EXISTS') throw problem;
      });
    }
    return onSaved(`Saved: ${nameOf(added)}${typed('back') ? ', and the way back' : ''}.`);
  }

  return (
    <FormDialog title={route ? nameOf(route) : 'Add a route'} action="Save" save={save} onClose={onClose}>
      {(errors) => (
        <>
          {!route && (
            <>
              <StationChoice label="From" name="fromId" stations={stations} error={errors.fromId} />
              <StationChoice label="To" name="toId" stations={stations} error={errors.toId} />
            </>
          )}
          <Field label="Distance in km" name="distanceKm" inputMode="numeric" defaultValue={route?.distanceKm} error={errors.distanceKm} />
          <fieldset>
            <legend className="font-medium">Travel time</legend>
            <div className="mt-1 grid grid-cols-2 items-start gap-4">
              <Field label="Hours" name="hours" inputMode="numeric" defaultValue={route ? Math.floor(route.durationMinutes / 60) : ''} error={errors.durationMinutes} />
              <Field label="Minutes" name="minutes" inputMode="numeric" defaultValue={route ? route.durationMinutes % 60 : ''} />
            </div>
          </fieldset>
          <Field
            label="Price in lira"
            hint="For a seat in standard class, rounded to ₺5. First class costs 1.6 times as much."
            name="price"
            inputMode="decimal"
            defaultValue={route && showPrice(route.basePriceKurus)}
            error={errors.basePriceKurus}
          />
          {route ? (
            <p className="text-steel">Trips that are already planned keep their times and prices.</p>
          ) : (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-lg">
              <input type="checkbox" name="back" defaultChecked className="size-6 accent-ink" />
              Also add the way back
            </label>
          )}
        </>
      )}
    </FormDialog>
  );
}

function StationChoice({ label, name, stations, error }: { label: string; name: string; stations: AdminStation[]; error: string | undefined }) {
  return (
    <SelectField label={label} name={name} defaultValue="" error={error}>
      <option value="">Choose a station</option>
      {stations.map((station) => (
        <option key={station.id} value={station.id} lang="tr">
          {station.city}, {station.name}
        </option>
      ))}
    </SelectField>
  );
}

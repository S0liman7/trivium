import { useState } from 'react';
import { patch, post } from '../lib/api';
import { Button, Field } from '../ui/controls';
import { City } from '../ui/page';
import { useAdmin } from './api';
import type { AdminRoute, AdminStation } from './api';
import { readPosition } from './inputs';
import { AdminPage, FormDialog, RemoveDialog, RowActions, useChanges, Waiting, wrong } from './parts';
import { StationMap } from './StationMap';

const showPosition = ({ latitude, longitude }: AdminStation) => (latitude === null || longitude === null ? '' : `${latitude}, ${longitude}`);

export function Component() {
  const { data, error, reload } = useAdmin<{ stations: AdminStation[] }>('/admin/stations');
  const routes = useAdmin<{ routes: AdminRoute[] }>('/admin/routes').data?.routes ?? [];
  const { open, news, show, close, saved } = useChanges<{ change?: AdminStation; remove?: AdminStation }>(reload);
  const stations = data?.stations ?? [];

  return (
    <AdminPage title="Stations" news={news} controls={<Button look="main" onClick={() => show({})}>Add a station</Button>}>
      {!data && <Waiting error={error} />}
      {data && (
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_30rem]">
          <ul className="border-t-4 border-ink">
            {stations.map((station) => (
              <li key={station.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b-2 border-paving py-3">
                <div className="min-w-0">
                  <h2 className="font-sign text-3xl leading-tight font-semibold">
                    <City>{station.city}</City>
                  </h2>
                  <p className="text-lg">
                    {station.code}, <City>{station.name}</City>
                  </p>
                  <p className="text-steel">{showPosition(station) || 'Not on the map yet'}</p>
                </div>
                <RowActions name={station.city} onChange={() => show({ change: station })} onRemove={() => show({ remove: station })} />
              </li>
            ))}
            {stations.length === 0 && <li className="py-4 text-lg">There are no stations yet.</li>}
          </ul>
          <StationMap stations={stations} routes={routes} />
        </div>
      )}
      {open?.remove && (
        <RemoveDialog what={open.remove.city} url={`/admin/stations/${open.remove.id}`} onClose={close} onRemoved={saved}>
          This works only while no route uses the station.
        </RemoveDialog>
      )}
      {open && !open.remove && <StationForm station={open.change} stations={stations} onClose={close} onSaved={saved} />}
    </AdminPage>
  );
}

type FormProps = { station: AdminStation | undefined; stations: AdminStation[]; onClose: () => void; onSaved: (news: string) => Promise<void> };

function StationForm({ station, stations, onClose, onSaved }: FormProps) {
  const [position, setPosition] = useState(station ? showPosition(station) : '');
  const place = readPosition(position);

  async function save(typed: (name: string) => string) {
    if (position.trim() && !place) throw wrong('position', 'Enter two numbers, such as 40.9912, 29.0378.');
    const body = { city: typed('city'), name: typed('name'), code: typed('code'), latitude: place?.latitude ?? null, longitude: place?.longitude ?? null };
    await (station ? patch(`/admin/stations/${station.id}`, body) : post('/admin/stations', body));
    await onSaved(`Saved: ${body.city}.`);
  }

  return (
    <FormDialog title={station ? `Change ${station.city}` : 'Add a station'} action="Save" save={save} onClose={onClose}>
      {(errors) => (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-4">
            <Field label="City" name="city" defaultValue={station?.city} error={errors.city} />
            <Field label="Code" name="code" defaultValue={station?.code} error={errors.code} autoCapitalize="characters" />
          </div>
          <Field label="Name of the station" name="name" defaultValue={station?.name} error={errors.name} />
          <Field
            label="Position"
            hint="Latitude and longitude, as web maps show them. Without them, trips from or to this station have no map."
            value={position}
            onChange={(event) => setPosition(event.target.value)}
            placeholder="40.9912, 29.0378"
            error={errors.position ?? errors.latitude ?? errors.longitude}
          />
          {place && <StationMap stations={stations.filter(({ id }) => id !== station?.id)} marked={place} />}
        </>
      )}
    </FormDialog>
  );
}

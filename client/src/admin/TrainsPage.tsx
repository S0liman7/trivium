import { useState } from 'react';
import { TrainSide } from '../booking/TrainStrip';
import { patch, post } from '../lib/api';
import type { SeatClass } from '../lib/api';
import { CLASS_NAME, CLASS_SHORT, count } from '../lib/format';
import { Button, Field, TEXT_BUTTON } from '../ui/controls';
import { TrainName } from '../ui/page';
import { useAdmin } from './api';
import type { AdminCarriage, AdminTrain } from './api';
import { AdminPage, FormDialog, RemoveDialog, RowActions, useChanges, Waiting, wrong } from './parts';

const MOST_CARRIAGES = 12;
const CLASSES = ['FIRST', 'STANDARD'] as const;
const SEATS: Record<SeatClass, number> = { FIRST: 27, STANDARD: 48 };

type Open = {
  train?: AdminTrain;
  window: 'form' | 'remove' | 'carriage' | 'removeCarriage';
  /** Left out for a new one. */
  carriage?: AdminCarriage;
};

export function Component() {
  const { data, error, reload } = useAdmin<{ trains: AdminTrain[] }>('/admin/trains');
  const { open, news, show, close, saved } = useChanges<Open>(reload);

  return (
    <AdminPage title="Trains" note="Choose a carriage to change it or to take it away." news={news} controls={<Button look="main" onClick={() => show({ window: 'form' })}>Add a train</Button>}>
      {!data && <Waiting error={error} />}
      {data && (
        <ul className="border-t-4 border-ink">
          {data.trains.map((train) => (
            <li key={train.id} className="border-b-2 border-paving pt-4 pb-6">
              <div className="flex flex-wrap items-center justify-between gap-x-6">
                <div className="min-w-0">
                  <h2 className="font-sign text-3xl leading-tight font-semibold">
                    <TrainName train={train} />
                  </h2>
                  <p className="text-lg">
                    {count(train.carriages.length, 'carriage')}, {count(train.carriages.reduce((sum, { seats }) => sum + seats, 0), 'seat')}
                  </p>
                </div>
                <RowActions name={train.code} onChange={() => show({ window: 'form', train })} onRemove={() => show({ window: 'remove', train })} />
              </div>
              <div className="mt-3 grid grid-cols-1 items-end gap-x-6 gap-y-2 lg:grid-cols-[minmax(0,1fr)_auto]">
                <TrainSide label={`Carriages of ${train.code}`}>
                  {train.carriages.map((carriage) => (
                    <button
                      key={carriage.id}
                      type="button"
                      data-class={carriage.seatClass}
                      onClick={() => show({ window: 'carriage', train, carriage })}
                      className="train-carriage"
                    >
                      <span aria-hidden="true" className="train-windows" />
                      <span className="font-sign text-2xl leading-none font-semibold">
                        <span className="sr-only">Change carriage </span>
                        {carriage.number}
                      </span>
                      <span className="text-[clamp(0.7rem,3.6vw,0.8125rem)] leading-tight whitespace-nowrap sm:text-base">
                        {CLASS_SHORT[carriage.seatClass]}
                        <br />
                        {carriage.seats} seats
                      </span>
                    </button>
                  ))}
                </TrainSide>
                {train.carriages.length < MOST_CARRIAGES && (
                  <button type="button" onClick={() => show({ window: 'carriage', train })} className={TEXT_BUTTON}>
                    <span>
                      Add a carriage<span className="sr-only"> to {train.code}</span>
                    </span>
                  </button>
                )}
              </div>
            </li>
          ))}
          {data.trains.length === 0 && <li className="py-4 text-lg">There are no trains yet.</li>}
        </ul>
      )}
      {open?.window === 'form' && <TrainForm train={open.train} onClose={close} onSaved={saved} />}
      {open?.window === 'remove' && open.train && (
        <RemoveDialog what={`${open.train.code} ${open.train.name}`} url={`/admin/trains/${open.train.id}`} onClose={close} onRemoved={saved}>
          This works only while the train has no trips, past ones included.
        </RemoveDialog>
      )}
      {open?.window === 'carriage' && open.train && (
        <CarriageForm
          train={open.train}
          carriage={open.carriage}
          onRemove={() => show({ ...open, window: 'removeCarriage' })}
          onClose={close}
          onSaved={saved}
        />
      )}
      {open?.window === 'removeCarriage' && open.train && open.carriage && (
        <RemoveDialog
          what={`carriage ${open.carriage.number} of ${open.train.code}`}
          url={`/admin/carriages/${open.carriage.id}`}
          onClose={close}
          onRemoved={saved}
        >
          Its {open.carriage.seats} seats can’t be booked any more, on any trip of this train.
        </RemoveDialog>
      )}
    </AdminPage>
  );
}

type FormProps = { train: AdminTrain | undefined; onClose: () => void; onSaved: (news: string) => Promise<void> };

function TrainForm({ train, onClose, onSaved }: FormProps) {
  async function save(typed: (name: string) => string) {
    const body = { code: typed('code'), name: typed('name') };
    if (train) {
      await patch(`/admin/trains/${train.id}`, body);
    } else {
      const carriages = CLASSES.flatMap((seatClass) => Array<SeatClass>(Math.min(99, Number(typed(seatClass)) || 0)).fill(seatClass));
      if (carriages.length < 1 || carriages.length > MOST_CARRIAGES) throw wrong('carriages', `A train has 1 to ${MOST_CARRIAGES} carriages.`);
      await post('/admin/trains', { ...body, carriages });
    }
    await onSaved(`Saved: ${body.code} ${body.name}.`);
  }

  return (
    <FormDialog title={train ? `Change ${train.code}` : 'Add a train'} action="Save" save={save} onClose={onClose}>
      {(errors) => (
        <>
          <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-start gap-4">
            <Field label="Code" name="code" defaultValue={train?.code} placeholder="TR-05" error={errors.code} />
            <Field label="Name" name="name" defaultValue={train?.name} error={errors.name} />
          </div>
          {!train && (
            <fieldset>
              <legend className="font-medium">Carriages, the first class at the front</legend>
              <div className="mt-1 grid grid-cols-2 items-start gap-4">
                <Field label="First class" name="FIRST" inputMode="numeric" defaultValue={1} error={errors.carriages} />
                <Field label="Standard class" name="STANDARD" inputMode="numeric" defaultValue={3} />
              </div>
            </fieldset>
          )}
        </>
      )}
    </FormDialog>
  );
}

type CarriageProps = FormProps & { train: AdminTrain; carriage: AdminCarriage | undefined; onRemove: () => void };

function CarriageForm({ train, carriage, onRemove, onClose, onSaved }: CarriageProps) {
  const [seatClass, setSeatClass] = useState<SeatClass>(carriage?.seatClass ?? 'STANDARD');
  const number = carriage?.number ?? train.carriages.length + 1;
  const canGo = carriage && train.carriages.length > 1 && number === train.carriages.length;

  async function save() {
    await (carriage ? patch(`/admin/carriages/${carriage.id}`, { seatClass }) : post(`/admin/trains/${train.id}/carriages`, { seatClass }));
    await onSaved(`Saved: carriage ${number} of ${train.code}, ${CLASS_NAME[seatClass].toLowerCase()}.`);
  }

  return (
    <FormDialog
      title={
        <>
          {carriage ? `Carriage ${number} of` : 'Add a carriage to'} <span className="whitespace-nowrap">{train.code}</span>
        </>
      }
      action="Save"
      save={save}
      onClose={onClose}
    >
      {() => (
        <>
          <fieldset className="grid gap-3">
            <legend className="mb-1.5 font-medium">Class</legend>
            {CLASSES.map((name) => (
              <label
                key={name}
                className="flex min-h-14 cursor-pointer items-center gap-3 rounded-sm border-2 border-l-[10px] border-steel px-4 text-lg has-checked:border-ink has-checked:border-l-safety has-checked:bg-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
              >
                <input type="radio" name="seatClass" value={name} checked={seatClass === name} onChange={() => setSeatClass(name)} className="size-5 accent-ink" />
                <span>
                  <strong className="font-semibold">{CLASS_NAME[name]}</strong>, {SEATS[name]} seats
                </span>
              </label>
            ))}
          </fieldset>
          {canGo && (
            <button type="button" onClick={onRemove} className={`${TEXT_BUTTON} text-lg`}>
              Remove this carriage
            </button>
          )}
        </>
      )}
    </FormDialog>
  );
}

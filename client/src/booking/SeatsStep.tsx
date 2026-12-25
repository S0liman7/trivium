import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { LoginDialog } from '../account/LoginDialog';
import type { CarriageOnMap, SeatOnMap } from '../lib/api';
import { CLASS_NAME, count, money, POSITION_NAME, seatList, showDate } from '../lib/format';
import { useView3D } from '../lib/view3d';
import { Button, Notice, TEXT_BUTTON } from '../ui/controls';
import { City, Loading, PageHeading, TrainName } from '../ui/page';
import { ViewSwitch } from '../ui/ViewSwitch';
import { useFlow } from './flow';
import type { Flow } from './flow';
import { HoldTimer } from './HoldTimer';
import { SeatFace, SeatPlan, STATE_NAME } from './SeatPlan';
import { stepAddress } from './steps';
import { Summary } from './Summary';
import { TrainStage } from './TrainStage';
import { TrainStrip } from './TrainStrip';
import { useSeatPicker } from './useSeatPicker';
import type { SeatPicker } from './useSeatPicker';

export function SeatsStep() {
  const [params] = useSearchParams();
  const { journey } = useFlow();
  const leg = journey.tripIds.length > 1 && params.get('leg') === 'back' ? 1 : 0;
  return <Seats key={leg} leg={leg} />;
}

function Seats({ leg: legIndex }: { leg: number }) {
  const flow = useFlow();
  const [params] = useSearchParams();
  const picker = useSeatPicker(legIndex);
  const { map, stateOf } = picker;
  const { seats, extra, trip } = flow.legs[legIndex]!;
  const isReturn = flow.legs.length > 1;

  const { view, canChoose, isBroken, choose: chooseView, giveUp } = useView3D('seat');
  /** The carriage in view. Number null is the whole train, which only the 3D view can show. */
  const [place, setPlace] = useState<{ number: number | null; walked: boolean } | null>(null);
  /** Only the number: the seat itself changes when somebody takes it. */
  const [pointedId, setPointedId] = useState<string | null>(null);
  const setPointed = useCallback((seat: SeatOnMap | null) => setPointedId(seat?.id ?? null), []);
  const [pointedCarriage, setPointedCarriage] = useState<number | null>(null);
  const [lastChosen, setLastChosen] = useState<string | null>(null);
  /** In the 3D view: looking around from this seat. */
  const [seenFrom, setSeenFrom] = useState<string | null>(null);

  const carriages = map.data?.carriages ?? [];
  const free = (carriage: CarriageOnMap) => carriage.seats.filter((seat) => stateOf(seat) === 'available').length;
  const isMine = (seat: SeatOnMap) => stateOf(seat) === 'selected';
  const mine = carriages.find((one) => one.seats.some(isMine));
  const carriage =
    carriages.find((one) => one.number === place?.number) ??
    // The 3D view starts with the whole train, unless there is a seat to come back to.
    (view === '3d' ? (place ? null : (mine ?? null)) : firstCarriage(carriages, seats, params.get('class'), flow.journey.passengers, free));

  const pointed = carriage?.seats.find((seat) => seat.id === pointedId) ?? null;

  function goTo(number: number | null, walked = false) {
    setPlace({ number, walked });
    setSeenFrom(null);
    setPointed(null);
  }
  function walk(step: -1 | 1) {
    const index = carriages.findIndex((one) => one.number === carriage?.number);
    const next = carriages[index + step];
    if (next) goTo(next.number, true);
  }
  function choose(seat: SeatOnMap) {
    setLastChosen(seat.id);
    picker.choose(seat);
  }
  const ownSeats = carriage?.seats.filter(isMine) ?? [];

  const heading = !isReturn ? 'Choose your seat' : legIndex === 0 ? 'Choose your seat there' : 'Choose your seat back';
  const journeyTrip = trip ?? map.data?.trip ?? null;
  const ownerOf = (seat: SeatOnMap) => (seats.length > 1 && seats.includes(seat.id) ? seats.indexOf(seat.id) + 1 : null);

  const lookedAt = carriages.find((one) => one.number === pointedCarriage) ?? carriage ?? null;
  const plan = carriage && (
    <SeatPlan carriage={carriage} stateOf={stateOf} ownerOf={ownerOf} onChoose={choose} onPoint={setPointed} onWalk={walk} takeFocus={place?.walked ?? false} lying={view === '3d' ? true : undefined} />
  );

  return (
    <>
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
          <PageHeading title={seats.length > 1 ? heading.replace('seat', 'seats') : heading} />
          {canChoose && (
            <ViewSwitch legend="How to choose a seat" names={{ '3d': '3D train', flat: 'Seat map' }} view={view} onChoose={chooseView} className="order-1 sm:order-none" />
          )}
          {journeyTrip && (
            <p className="basis-full sm:text-lg">
              <City>{journeyTrip.from.city}</City> to <City>{journeyTrip.to.city}</City>, {showDate(journeyTrip.departure.date)}, {journeyTrip.departure.time}{' '}
              to {journeyTrip.arrival.time}
              {journeyTrip.dayOffset > 0 && <strong className="font-semibold"> +{count(journeyTrip.dayOffset, 'day')}</strong>}, <TrainName train={journeyTrip.train} />
            </p>
          )}
        </header>

        {extra.length > 0 && (
          <Notice
            action={
              <Button onClick={() => extra.forEach((seat) => picker.release(seat))} className="min-h-11!">
                Let {extra.length === 1 ? 'it' : 'them'} go
              </Button>
            }
          >
            You are also holding {seatList(extra)}, but you are booking for {count(seats.length, 'passenger')}.
          </Notice>
        )}
        {seats.length > 1 && <PassengerTabs picker={picker} seats={seats} />}

        {!map.data ? (
          map.error ? <Notice>{map.error.message}</Notice> : <Loading>Loading the seats…</Loading>
        ) : (
          <div>
            {!canChoose && <p className="mb-4 text-steel">This browser can’t show the 3D train, so here is the seat map. It does the same.</p>}
            {isBroken && <p className="mb-4 font-medium">The 3D train could not be shown. Here is the seat map instead.</p>}
            {/* In 3D the seat under the mouse has its label in the picture. */}
            {view === '3d' && <SeatDetails seat={null} carriage={lookedAt} picker={picker} />}
            {/* The tabs come first for the keyboard. In 3D they stand under the picture, like a small copy of it. */}
            <div className={`flex gap-5 ${view === '3d' ? 'mt-2 flex-col-reverse' : 'flex-col'}`}>
              <TrainStrip
                carriages={carriages}
                free={free}
                hasMine={(one) => one.seats.some(isMine)}
                chosen={carriage?.number ?? null}
                onChoose={(number) => goTo(number)}
                pointed={pointedCarriage}
                onPoint={setPointedCarriage}
              />
              <div
                role="tabpanel"
                id="carriage-panel"
                aria-labelledby={carriage ? `carriage-tab-${carriage.number}` : undefined}
                aria-label={carriage ? undefined : 'Whole train'}
                className="min-w-0"
              >
                {view === 'flat' ? (
                  plan
                ) : (
                  <TrainStage
                    trip={journeyTrip}
                    carriages={carriages}
                    stateOf={stateOf}
                    stateName={STATE_NAME}
                    ownerOf={ownerOf}
                    opened={carriage?.number ?? null}
                    onOpen={(number) => {
                      // The button that was pressed is about to go away.
                      if (number === null) document.getElementById(`carriage-tab-${carriage?.number}`)?.focus({ preventScroll: true });
                      goTo(number);
                    }}
                    seenFrom={carriage?.seats.find((seat) => seat.id === seenFrom) ?? null}
                    onSeeFrom={(seat) => {
                      setSeenFrom(seat?.id ?? null);
                      setPointed(null);
                    }}
                    viewSeat={ownSeats.find((seat) => seat.id === lastChosen) ?? ownSeats[0] ?? null}
                    pointed={pointed}
                    onPoint={setPointed}
                    pointedCarriage={pointedCarriage}
                    onPointCarriage={setPointedCarriage}
                    onChoose={choose}
                    onBroken={giveUp}
                  >
                    {plan}
                  </TrainStage>
                )}
              </div>
            </div>
            {view === 'flat' && <SeatDetails seat={pointed} carriage={lookedAt} picker={picker} className="mt-3" />}
            <Legend />
            {map.error && <p className="mt-3 text-steel">The seats can’t be refreshed right now. Trying again…</p>}
          </div>
        )}
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-6 space-y-4">
          <Summary>
            <Continue flow={flow} legIndex={legIndex} className="w-full" />
          </Summary>
          <SeatNews flow={flow} />
        </div>
      </aside>
      <div className="fixed inset-x-0 bottom-0 z-10 lg:hidden">
        <div className="mx-auto max-w-2xl px-3 pb-3 empty:hidden">
          <SeatNews flow={flow} />
        </div>
        <PhoneBar flow={flow} legIndex={legIndex} />
      </div>

      {picker.wantsLogin && (
        <LoginDialog reason={`choose seat ${picker.wantsLogin}`} onClose={picker.closeLogin} onDone={picker.afterLogin} />
      )}
    </>
  );
}

/** Opens where the passenger already has a seat, else in the class they filtered on, else where there is room. */
function firstCarriage(carriages: CarriageOnMap[], seats: (string | null)[], wantedClass: string | null, passengers: number, free: (carriage: CarriageOnMap) => number) {
  return (
    carriages.find((one) => one.seats.some((seat) => seats.includes(seat.id))) ??
    carriages.find((one) => one.seatClass === (wantedClass === 'FIRST' ? 'FIRST' : 'STANDARD') && free(one) >= passengers) ??
    carriages.find((one) => free(one) > 0) ??
    carriages[0]
  );
}

/** Who gets the next seat. Choosing a passenger who has a seat moves them to another one. */
function PassengerTabs({ picker, seats }: { picker: SeatPicker; seats: (string | null)[] }) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Choose a seat for</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] gap-2">
        {seats.map((seat, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={picker.passenger === i}
            onClick={() => picker.setPassenger(i)}
            className="min-h-14 cursor-pointer rounded-sm border-2 border-ink px-1.5 text-left leading-tight whitespace-nowrap hover:bg-paving sm:px-2.5 aria-pressed:bg-ink aria-pressed:text-enamel"
          >
            Passenger {i + 1}
            <strong className="block font-semibold">{seat ?? 'No seat yet'}</strong>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Tells what is under the mouse or the keyboard focus. */
function SeatDetails({ seat, carriage, picker, className = '' }: { seat: SeatOnMap | null; carriage: CarriageOnMap | null; picker: SeatPicker; className?: string }) {
  return (
    <p aria-hidden="true" className={`min-h-8 sm:text-lg ${className}`}>
      {!carriage ? (
        'Choose a carriage to look inside.'
      ) : seat ? (
        <>
          <strong className="font-sign text-2xl font-semibold">{seat.id}</strong> {POSITION_NAME[seat.position]} seat, {CLASS_NAME[carriage.seatClass].toLowerCase()},{' '}
          {money(carriage.priceKurus)}, <strong className="font-semibold">{STATE_NAME[picker.stateOf(seat)]}</strong>
        </>
      ) : (
        <>
          Carriage {carriage.number}: {CLASS_NAME[carriage.seatClass].toLowerCase()}, <strong className="font-semibold">{money(carriage.priceKurus)}</strong> per seat
        </>
      )}
    </p>
  );
}

function Legend() {
  const names = { available: 'Available', selected: 'Your seat', held: 'On hold', booked: 'Booked' } as const;
  return (
    <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2" aria-label="What the seat colours mean">
      {(['available', 'selected', 'held', 'booked'] as const).map((state) => (
        <li key={state} className="flex items-center gap-2.5">
          <span aria-hidden="true" data-state={state} className="seat seat-sample">
            <SeatFace label="" state={state} />
          </span>
          {names[state]}
        </li>
      ))}
    </ul>
  );
}

/** What happened to a seat. Always in view, and it does not move or cover the seats people click next. */
function SeatNews({ flow }: { flow: Flow }) {
  if (!flow.notice) return null;
  return (
    <Notice
      action={
        <button type="button" className={TEXT_BUTTON} onClick={() => flow.setNotice(null)}>
          OK
        </button>
      }
    >
      {flow.notice}
    </Notice>
  );
}

function Continue({ flow, legIndex, className = '' }: { flow: Flow; legIndex: number; className?: string }) {
  const navigate = useNavigate();
  const { seats, extra, complete } = flow.legs[legIndex]!;
  const missing = seats.filter((seat) => seat === null).length;
  const hasNextLeg = legIndex + 1 < flow.legs.length;
  const label = missing > 0 ? `Choose ${count(missing, seats.length > missing ? 'more seat' : 'seat')}` : extra.length > 0 ? 'Too many seats' : hasNextLeg ? 'Next: seats back' : 'Next: passengers';
  return (
    <Button
      look="main"
      disabled={!complete}
      onClick={() => {
        flow.setNotice(null);
        navigate(hasNextLeg ? stepAddress(flow.journey, 'seats', 1) : stepAddress(flow.journey, 'passengers'));
      }}
      className={className}
    >
      {label}
    </Button>
  );
}

/** On a phone, the seats, the price and the next step stay at the bottom of the screen. */
function PhoneBar({ flow, legIndex }: { flow: Flow; legIndex: number }) {
  const { seats } = flow.legs[legIndex]!;
  const chosen = seats.filter((seat) => seat !== null);
  const text = seats.length > 1 ? `${chosen.length} of ${seats.length} seats` : chosen[0] ? seatList(chosen, 'Seat') : 'No seat yet';
  return (
    <div className="on-board border-t-4 border-safety bg-board px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-lamp">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{text}</p>
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-sign text-2xl leading-tight font-semibold">{money(flow.holds.data?.totalKurus ?? 0)}</span>
            <HoldTimer className="[&_.hold-timer]:text-lg" />
          </div>
        </div>
        <Continue flow={flow} legIndex={legIndex} className="shrink-0 px-4" />
      </div>
    </div>
  );
}

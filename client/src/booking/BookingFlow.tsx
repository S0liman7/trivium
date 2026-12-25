import { useMemo } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { useAccount } from '../account/account';
import { readId, readPassengers } from '../search/search-url';
import { ButtonLink, Notice } from '../ui/controls';
import { Loading, PageHeading } from '../ui/page';
import { FlowProvider, useFlow, useNewFlow } from './flow';
import type { Journey } from './flow';
import { PassengersStep } from './PassengersStep';
import { PaymentStep } from './PaymentStep';
import { SeatsStep } from './SeatsStep';
import { stepAddress } from './steps';

/** Everything between choosing a train and getting the ticket: /book/seats, /passengers, /payment. */
export function Component() {
  const [params] = useSearchParams();
  const out = readId(params, 'out');
  const back = readId(params, 'back');
  const passengers = readPassengers(params);
  const journey = useMemo(() => (out ? { tripIds: back ? [out, back] : [out], passengers } : null), [out, back, passengers]);
  if (!journey) return <Navigate to="/search" replace />;
  return <Booking key={journey.tripIds.join('.')} journey={journey} />;
}

function Booking({ journey }: { journey: Journey }) {
  const flow = useNewFlow(journey);
  const { tripError } = flow;
  const departed = flow.legs.some((leg) => leg.trip?.departed);

  if (departed || (tripError && !tripError.isConnectionProblem)) {
    return (
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-16 sm:px-8">
        <PageHeading title={departed ? 'This train has already left' : 'We could not find this train'} />
        <ButtonLink look="main" to="/search" className="mt-6">
          Search for another train
        </ButtonLink>
      </main>
    );
  }
  return (
    <FlowProvider value={flow}>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-3 pb-40 sm:px-8 sm:pt-6 lg:pb-16">
        <LineMap />
        <div className="mt-3 grid grid-cols-1 items-start gap-x-10 gap-y-9 sm:mt-9 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
          <Step />
        </div>
      </main>
    </FlowProvider>
  );
}

function Step() {
  const { step } = useParams();
  const { user, problem } = useAccount();
  const { journey, legs, holds, complete } = useFlow();
  const location = useLocation();

  if (step === 'seats') return <SeatsStep />;
  if (step !== 'passengers' && step !== 'payment') return <Navigate to={stepAddress(journey, 'seats')} replace />;
  if (user === null) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  if (!holds.data) {
    const error = holds.error ?? problem;
    return error ? <Notice>{error.message}</Notice> : <Loading />;
  }
  if (!complete) return <Navigate to={stepAddress(journey, 'seats', legs.findIndex((leg) => !leg.complete))} replace />;
  return step === 'passengers' ? <PassengersStep /> : <PaymentStep />;
}

/** Where you are in the booking, drawn as the line map above a carriage door. */
function LineMap() {
  const { step } = useParams();
  const [params] = useSearchParams();
  const { journey } = useFlow();
  const isReturn = journey.tripIds.length > 1;
  const stops = [
    { name: isReturn ? 'Seats there' : 'Seats', short: isReturn ? 'There' : 'Seats', to: stepAddress(journey, 'seats') },
    ...(isReturn ? [{ name: 'Seats back', short: 'Back', to: stepAddress(journey, 'seats', 1) }] : []),
    { name: 'Passengers', short: 'Passengers', to: stepAddress(journey, 'passengers') },
    { name: 'Payment', short: 'Payment', to: null },
    { name: 'Ticket', short: 'Ticket', to: null },
  ];
  const afterSeats = isReturn ? 2 : 1;
  const here = step === 'payment' ? afterSeats + 1 : step === 'passengers' ? afterSeats : isReturn && params.get('leg') === 'back' ? 1 : 0;

  return (
    <nav aria-label="Steps of the booking">
      <ol className="line-map">
        {stops.map(({ name, short, to }, i) => {
          const label = (
            <>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{name}</span>
            </>
          );
          return (
            <li key={name} data-state={i < here ? 'passed' : i === here ? 'here' : 'ahead'} aria-current={i === here ? 'step' : undefined}>
              {to && i < here ? (
                <Link to={to} className="line-stop underline decoration-2 underline-offset-4">
                  {label}
                </Link>
              ) : (
                <span className="line-stop">{label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

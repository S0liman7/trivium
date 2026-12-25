import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAccount } from '../account/account';
import { post, toApiError } from '../lib/api';
import type { ApiError, Booking, Person } from '../lib/api';
import { money } from '../lib/format';
import { Button, Notice } from '../ui/controls';
import { PageHeading } from '../ui/page';
import { checkDetails } from './details';
import type { Contact } from './details';
import { useFlow } from './flow';
import { TimeLeft } from './HoldTimer';
import { stepAddress } from './steps';
import { forgetBooking, paymentId, useStored } from './stored';
import { Summary } from './Summary';

const OUTCOMES = [
  { value: 'approve', title: 'The payment goes through', text: 'You get your tickets right away.' },
  { value: 'decline', title: 'The payment is declined', text: 'To see what happens then. Your seats stay on hold.' },
] as const;

export function PaymentStep() {
  const navigate = useNavigate();
  const { journey, legs, holds, changing, setNotice, replaceSeat } = useFlow();
  const { sessionEnded } = useAccount();
  const [people] = useStored<Person[]>('people', []);
  const [contact] = useStored<Contact>('contact', { email: '', phone: '' });
  const [simulate, setSimulate] = useState<'approve' | 'decline'>('approve');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const passengers = Array.from({ length: journey.passengers }, (_, i) => people[i] ?? { firstName: '', lastName: '' });
  if (Object.keys(checkDetails(passengers, contact)).length > 0) {
    return <Navigate to={stepAddress(journey, 'passengers')} replace />;
  }

  async function pay() {
    setBusy(true);
    setError(null);
    const seats = legs.map((leg) => ({ tripId: leg.tripId, seatIds: leg.seats }));
    try {
      const { booking } = await post<{ booking: Booking }>('/bookings', {
        legs: seats,
        passengers,
        contact: { email: contact.email, phone: contact.phone.trim() || undefined },
        payment: { simulate },
        requestId: paymentId(JSON.stringify(seats)),
      });
      forgetBooking();
      navigate(`/bookings/${booking.reference}`, { replace: true, state: { justBooked: true } });
    } catch (problem) {
      const failure = toApiError(problem);
      setBusy(false);
      if (failure.code === 'LOGIN_REQUIRED') return sessionEnded();
      if (Object.keys(failure.fields).length > 0) {
        return navigate(stepAddress(journey, 'passengers'), { state: { fields: failure.fields } });
      }
      if (failure.code === 'SEAT_TAKEN' || failure.code === 'HOLD_EXPIRED') {
        // Back to the seat map, with the reason. The seats that were not lost are still on hold.
        setNotice(failure.message);
        for (const { tripId, seatId } of failure.seats) {
          replaceSeat(legs.findIndex((leg) => leg.tripId === tripId), seatId, null);
        }
        return void holds.reload();
      }
      setError(failure);
    }
  }

  const total = money(holds.data?.totalKurus ?? 0);
  return (
    <>
      <div className="min-w-0">
        <PageHeading title="Payment" />
        <TimeLeft />
        <p className="mt-5 max-w-prose text-lg">
          This is a practice payment. No card is needed, no card details are stored, and no money moves. Choose how it should end:
        </p>
        <fieldset disabled={busy} className="mt-4 grid gap-3">
          <legend className="sr-only">How should the practice payment end?</legend>
          {OUTCOMES.map(({ value, title, text }) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3.5 rounded-sm border-2 border-steel/50 bg-white p-4 has-checked:border-ink has-checked:shadow-[inset_8px_0_0_var(--color-safety)] has-checked:pl-6 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="simulate"
                value={value}
                checked={simulate === value}
                onChange={() => setSimulate(value)}
                className="mt-1 size-5 shrink-0 accent-ink outline-none"
              />
              <span>
                <strong className="block text-lg font-semibold">{title}</strong>
                {text}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-6 space-y-5">
          {error && (
            <Notice>
              {error.isConnectionProblem
                ? 'We could not confirm the payment. Press Pay again: you will not be booked twice.'
                : error.message}
            </Notice>
          )}
          <Button look="main" waiting={busy || changing} onClick={pay} className="min-h-14 w-full text-xl sm:w-auto sm:px-12">
            {busy ? 'Paying…' : changing ? 'One moment…' : `Pay ${total}`}
          </Button>
        </div>
      </div>
      <aside>
        <div className="sticky top-6">
          <Summary names={passengers.map((person) => person.firstName.trim())} />
        </div>
      </aside>
    </>
  );
}

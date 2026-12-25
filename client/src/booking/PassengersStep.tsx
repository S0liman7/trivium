import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAccount } from '../account/account';
import type { Person } from '../lib/api';
import { Button, Field } from '../ui/controls';
import { PageHeading } from '../ui/page';
import { checkDetails, splitName } from './details';
import type { Contact } from './details';
import { useFlow } from './flow';
import { TimeLeft } from './HoldTimer';
import { stepAddress } from './steps';
import { useStored } from './stored';
import { Summary } from './Summary';

/** Never broken at the hyphen. */
const SeatId = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap">{children}</span>;

const NOBODY: Person = { firstName: '', lastName: '' };

export function PassengersStep() {
  const navigate = useNavigate();
  const { journey, legs } = useFlow();
  const { user } = useAccount();
  // The first passenger is usually the person with the account.
  const [stored, setPeople] = useStored<Person[]>('people', [splitName(user?.name ?? '')]);
  const [contact, setContact] = useStored<Contact>('contact', { email: user?.email ?? '', phone: '' });
  const people = Array.from({ length: journey.passengers }, (_, i) => stored[i] ?? NOBODY);

  // The server may have sent us back from the payment with something to correct.
  const fromServer = (useLocation().state as { fields?: Record<string, string> } | null)?.fields;
  const [errors, setErrors] = useState<Record<string, string>>(fromServer ?? {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const changePerson = (index: number, part: Partial<Person>) =>
    setPeople(people.map((person, i) => (i === index ? { ...person, ...part } : person)));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = checkDetails(people, contact);
    setErrors(found);
    if (Object.keys(found).length === 0) navigate(stepAddress(journey, 'payment'));
  }

  return (
    <>
      <div className="min-w-0">
        <PageHeading title={people.length > 1 ? 'Who is travelling?' : 'Passenger details'} />
        <TimeLeft />
        <form ref={form} onSubmit={submit} noValidate className="mt-7 space-y-8">
          {people.map((person, i) => {
            const [there, back] = legs.map((leg) => leg.seats[i]);
            return (
              <fieldset key={i}>
                <legend className="mb-3 font-sign text-2xl font-semibold">
                  {people.length > 1 ? `Passenger ${i + 1}` : 'Passenger'}, seat <SeatId>{there}</SeatId>
                  {back && (
                    <>
                      {' '}
                      there and <SeatId>{back}</SeatId> back
                    </>
                  )}
                </legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="First name"
                    autoComplete={i === 0 ? 'given-name' : 'off'}
                    value={person.firstName}
                    onChange={(event) => changePerson(i, { firstName: event.target.value })}
                    error={errors[`passengers.${i}.firstName`]}
                  />
                  <Field
                    label="Last name"
                    autoComplete={i === 0 ? 'family-name' : 'off'}
                    value={person.lastName}
                    onChange={(event) => changePerson(i, { lastName: event.target.value })}
                    error={errors[`passengers.${i}.lastName`]}
                  />
                </div>
              </fieldset>
            );
          })}
          <fieldset>
            <legend className="mb-3 font-sign text-2xl font-semibold">Contact</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={contact.email}
                onChange={(event) => setContact({ ...contact, email: event.target.value })}
                error={errors['contact.email']}
              />
              <Field
                label="Phone (optional)"
                type="tel"
                autoComplete="tel"
                value={contact.phone}
                onChange={(event) => setContact({ ...contact, phone: event.target.value })}
                error={errors['contact.phone']}
              />
            </div>
          </fieldset>
          <Button type="submit" look="main" className="w-full sm:w-auto sm:px-10">
            Next: payment
          </Button>
        </form>
      </div>
      <aside>
        <div className="sticky top-6">
          <Summary names={people.map((person, i) => person.firstName.trim() || `Passenger ${i + 1}`)} />
        </div>
      </aside>
    </>
  );
}

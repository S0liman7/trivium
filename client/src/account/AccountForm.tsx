import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { toApiError } from '../lib/api';
import type { ApiError } from '../lib/api';
import { Button, Field, Notice, TEXT_BUTTON } from '../ui/controls';
import { useAccount } from './account';

type Mode = 'login' | 'register';

/** Log in or create an account, on its own page or in a window over the seat map. */
export function AccountForm({ mode, onMode, onDone }: { mode: Mode; onMode: (mode: Mode) => void; onDone: () => void }) {
  const account = useAccount();
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const registering = mode === 'register';
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = new FormData(event.currentTarget);
    const text = (name: string) => String(typed.get(name) ?? '');
    setBusy(true);
    setError(null);
    try {
      const credentials = { email: text('email'), password: text('password') };
      await (registering ? account.register({ ...credentials, name: text('name') }) : account.logIn(credentials));
      onDone();
    } catch (problem) {
      setError(toApiError(problem));
      setBusy(false);
    }
  }

  const fields = error?.fields ?? {};
  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-4">
      {error && Object.keys(fields).length === 0 && <Notice>{error.message}</Notice>}
      {registering && <Field label="Your name" name="name" autoComplete="name" error={fields.name} />}
      <Field label="Email" name="email" type="email" autoComplete="email" inputMode="email" error={fields.email} />
      <div>
        <Field
          label="Password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete={registering ? 'new-password' : 'current-password'}
          hint={registering ? 'At least 8 characters.' : undefined}
          error={fields.password}
        />
        <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(event) => setShowPassword(event.target.checked)}
            className="size-5 accent-ink"
          />
          Show password
        </label>
      </div>
      <Button type="submit" look="main" waiting={busy} className="w-full">
        {registering ? 'Create account' : 'Log in'}
      </Button>
      <p>
        {registering ? 'Already have an account?' : 'New here?'}{' '}
        <button
          type="button"
          className={TEXT_BUTTON}
          onClick={() => {
            setError(null);
            onMode(registering ? 'login' : 'register');
          }}
        >
          {registering ? 'Log in' : 'Create an account'}
        </button>
      </p>
    </form>
  );
}

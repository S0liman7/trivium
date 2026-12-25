import type { ComponentProps, ReactNode } from 'react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { WarningIcon } from './icons';

const LOOKS = {
  /** The next step. One per view. */
  main: 'bg-safety text-ink border-safety hover:bg-ink hover:text-enamel hover:border-ink [.on-board_&]:hover:bg-lamp [.on-board_&]:hover:text-ink [.on-board_&]:hover:border-lamp',
  plain: 'border-current bg-transparent hover:bg-ink hover:text-enamel hover:border-ink [.on-board_&]:hover:bg-lamp [.on-board_&]:hover:text-ink [.on-board_&]:hover:border-lamp',
};
const BUTTON =
  'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-sm border-2 px-5 text-lg leading-tight font-semibold text-center disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55';

export type Look = keyof typeof LOOKS;

type ButtonProps = ComponentProps<'button'> & {
  look?: Look;
  /** Busy: clicks do nothing, but unlike with `disabled` the keyboard focus can stay on the button. */
  waiting?: boolean;
};

export function Button({ look = 'plain', waiting = false, className = '', type = 'button', onClick, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      aria-disabled={waiting || undefined}
      onClick={waiting ? (event) => event.preventDefault() : onClick}
      className={`${BUTTON} ${LOOKS[look]} ${className}`}
      {...props}
    />
  );
}

export function ButtonLink({ look = 'plain', className = '', ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={`${BUTTON} ${LOOKS[look]} ${className}`} {...props} />;
}

export const buttonClass = (look: Look) => `${BUTTON} ${LOOKS[look]}`;

/** Looks like text, but is as easy to tap as a button. */
export const TEXT_BUTTON =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-medium underline decoration-2 underline-offset-4 hover:decoration-safety';

type FrameProps = { label: string; error?: string | undefined; hint?: ReactNode; className?: string | undefined };
type BoxProps = { id: string; 'aria-invalid': true | undefined; 'aria-describedby': string | undefined; className: string };

/** The label above a box, and under it the reason when something is wrong. */
function Labelled({ label, error: reason, hint, className = '', children }: FrameProps & { children: (box: BoxProps) => ReactNode }) {
  const id = useId();
  // The reason goes as soon as something else is typed. The next answer can bring it back.
  const [last, setLast] = useState({ reason, isFixed: false });
  if (last.reason !== reason) setLast({ reason, isFixed: false });
  const error = last.isFixed ? undefined : reason;
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className} onChange={() => setLast({ reason, isFixed: true })}>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-steel">
          {hint}
        </p>
      )}
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': described,
        className: 'mt-1.5 block h-12 w-full rounded-sm border-2 border-ink bg-white px-3 text-lg aria-invalid:border-4',
      })}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 font-medium">
          <WarningIcon className="mt-0.5 size-5" />
          {error}
        </p>
      )}
    </div>
  );
}

/** A text box with its label. */
export function Field({ label, error, hint, className, ...props }: FrameProps & Omit<ComponentProps<'input'>, 'className'>) {
  return <Labelled {...{ label, error, hint, className }}>{(box) => <input {...box} {...props} />}</Labelled>;
}

/** A list to choose from, with its label. */
export function SelectField({ label, error, hint, className, ...props }: FrameProps & Omit<ComponentProps<'select'>, 'className'>) {
  return (
    <Labelled {...{ label, error, hint, className }}>
      {(box) => <select {...box} {...props} className={`${box.className} select-arrow cursor-pointer truncate pr-9!`} />}
    </Labelled>
  );
}

/** A platform warning sign: black on yellow. Read out as soon as it appears. */
export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-sm bg-safety px-4 py-3 text-lg text-ink">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2.5 font-medium">
        <WarningIcon className="mt-0.5 size-6" />
        <span>{children}</span>
      </p>
      {action}
    </div>
  );
}

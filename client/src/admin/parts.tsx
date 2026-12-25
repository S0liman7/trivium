import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useAccount } from '../account/account';
import { ApiError, remove, toApiError } from '../lib/api';
import { Button, Notice, TEXT_BUTTON } from '../ui/controls';
import { Dialog } from '../ui/Dialog';
import { Loading, PageHeading } from '../ui/page';

type PageProps = {
  title: string;
  /** One line under the title. */
  note?: ReactNode;
  /** Beside the title: what can be chosen or added. */
  controls?: ReactNode;
  /** What was just saved. */
  news?: string;
  /** Puts the content on the dark board, behind the yellow line. */
  onBoard?: boolean;
  children: ReactNode;
};

const WIDTH = 'mx-auto w-full max-w-6xl px-4 sm:px-8';

export function AdminPage({ title, note, controls, news = '', onBoard = false, children }: PageProps) {
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className={`${WIDTH} pt-7 pb-8 sm:pt-9`}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <PageHeading title={title} />
            {note && <p className="mt-3 text-lg">{note}</p>}
          </div>
          {controls}
        </div>
        {/* Read out as soon as it changes. It is always there, or screen readers would miss the first one. */}
        <p role="status" className={news ? 'mt-5 border-l-[6px] border-safety pl-3 text-lg font-medium' : 'sr-only'}>
          {news}
        </p>
      </div>
      {onBoard && <div className="platform-edge" aria-hidden="true" />}
      <div className={`flex-1 ${onBoard ? 'on-board bg-board text-lamp' : ''}`}>
        <div className={`${WIDTH} pb-16 ${onBoard ? 'pt-8 sm:pt-10' : ''}`}>{children}</div>
      </div>
    </main>
  );
}

/** While a list is not there yet: that it is coming, or why it is not. */
export const Waiting = ({ error }: { error: ApiError | null }) => (error ? <Notice>{error.message}</Notice> : <Loading />);

/** Which window is open on a page, and what was just saved. */
export function useChanges<T>(reload: () => Promise<unknown>) {
  const [open, setOpen] = useState<T | null>(null);
  const [news, setNews] = useState('');
  return {
    open,
    news,
    show: (what: T) => {
      setNews('');
      setOpen(what);
    },
    close: () => setOpen(null),
    /** Closes the window as soon as the list is up to date. */
    saved: async (text: string) => {
      await reload();
      setOpen(null);
      setNews(text);
    },
  };
}

/** At the end of a row. `name` tells screen readers which row it is. */
export const RowActions = ({ name, onChange, onRemove }: { name: string; onChange: () => void; onRemove: () => void }) => (
  <div className="flex gap-x-5">
    {([['Change', onChange], ['Remove', onRemove]] as const).map(([action, onClick]) => (
      <button key={action} type="button" onClick={onClick} className={TEXT_BUTTON}>
        <span>
          {action}
          <span className="sr-only"> {name}</span>
        </span>
      </button>
    ))}
  </div>
);

/** Something typed that can't even be sent. It is shown like the answers of the server, next to its field. */
export const wrong = (field: string, message: string) => new ApiError(400, 'INVALID_INPUT', message, { fields: { [field]: message } });

type FormProps = {
  title: ReactNode;
  /** What the button does. */
  action: string;
  /** Gets what was typed, by the name of the field. The window stays open when it fails. */
  save: (typed: (name: string) => string) => Promise<void>;
  onClose: () => void;
  /** Gets what is wrong, by the name of the field. */
  children: (errors: Record<string, string>) => ReactNode;
};

/** A window with a form, for adding, changing and removing. */
export function FormDialog({ title, action, save, onClose, children }: FormProps) {
  const { sessionEnded } = useAccount();
  const [error, setError] = useState<ApiError | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    const typed = new FormData(event.currentTarget);
    setIsBusy(true);
    setError(null);
    try {
      await save((name) => String(typed.get(name) ?? '').trim());
    } catch (problem) {
      const reason = toApiError(problem);
      if (reason.status === 401) sessionEnded();
      setError(reason);
      setIsBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <form ref={form} onSubmit={submit} noValidate className="space-y-4">
        {children(error?.fields ?? {})}
        {error && Object.keys(error.fields).length === 0 && <Notice>{error.message}</Notice>}
        <Button type="submit" look="main" waiting={isBusy} className="w-full">
          {action}
        </Button>
      </form>
    </Dialog>
  );
}

type RemoveProps = {
  /** "Konya" or "the 06:00 train", for the question and for the news. */
  what: string;
  url: string;
  onClose: () => void;
  onRemoved: (news: string) => Promise<void>;
  children: ReactNode;
};

/** Asks once more. When something still needs it, the server says no and why. */
export const RemoveDialog = ({ what, url, onClose, onRemoved, children }: RemoveProps) => (
  <FormDialog
    title={`Remove ${what}?`}
    action="Remove"
    save={async () => {
      await remove(url);
      await onRemoved(`Removed: ${what}.`);
    }}
    onClose={onClose}
  >
    {() => <p className="text-lg">{children}</p>}
  </FormDialog>
);

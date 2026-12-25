import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useNavigationType } from 'react-router';
import { ArrowIcon } from './icons';

/** Names the browser tab. */
function useTitle(title: string) {
  useEffect(() => {
    document.title = title === 'Trivium' ? title : `${title} · Trivium`;
  }, [title]);
}

/**
 * The main heading. After moving to another page it takes the focus, so a screen reader reads out
 * the new page and Tab continues from its top.
 */
export function PageHeading({ title, children, className = '' }: { title: string; children?: ReactNode; className?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const cameFromAnotherPage = useNavigationType() !== 'POP';
  const focusFirst = useRef(cameFromAnotherPage);
  useTitle(title);
  useEffect(() => {
    if (focusFirst.current) heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1} className={`font-sign text-4xl leading-none font-semibold outline-none sm:text-5xl ${className}`}>
      {children ?? title}
    </h1>
  );
}

/** "Istanbul → Ankara" as the heading of a page. */
export const RouteHeading = ({ from, to }: { from: string; to: string }) => (
  <PageHeading title={`${from} to ${to}`} className="flex flex-wrap items-center gap-x-4 sm:text-6xl!">
    <City>{from}</City>
    <ArrowIcon className="size-8 sm:size-11" />
    <span className="sr-only">to</span>
    <City>{to}</City>
  </PageHeading>
);

/** Turkish capitals need the dotted İ, so station names are marked as Turkish. Very long ones break. */
export const City = ({ children }: { children: string }) => (
  <span lang="tr" className="wrap-anywhere">
    {children}
  </span>
);

/** "TR-02 Anadolu", never broken at the hyphen. */
export const TrainName = ({ train }: { train: { code: string; name: string } }) => (
  <>
    <span className="whitespace-nowrap">{train.code}</span> <span className="wrap-anywhere">{train.name}</span>
  </>
);

export const Loading = ({ children = 'Loading…' }: { children?: ReactNode }) => (
  <p role="status" className="py-10 text-lg text-steel [.on-board_&]:text-white/70">
    {children}
  </p>
);

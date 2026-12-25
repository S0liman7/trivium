import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CrossIcon } from './icons';

/** A window on top of the page. Escape, the cross and a click beside it all close it. */
export function Dialog({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBeside = useRef(false);
  useEffect(() => {
    const element = dialog.current!;
    const cameFrom = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      // The button that opened it can be gone: with a row that was removed, for example.
      const next = cameFrom?.isConnected ? cameFrom : document.querySelector('h1');
      if (next instanceof HTMLElement) next.focus();
    };
  }, []);

  // Outside of the page, so a window looks the same when it was opened from the dark board.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Both the press and the release must be beside the window: selecting text can end outside it.
      onPointerDown={(event) => {
        pressedBeside.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        if (event.target === dialog.current && pressedBeside.current) onClose();
      }}
      className="m-auto w-[min(30rem,calc(100vw-1.5rem))] rounded-sm border-t-[10px] border-safety bg-enamel text-ink backdrop:bg-board/80"
    >
      <div className="p-5 sm:p-7">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-sign text-3xl leading-tight font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 grid size-12 shrink-0 cursor-pointer place-items-center rounded-sm hover:bg-paving">
            <CrossIcon />
            <span className="sr-only">Close</span>
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

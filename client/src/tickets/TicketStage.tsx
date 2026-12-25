import { lazy, Suspense, useState } from 'react';
import type { Ticket, Trip } from '../lib/api';
import { useMedia } from '../lib/useMedia';
import { fetchEarly } from '../train3d/files';
import { CatchBroken } from '../ui/CatchBroken';
import { Button } from '../ui/controls';
import { Loading } from '../ui/page';

type Props = { trip: Trip; ticket: Ticket; onBroken: () => void };

/** One ticket in 3D, and the button that turns it over. */
export function TicketStage({ trip, ticket, onBroken }: Props) {
  // Made anew every time, so choosing 3D again after a failed download really tries again.
  const [Ticket3D] = useState(() => lazy(() => (fetchEarly(['ticket']), import('./Ticket3D'))));
  const [ready, setReady] = useState(false);
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [turns, setTurns] = useState(0);
  const [shown, setShown] = useState(ticket.code);
  if (shown !== ticket.code) {
    // Another ticket: this one turns round once and comes back as the other, with the front up.
    setShown(ticket.code);
    setTurns(turns + 2 - (turns % 2));
  }
  const isBack = turns % 2 !== 0;
  return (
    <CatchBroken onBroken={onBroken}>
      <div className="ticket-stage" data-ready={ready}>
        {!ready && <Loading>Loading the 3D ticket…</Loading>}
        <Suspense fallback={null}>
          <Ticket3D trip={trip} ticket={ticket} turns={turns} onTurn={setTurns} still={still} ready={ready} onReady={() => setReady(true)} onBroken={onBroken} />
        </Suspense>
      </div>
      <div className="relative mt-1 text-center">
        <Button onClick={() => setTurns(turns + 1)} className="w-full sm:w-64">
          {isBack ? 'Show the front' : 'Show the QR code'}
        </Button>
      </div>
    </CatchBroken>
  );
}

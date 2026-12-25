import { FlapText } from '../board/Flap';
import { showTimer, useSecondsLeft } from '../lib/useSecondsLeft';
import { useFlow } from './flow';

/** How long the seats are still on hold, on flaps. Screen readers hear it at 5, 2 and 1 minutes. */
export function HoldTimer({ className = '' }: { className?: string }) {
  const { expiresAt, holds } = useFlow();
  const seconds = useSecondsLeft(expiresAt, holds.data?.serverTime ?? null, holds.receivedAt);
  if (seconds === null) return null;
  const minutes = Math.ceil(seconds / 60);
  const spoken = [5, 2, 1].includes(minutes) ? `Your seats are on hold for ${minutes} more minute${minutes === 1 ? '' : 's'}.` : '';
  return (
    <div className={className}>
      <span role="timer" aria-label={`Seats on hold for ${showTimer(seconds)}`} data-hurry={seconds < 120} className="hold-timer font-sign text-2xl leading-none font-semibold">
        <FlapText text={showTimer(seconds)} spoken="" countdown />
      </span>
      <span className="sr-only" aria-live="polite">
        {spoken}
      </span>
    </div>
  );
}

/** For the steps after the seat map on a phone, where the summary with its timer is further down. */
export function TimeLeft() {
  const { expiresAt } = useFlow();
  if (!expiresAt) return null;
  return (
    <div className="mt-3 flex items-center gap-2.5 lg:hidden">
      <span aria-hidden="true" className="text-lg">
        Your seats are on hold for
      </span>
      <HoldTimer />
    </div>
  );
}

import { useState } from 'react';
import type { CSSProperties } from 'react';
import { cardsBetween } from './flap-cards';

type Props = {
  text: string;
  /** What else is on the cards of this flap, for flaps that hold whole words. */
  others?: readonly string[];
  /** Flaps further to the right and further down start a little later. */
  delay?: number;
  /** For a countdown: readable from the start, and it turns one card at a time. */
  countdown?: boolean;
  className?: string;
};

/** One split-flap card. It turns whenever its text changes. */
export function Flap({ text, others, delay = 0, countdown = false, className = '' }: Props) {
  const cardsFrom = (before: string) => {
    if (countdown) return before ? [before, text] : [text];
    return cardsBetween(before, text, others, delay);
  };
  const [turn, setTurn] = useState(() => ({ text, cards: cardsFrom(''), number: 0 }));
  if (turn.text !== text) setTurn({ text, cards: cardsFrom(turn.text), number: turn.number + 1 });
  const steps = turn.cards.length - 1;
  const style = {
    '--steps': steps,
    '--delay': `${delay}ms`,
    animationTimingFunction: `steps(${Math.max(1, steps)}, end)`,
  } as CSSProperties;

  return (
    <span className={`flap ${className}`}>
      <span key={turn.number} className="flap-cards" style={style}>
        {turn.cards.map((card, i) => (
          <span key={i}>{card || '\u00a0'}</span>
        ))}
      </span>
      {steps > 0 && <span key={`leaf-${turn.number}`} className="flap-leaf" style={{ '--steps': steps, '--delay': `${delay}ms` } as CSSProperties} />}
    </span>
  );
}

/**
 * A time or a price on flaps, one per digit. Colons, commas and the like are painted on the board
 * between them. Screen readers get the plain text.
 */
export function FlapText({ text, spoken = text, delay = 0, countdown = false, className = '' }: Omit<Props, 'others'> & { spoken?: string }) {
  const characters = [...text];
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="inline-flex items-center gap-[2px]">
        {characters.map((character, i) =>
          /[:,.₺%<]/.test(character) ? (
            <span key={i}>{character}</span>
          ) : (
            <Flap key={i} text={character.trim()} delay={countdown ? 0 : delay + i * 40} countdown={countdown} />
          ),
        )}
      </span>
    </span>
  );
}

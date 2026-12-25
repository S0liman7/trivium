const DIGITS = '0123456789';

/**
 * The cards that go by when one flap turns from `from` to `to`. Digits run through the numbers in
 * order, as on a real board. Anything else shows a few of the `others` on the way.
 */
export function cardsBetween(from: string, to: string, others: readonly string[] = [], start = 0): string[] {
  if (from === to) return [to];
  const end = DIGITS.indexOf(to);
  if (end >= 0 && to.length === 1) {
    const begin = from.length === 1 ? DIGITS.indexOf(from) : -1;
    const steps = begin >= 0 ? (end - begin + 10) % 10 : 3; // a blank flap starts three digits earlier
    const digits = Array.from({ length: steps }, (_, i) => DIGITS[(end - steps + 1 + i + 10) % 10]!);
    return [from, ...digits];
  }
  const passing = others.filter((other) => other !== from && other !== to);
  const between = Array.from({ length: Math.min(3, passing.length) }, (_, i) => passing[(start + i) % passing.length]!);
  return [from, ...between, to];
}

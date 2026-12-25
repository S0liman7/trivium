/** Round numbers for an axis that starts at 0, such as 0, 10000, 20000 and 30000. */
export function ticksFor(largest: number): number[] {
  const rough = largest / 3;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * unit).find((size) => size >= rough)!;
  return Array.from({ length: Math.ceil(largest / step) + 1 }, (_, i) => i * step);
}

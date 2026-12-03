/* ===========================================================================
   /data — THE SWAP POINT
   One module answers "where does this app's data come from". Everything above
   /data calls `src()`; nothing above /data imports a generator module.

   Why a module singleton rather than a parameter or a React context:

   - Threading a `DataSource` argument through /analytics would change ~25
     function signatures and ~80 call sites, and every future edit would have
     to remember to pass it.
   - A React context cannot work: the analytics functions are plain functions,
     not hooks, and `scripts/null-test.ts` runs them in Node with no React at
     all.

   The trade-off is that the source is ambient rather than explicit. That is
   acceptable because there is exactly one of it per process, and it is set in
   exactly two places: the default below, and the upload flow.

   A publish can hold more than one school year, each as its own source (see
   file/input.ts for why they are never joined). `src()` is always the one for
   the selected year; the filter store moves it with `selectFor()`. The synthetic placeholder has a single source, so for it nothing here changes.
=========================================================================== */
import type { DataSource } from "./schema";
import { createSyntheticSource } from "./synthetic";

let all: DataSource[] = [createSyntheticSource()];
let current: DataSource = all[0];

/** The active data source. Call it per use rather than hoisting the result to
    a module constant, or a swap will not be observed. */
export const src = (): DataSource => current;

/** Every source the active data holds, oldest first. */
export const sources = (): readonly DataSource[] => all;

/** Replace the active data with one source, or one per school year. The
    newest becomes active until a year is selected. */
export function setSource(next: DataSource | readonly DataSource[]): void {
  all = Array.isArray(next) ? [...next] : [next as DataSource];
  current = all[all.length - 1];
}

/** Restore the built-in synthetic generator. */
export function resetSource(): void {
  setSource(createSyntheticSource());
}

/** First and last day a source has actuals for, as ISO dates. */
export function spanOf(s: DataSource): { from: string; to: string } {
  const to = s.asOf.toISOString().slice(0, 10);
  const from = new Date(s.asOf.getTime() - (s.coverage.historyDays - 1) * 86400000).toISOString().slice(0, 10);
  return { from, to };
}

/** The source that answers for [from, to]: the one with the most days in it,
    the later on a tie. With none inside it — a year not yet published — the
    newest, which is what draws last year's dotted line ahead of the data. */
export function sourceFor(from: string, to: string): DataSource {
  const day = 86400000;
  let best: DataSource | null = null;
  let most = 0;
  for (const s of all) {
    const sp = spanOf(s);
    const lo = sp.from > from ? sp.from : from;
    const hi = sp.to < to ? sp.to : to;
    const days = lo <= hi ? (Date.parse(hi) - Date.parse(lo)) / day + 1 : 0;
    if (days > 0 && days >= most) {
      best = s;
      most = days;
    }
  }
  return best ?? all[all.length - 1];
}

/** Make the source for [from, to] active. True when that changed it. */
export function selectFor(from: string, to: string): boolean {
  const next = sourceFor(from, to);
  if (next === current) return false;
  current = next;
  return true;
}

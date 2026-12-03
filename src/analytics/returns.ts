/* ===========================================================================
   /analytics — RETURN RATES (Ken's CST tracker)
   The Overview's "Teachers coming back" panel: how many teachers come back
   over 1, 5, 10 and 20 school days, and how far each board's reach goes,
   province-wide and day by day, from the tracker's history download.

   Each board's rate is the tracker's own rule (`returnRate`). Province-wide,
   boards are weighted by classroom teachers, the same rule as a send's
   "The days after" check, so the two never disagree. The tracker covers
   Ontario's boards only: Canada shows Ontario's boards, Alberta has none.
=========================================================================== */
import type { CstBoardDay, Region } from "../data/schema";
import { addDays, fromIso, iso } from "../lib/dates";
import { regionOf, returnRate, weeklySource, type ImpactData } from "./impact";

export const RETURN_WINDOWS = [1, 5, 10, 20] as const;
export type ReturnWindow = (typeof RETURN_WINDOWS)[number];

/** Teachers seen since Aug 1 as a share of classroom teachers, capped at
    100% (the tracker's "Since Aug 1"). An older layout gave it as a rate. */
export function reachRate(r: CstBoardDay): number | null {
  if (r.nAug1 != null) return r.classrooms ? Math.min(1, r.nAug1 / r.classrooms) : null;
  return r.sinceAug1 ?? null;
}

type RateKey = "d1" | "d5" | "d10" | "d20" | "reach";
const rateOf = (r: CstBoardDay, key: RateKey): number | null =>
  key === "reach" ? reachRate(r) : returnRate(r, Number(key.slice(1)) as ReturnWindow);

/** Boards' rates weighted by classroom teachers (1 where a board has none). */
function weighted(rows: CstBoardDay[], key: RateKey): number | null {
  let w = 0, x = 0;
  for (const r of rows) {
    const v = rateOf(r, key);
    if (v == null) continue;
    const c = r.classrooms ?? 1;
    w += c;
    x += v * c;
  }
  return w > 0 ? x / w : null;
}

export interface ReturnTile {
  key: RateKey;
  label: string;
  hint: string;
  rate: number | null;
  /** The same figure on the tracker day a week earlier. */
  prev: number | null;
}

export interface ReturnPoint {
  date: string;
  d1: number | null;
  d5: number | null;
  d10: number | null;
  d20: number | null;
  reach: number | null;
}

export interface ReturnGroup {
  name: string;
  boards: number;
  classrooms: number;
  d1: number | null;
  d20: number | null;
  reach: number | null;
}

export interface ReturnsView {
  asOf: string;
  /** The tracker day the tiles compare with: the newest at least a week before. */
  prevDate: string | null;
  /** Boards on the newest tracker day. */
  boards: number;
  tiles: ReturnTile[];
  series: ReturnPoint[];
  /** Sends that reached Ontario boards, on the first tracker day on or after each. */
  sends: { date: string; name: string }[];
  byTier: ReturnGroup[];
  byLead: ReturnGroup[];
  /** Whether any newest-day row carries DAU/MAU or WAU/MAU. */
  stickiness: boolean;
}

const TILES: { key: RateKey; label: string; hint: string }[] = [
  { key: "d1", label: "1 day", hint: "back on the last school day" },
  { key: "d5", label: "5 days", hint: "back in the last 5 school days" },
  { key: "d10", label: "10 days", hint: "back in the last 10 school days" },
  { key: "d20", label: "20 days", hint: "back in the last 20 school days" },
  { key: "reach", label: "Since Aug 1", hint: "of classroom teachers seen this school year" },
];

function groups(rows: CstBoardDay[], by: (r: CstBoardDay) => string | undefined): ReturnGroup[] {
  const m = new Map<string, CstBoardDay[]>();
  for (const r of rows) {
    const k = by(r)?.trim() || "Not set";
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m]
    .map(([name, rs]) => ({
      name,
      boards: rs.length,
      classrooms: rs.reduce((a, r) => a + (r.classrooms ?? 0), 0),
      d1: weighted(rs, "d1"),
      d20: weighted(rs, "d20"),
      reach: weighted(rs, "reach"),
    }))
    .sort((a, b) => b.classrooms - a.classrooms || a.name.localeCompare(b.name));
}

/** The panel's model, or null where the tracker doesn't apply (Alberta) or
    isn't loaded. */
export function returnsView(region: Region, data: ImpactData | null = weeklySource()): ReturnsView | null {
  if (region === "alberta") return null;
  const rows = data?.cst?.rows ?? [];
  if (!rows.length) return null;
  const byDate = new Map<string, CstBoardDay[]>();
  for (const r of rows) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
  const dates = [...byDate.keys()].sort();
  const asOf = dates[dates.length - 1];
  const weekAgo = iso(addDays(fromIso(asOf), -7));
  const prevDate = [...dates].reverse().find((x) => x <= weekAgo) ?? null;
  const today = byDate.get(asOf)!;
  const before = prevDate ? byDate.get(prevDate)! : null;

  const series = dates.map((date) => {
    const rs = byDate.get(date)!;
    return { date, d1: weighted(rs, "d1"), d5: weighted(rs, "d5"), d10: weighted(rs, "d10"), d20: weighted(rs, "d20"), reach: weighted(rs, "reach") };
  });

  const sends = (data?.sends ?? [])
    .filter((s) => s.date && regionOf(s) !== "alberta" && s.date >= dates[0] && s.date <= asOf)
    .map((s) => ({ date: dates.find((x) => x >= s.date!)!, name: s.name }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    asOf,
    prevDate,
    boards: today.length,
    tiles: TILES.map((t) => ({ ...t, rate: weighted(today, t.key), prev: before ? weighted(before, t.key) : null })),
    series,
    sends,
    byTier: groups(today, (r) => r.tier),
    byLead: groups(today, (r) => r.lead),
    stickiness: today.some((r) => r.dauMau != null || r.wauMau != null),
  };
}

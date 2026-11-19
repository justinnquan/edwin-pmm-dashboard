/* ===========================================================================
   /data — THE REAL SCHOOL CALENDAR (2026/27)
   Days with no school, so a quiet week is neither blamed on nor credited to
   a campaign. Unlike `calendar.ts` (the synthetic generator's seasonal
   model, unreachable above /data) this is plain public fact and holds no
   Edwin figure, so it is safe to commit and to import anywhere.

   It follows the 2026–27 Kawartha Pine Ridge DSB instructional calendar,
   which CST's return-rate tracker uses for every board, so the dashboard and
   the tracker agree on what a school day is. Confirmed by Justin on
   19 Nov 2026. PA days vary by board: Data Import lets him add the others by
   hand, and they arrive through `InputFiles.manual.calendar`.
=========================================================================== */
import type { CalendarEvent } from "./schema";

/** The first instructional day of 2026/27. Weeks that end before it are
    summer, never a school week to compare a send with. */
export const SCHOOL_START_2026_27 = "2026-09-08";

export const ONTARIO_2026_27: readonly CalendarEvent[] = [
  { date: "2026-09-07", name: "Labour Day", kind: "holiday", from: "fixed" },
  { date: "2026-10-12", name: "Thanksgiving", kind: "holiday", from: "fixed" },
  { date: "2026-10-26", name: "PA day", kind: "pa-day", from: "fixed" },
  { date: "2026-12-21", end: "2027-01-01", name: "Winter break", kind: "break", from: "fixed" },
  { date: "2027-02-15", name: "Family Day", kind: "holiday", from: "fixed" },
  { date: "2027-03-15", end: "2027-03-19", name: "March Break", kind: "break", from: "fixed" },
  { date: "2027-03-26", name: "Good Friday", kind: "holiday", from: "fixed" },
  { date: "2027-03-29", name: "Easter Monday", kind: "holiday", from: "fixed" },
  { date: "2027-05-24", name: "Victoria Day", kind: "holiday", from: "fixed" },
];

/** The fixed calendar plus hand-added days, date order, duplicates (same
    date and name) dropped. */
export function schoolCalendar(extra: readonly CalendarEvent[] = []): CalendarEvent[] {
  const seen = new Set<string>();
  const out: CalendarEvent[] = [];
  for (const e of [...ONTARIO_2026_27, ...extra]) {
    const k = `${e.date}|${e.name.toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

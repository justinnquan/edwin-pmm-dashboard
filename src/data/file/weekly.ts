/* ===========================================================================
   /data/file — THE v0.6.0 WEEKLY SOURCES, FROM STORED TEXT TO PARSED DATA
   `InputFiles` keeps each export as the text it arrived as (stamped with its
   export date), so a parser can improve later and re-read everything. This
   module turns those into the plain data a DataSource carries: Power BI weeks
   and snapshots, CST rows, sends, drip snapshots and the school calendar.

   Hand entries merge in here, by one rule: a file value always wins over a
   hand value for the same week, unless the user edited that week (then the
   hand value is marked `override` and wins).
=========================================================================== */
import type {
  Audience,
  CalendarEvent,
  CstBoardDay,
  CstData,
  DripSnapshot,
  ManualWeek,
  PowerBiData,
  PowerBiWeek,
  SendRecord,
} from "../schema";
import type { InputFiles } from "./load";
import { parseActiveUsers, parsePbiBoards, parseSubjects } from "./powerbi";
import { parseCst } from "./cst";
import { audienceForLists, parseDrip } from "./campaignExports";
import { schoolCalendar } from "../schoolCalendar";

/** An export as it arrived, with the date it was exported (or loaded). */
export interface Stamped {
  /** ISO date the export was taken. */
  asOf: string;
  text: string;
  /** Original file name, for the Data Import list only. */
  name?: string;
}

export interface ManualInputs {
  weeks?: ManualWeek[];
  calendar?: CalendarEvent[];
  /** Pardot list name (lower-cased) → audience, remembered as answered. */
  listAudience?: Record<string, Audience>;
}

export interface WeeklyParse {
  powerbi?: PowerBiData;
  cst?: CstData;
  sends: SendRecord[];
  drip: DripSnapshot[];
  calendar: CalendarEvent[];
  /** CST columns no alias matched, across every file. */
  cstUnrecognised: string[];
  /** True when any CST file carried a date column. */
  cstHistory: boolean;
}

const byAsOf = (a: Stamped, b: Stamped) => a.asOf.localeCompare(b.asOf);

/** Power BI weeks from the file, with hand weeks filling gaps (or replacing a
    file week the user edited). */
export function mergeWeeks(file: PowerBiWeek[], hand: readonly ManualWeek[]): PowerBiWeek[] {
  const out = new Map(file.map((w) => [w.week, w]));
  for (const h of hand) {
    if (h.wau == null && h.activeYtd == null) continue;
    const was = out.get(h.week);
    if (was && !h.override) continue;
    out.set(h.week, {
      week: h.week,
      wau: h.wau ?? was?.wau ?? null,
      activeYtd: h.activeYtd ?? was?.activeYtd ?? null,
      // A week typed in by hand is taken as a finished week.
      complete: true,
      from: "hand",
    });
  }
  return [...out.values()].sort((a, b) => a.week.localeCompare(b.week));
}

export function parseWeekly(input: InputFiles): WeeklyParse {
  const manual = input.manual ?? {};
  const pbi = input.powerbi;
  let powerbi: PowerBiData | undefined;
  const handWeeks = manual.weeks ?? [];
  if (pbi?.active || pbi?.boards?.length || pbi?.subjects?.length || handWeeks.length) {
    const fileWeeks = pbi?.active ? parseActiveUsers(pbi.active.text, pbi.active.asOf) : [];
    powerbi = {
      weeks: mergeWeeks(fileWeeks, handWeeks),
      exportedOn: pbi?.active?.asOf ?? null,
      boards: [...(pbi?.boards ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, boards: parsePbiBoards(s.text) })),
      subjects: [...(pbi?.subjects ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, rows: parseSubjects(s.text) })),
      manualTotals: handWeeks.filter((w) => w.loggedIn != null || w.classroomTeachers != null),
    };
  }

  let cst: CstData | undefined;
  const cstUnrecognised = new Set<string>();
  let cstHistory = false;
  if (input.cst?.length) {
    // Later exports win for the same board and day.
    const rows = new Map<string, CstBoardDay>();
    for (const s of [...input.cst].sort(byAsOf)) {
      const p = parseCst(s.text, s.asOf);
      p.unrecognised.forEach((u) => cstUnrecognised.add(u));
      cstHistory ||= p.history;
      for (const r of p.rows) rows.set(`${r.board}|${r.date}`, r);
    }
    const all = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.board.localeCompare(b.board));
    cst = { rows: all, asOf: all.length ? all[all.length - 1].date : null };
  }

  const remembered = manual.listAudience ?? {};
  const sends = (input.sends ?? [])
    .map((s) => (!s.audience && s.lists?.length ? { ...s, audience: audienceForLists(s.lists, remembered) } : s))
    .sort((a, b) => (b.date ?? "9999").localeCompare(a.date ?? "9999"));

  const drip: DripSnapshot[] = [];
  for (const s of [...(input.drip ?? [])].sort(byAsOf)) {
    const p = parseDrip(s.text);
    if (p) drip.push({ asOf: s.asOf, ...p });
  }

  return {
    powerbi,
    cst,
    sends,
    drip,
    calendar: schoolCalendar(manual.calendar),
    cstUnrecognised: [...cstUnrecognised],
    cstHistory,
  };
}

/** True when the input holds any v0.6.0 source. */
export const hasWeekly = (input: InputFiles): boolean =>
  !!(
    input.powerbi?.active ||
    input.powerbi?.boards?.length ||
    input.powerbi?.subjects?.length ||
    input.cst?.length ||
    input.sends?.length ||
    input.drip?.length ||
    input.manual?.weeks?.length
  );

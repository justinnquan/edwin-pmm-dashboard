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
  OtherRegion,
  PbiBoardSnapshot,
  PowerBiData,
  PowerBiWeek,
  SendRecord,
} from "../schema";
import type { InputFiles } from "./load";
import { parseActiveUsers, parseAnyBoards, parseSubjects } from "./powerbi";
import { boardKey } from "./boardNames";
import { addDays, fromIso, iso } from "../../lib/dates";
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

/** One region's Power BI exports. */
export interface PbiFiles {
  active?: Stamped;
  boards?: Stamped[];
  subjects?: Stamped[];
}

export const OTHER_REGIONS: OtherRegion[] = ["alberta", "canada"];

export interface ManualInputs {
  weeks?: ManualWeek[];
  calendar?: CalendarEvent[];
  /** Pardot list name (lower-cased) → audience, remembered as answered. */
  listAudience?: Record<string, Audience>;
}

export interface WeeklyParse {
  /** Ontario. */
  powerbi?: PowerBiData;
  powerbiRegions: Partial<Record<OtherRegion, PowerBiData>>;
  /** Canada board files with no Ontario board file the same week, so no
      complete Canada logged-in count: their export dates. */
  canadaUnpaired: string[];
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
      boards: [...(pbi?.boards ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, boards: parseAnyBoards(s.text).filter((b) => !b.outsideOntario) })),
      subjects: [...(pbi?.subjects ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, rows: parseSubjects(s.text) })),
      manualTotals: handWeeks.filter((w) => w.loggedIn != null || w.classroomTeachers != null),
    };
  }

  // Alberta and Canada. Hand weeks are Ontario's only.
  const powerbiRegions: WeeklyParse["powerbiRegions"] = {};
  const canadaUnpaired: string[] = [];
  for (const region of OTHER_REGIONS) {
    const r = input.powerbiRegions?.[region];
    if (!r?.active && !r?.boards?.length && !r?.subjects?.length) continue;
    let boards: PbiBoardSnapshot[] = [...(r.boards ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, boards: parseAnyBoards(s.text) }));
    if (region === "canada") boards = completeCanada(boards, powerbi?.boards ?? [], canadaUnpaired);
    powerbiRegions[region] = {
      weeks: r.active ? parseActiveUsers(r.active.text, r.active.asOf) : [],
      exportedOn: r.active?.asOf ?? null,
      boards,
      subjects: [...(r.subjects ?? [])].sort(byAsOf).map((s) => ({ asOf: s.asOf, rows: parseSubjects(s.text) })),
      manualTotals: [],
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
    powerbiRegions,
    canadaUnpaired,
    cst,
    sends,
    drip,
    calendar: schoolCalendar(manual.calendar),
    cstUnrecognised: [...cstUnrecognised],
    cstHistory,
  };
}

/** True when the input holds any v0.6.0 source. */
/** The Sunday a date's Power BI week starts on. */
const sundayOf = (date: string) => {
  const d = fromIso(date);
  return iso(addDays(d, -d.getUTCDay()));
};

/** Power BI's "Canada" board file lists every account outside Ontario. A
    Canada snapshot is that plus the Ontario board file from the same week;
    without one the Canada total would be short by Ontario, so the snapshot
    is left out (and named in the Check step). A Canada file that already
    holds Ontario's boards is used as it is. */
function completeCanada(canada: PbiBoardSnapshot[], ontario: readonly PbiBoardSnapshot[], unpaired: string[]): PbiBoardSnapshot[] {
  const out: PbiBoardSnapshot[] = [];
  for (const s of canada) {
    const onKeys = new Set(ontario.flatMap((o) => o.boards.map((b) => boardKey(b.name))));
    if (s.boards.some((b) => !b.outsideOntario || onKeys.has(boardKey(b.name)))) {
      out.push(s);
      continue;
    }
    const on = [...ontario].reverse().find((o) => sundayOf(o.asOf) === sundayOf(s.asOf));
    if (!on) {
      unpaired.push(s.asOf);
      continue;
    }
    out.push({ asOf: s.asOf, boards: [...on.boards, ...s.boards] });
  }
  return out;
}

const anyPbi = (p?: PbiFiles) => !!(p?.active || p?.boards?.length || p?.subjects?.length);

export const hasWeekly = (input: InputFiles): boolean =>
  !!(
    OTHER_REGIONS.some((r) => anyPbi(input.powerbiRegions?.[r])) ||
    input.powerbi?.active ||
    input.powerbi?.boards?.length ||
    input.powerbi?.subjects?.length ||
    input.cst?.length ||
    input.sends?.length ||
    input.drip?.length ||
    input.manual?.weeks?.length
  );

/* ===========================================================================
   /analytics — BOARD UPTAKE
   Everything derived from the province's weekly report: province totals per
   week, each board's position and movement, the weeks boards came on, and
   the figures in the report that cannot be right.

   Every figure in the report is a running total for the school year, so the
   weekly view is a difference between snapshots, and nothing here is a
   weekly-active count. Functions take the report as an argument so the
   import screen can check one before it is the active source.
=========================================================================== */
import type { BoardFigures, BoardReport } from "../data/schema";
import { src } from "../data/source";

/** The active source's board report, if it has one. */
export const boardReport = (): BoardReport | null => src().boards ?? null;

/* --- Province -------------------------------------------------------------- */

export interface ProvinceWeek {
  date: string;
  licensed: number | null;
  loggedIn: number | null;
  active: number | null;
  /** Differences from the previous snapshot. Null for the first, whose
      counts did not start at zero. */
  newLoggedIn: number | null;
  newActive: number | null;
  loggedInShare: number | null;
  activeShare: number | null;
  /** Of `newLoggedIn`, those on boards switched on that week. */
  newFromOnboarding: number | null;
}

const share = (a: number | null, b: number | null) => (a != null && b ? a / b : null);
const delta = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null ? a - b : null;

export function provinceWeeks(r: BoardReport): ProvinceWeek[] {
  const events = onboardEvents(r);
  return r.dates.map((date, i) => {
    const t = r.totals[i];
    const p = i ? r.totals[i - 1] : null;
    let fromOnboarding: number | null = null;
    if (p && r.boards.length) {
      fromOnboarding = 0;
      for (const e of events.filter((x) => x.date === date)) {
        const b = r.boards.find((x) => x.name === e.board);
        fromOnboarding += Math.max(0, delta(b?.figures[i]?.teacherLoggedIn, b?.figures[i - 1]?.teacherLoggedIn) ?? 0);
      }
    }
    return {
      newFromOnboarding: fromOnboarding,
      date,
      licensed: t.teachersLicensed,
      loggedIn: t.teachersLoggedIn,
      active: t.teachersActive,
      newLoggedIn: p ? delta(t.teachersLoggedIn, p.teachersLoggedIn) : null,
      newActive: p ? delta(t.teachersActive, p.teachersActive) : null,
      loggedInShare: share(t.teachersLoggedIn, t.teachersLicensed),
      activeShare: share(t.teachersActive, t.teachersLicensed),
    };
  });
}

/** The latest snapshot on or before `date`, as the year-to-date position. */
export function weekAsOf(r: BoardReport, date: string): ProvinceWeek | null {
  const weeks = provinceWeeks(r);
  let out: ProvinceWeek | null = null;
  for (const w of weeks) if (w.date <= date) out = w;
  return out;
}

/** Snapshot indexes for a date range: the last snapshot on or before `to`,
    and the one it is compared with — the last before `from`, or the first
    in range when the report starts inside it. */
export function snapshotRange(r: BoardReport, from: string, to: string): { base: number; end: number } | null {
  let end = -1;
  r.dates.forEach((d, i) => {
    if (d <= to) end = i;
  });
  if (end < 0) return null;
  let base = -1;
  r.dates.forEach((d, i) => {
    if (d < from) base = i;
  });
  if (base < 0) base = r.dates.findIndex((d) => d >= from);
  return { base: Math.min(Math.max(0, base), end), end };
}

/** Province movement between two snapshots. Null when they are the same. */
export function provinceChange(r: BoardReport, base: number, end: number): { loggedIn: number | null; active: number | null } {
  if (base === end) return { loggedIn: null, active: null };
  const a = r.totals[base];
  const b = r.totals[end];
  return { loggedIn: delta(b.teachersLoggedIn, a.teachersLoggedIn), active: delta(b.teachersActive, a.teachersActive) };
}

export interface WeekRow {
  date: string;
  newLoggedIn: number | null;
  newActive: number | null;
  /** New logins split by whether the board was switched on that week. */
  fromOnboarding: number;
  other: number | null;
  /** Names of the boards switched on that week. */
  boards: string;
}

/** One row per report week in [base, end], for the weekly chart. */
export function weekRows(r: BoardReport, base: number, end: number): WeekRow[] {
  const events = onboardEvents(r);
  return provinceWeeks(r)
    .slice(base, end + 1)
    .map((w) => {
      const onb = w.newFromOnboarding ?? 0;
      return {
        date: w.date,
        newLoggedIn: w.newLoggedIn,
        newActive: w.newActive,
        fromOnboarding: onb,
        other: w.newLoggedIn == null ? null : Math.max(0, w.newLoggedIn - onb),
        boards: events.filter((e) => e.date === w.date).map((e) => e.board).join(", "),
      };
    });
}

/* --- Boards ---------------------------------------------------------------- */

export interface OnboardEvent {
  board: string;
  /** The snapshot the accounts first appear in; they were added in the
      week ending on it. */
  date: string;
  from: number;
  to: number;
}

/** A board's teacher accounts jumping is a board being switched on, not
    teachers choosing Edwin. Its logins land the same week and would
    otherwise read as a campaign response. At least 500 accounts and at least
    double the week before. */
const ONBOARD_MIN = 500;

export function onboardEvents(r: BoardReport): OnboardEvent[] {
  const out: OnboardEvent[] = [];
  for (const b of r.boards) {
    for (let i = 1; i < r.dates.length; i++) {
      const a = b.figures[i - 1]?.teacherUsers;
      const c = b.figures[i]?.teacherUsers;
      if (a == null || c == null) continue;
      if (c - a >= ONBOARD_MIN && c >= 2 * a) out.push({ board: b.name, date: r.dates[i], from: a, to: c });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || y.to - y.from - (x.to - x.from));
}

/** Chart markers: one per week, naming the boards that came on in it. */
export function onboardMarkers(r: BoardReport | null): { date: string; label: string }[] {
  if (!r) return [];
  const byDate = new Map<string, OnboardEvent[]>();
  for (const e of onboardEvents(r)) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  return [...byDate].map(([date, es]) => ({
    date,
    label: es.length === 1 ? `${es[0].board} onboarded` : `${es.length} boards onboarded`,
  }));
}

export interface BoardLine {
  name: string;
  classification: string;
  system: string;
  language: string;
  teacherUsers: number | null;
  loggedIn: number | null;
  active: number | null;
  /** Active as a share of teachers who logged in. Accounts are not the
      denominator: tab 1's teacher accounts total far more than the province's
      licensed teachers, so a per-board "% of licensed" would be invented. */
  activeOfLoggedIn: number | null;
  loggedInChange: number | null;
  activeChange: number | null;
  /** True when the board's accounts were added inside the range, so its
      change is mostly onboarding. */
  onboardedInRange: boolean;
  /** Zero teachers logged in on the latest snapshot. */
  notStarted: boolean;
}

export function boardLines(r: BoardReport, base: number, end: number): BoardLine[] {
  const events = onboardEvents(r);
  const lo = r.dates[base];
  const hi = r.dates[end];
  return r.boards.map((b) => {
    const now: BoardFigures | null = b.figures[end] ?? null;
    const then: BoardFigures | null = b.figures[base] ?? null;
    const [system = "", language = ""] = b.classification.split(/\s+/);
    return {
      name: b.name,
      classification: b.classification,
      system,
      language,
      teacherUsers: now?.teacherUsers ?? null,
      loggedIn: now?.teacherLoggedIn ?? null,
      active: now?.teacherActive ?? null,
      activeOfLoggedIn: share(now?.teacherActive ?? null, now?.teacherLoggedIn ?? null),
      loggedInChange: base === end ? null : delta(now?.teacherLoggedIn, then?.teacherLoggedIn),
      activeChange: base === end ? null : delta(now?.teacherActive, then?.teacherActive),
      onboardedInRange: events.some((e) => e.board === b.name && e.date > lo && e.date <= hi),
      notStarted: (now?.teacherLoggedIn ?? 0) === 0,
    };
  });
}

/* --- Resource use ---------------------------------------------------------- */

export interface ResourceLine {
  level: string;
  course: string;
  total: boolean;
  value: number | null;
  change: number | null;
  note?: string;
}

export function resourceLines(r: BoardReport, base: number, end: number): ResourceLine[] {
  return r.resources.map((x) => ({
    level: x.level,
    course: x.course,
    total: x.total,
    value: x.values[end] ?? null,
    change: base === end ? null : delta(x.values[end], x.values[base]),
    note: x.note,
  }));
}

/* --- What cannot be right -------------------------------------------------- */

export interface Anomaly {
  severity: "warning" | "info";
  date?: string;
  message: string;
}

/** Checks the report against itself. Each one is something that should be
    raised with whoever produces the report, not corrected here. */
export function anomalies(r: BoardReport): Anomaly[] {
  const out: Anomaly[] = [];
  const last = r.dates.length - 1;

  // Impossible rows: more active than logged in, more logged in than accounts.
  for (const b of r.boards) {
    b.figures.forEach((f, i) => {
      if (!f) return;
      const bad: string[] = [];
      if (f.teacherActive != null && f.teacherLoggedIn != null && f.teacherActive > f.teacherLoggedIn)
        bad.push(`${f.teacherActive} active but ${f.teacherLoggedIn} logged in`);
      if (f.teacherLoggedIn != null && f.teacherUsers != null && f.teacherLoggedIn > f.teacherUsers)
        bad.push(`${f.teacherLoggedIn} logged in but ${f.teacherUsers} teacher accounts`);
      if (bad.length)
        out.push({ severity: "warning", date: r.dates[i], message: `${b.name}: ${bad.join("; ")}.` });
    });
  }

  // Running totals should not fall. A small fall is a correction; a large
  // one may be a board's figures restated.
  for (const b of r.boards) {
    for (let i = 1; i <= last; i++) {
      for (const k of ["teacherLoggedIn", "teacherActive"] as const) {
        const a = b.figures[i - 1]?.[k];
        const c = b.figures[i]?.[k];
        if (a != null && c != null && c < a - 5 && c < a * 0.97)
          out.push({
            severity: "warning",
            date: r.dates[i],
            message: `${b.name}: teachers ${k === "teacherActive" ? "active" : "logged in"} fell from ${a.toLocaleString("en-CA")} to ${c.toLocaleString("en-CA")}, though it is a running total.`,
          });
      }
    }
  }

  // Board figures should add up to the province's.
  r.dates.forEach((d, i) => {
    if (!r.boards.length) return;
    const sum = (k: keyof BoardFigures) => r.boards.reduce((s, b) => s + (b.figures[i]?.[k] ?? 0), 0);
    const t = r.totals[i];
    const pairs: [string, number, number | null][] = [
      ["teachers logged in", sum("teacherLoggedIn"), t.teachersLoggedIn],
      ["active teachers", sum("teacherActive"), t.teachersActive],
    ];
    for (const [name, boards, prov] of pairs) {
      if (prov != null && Math.abs(boards - prov) > Math.max(5, prov * 0.005))
        out.push({
          severity: "warning",
          date: d,
          message: `Boards' ${name} add to ${boards.toLocaleString("en-CA")}, but the province total is ${prov.toLocaleString("en-CA")}.`,
        });
    }
  });

  // Known, and explained once rather than every week.
  if (r.boards.length && last >= 0) {
    const accounts = r.boards.reduce((s, b) => s + (b.figures[last]?.teacherUsers ?? 0), 0);
    const licensed = r.totals[last].teachersLicensed;
    if (licensed && accounts > licensed * 1.1)
      out.push({
        severity: "info",
        message: `Board teacher accounts total ${accounts.toLocaleString("en-CA")}, against ${licensed.toLocaleString("en-CA")} licensed teachers province-wide. The two do not reconcile, so shares are of licensed teachers for the province and of logged-in teachers for each board.`,
      });
    const idle = r.boards.filter((b) => !(b.figures[last]?.teacherLoggedIn ?? 0));
    if (idle.length)
      out.push({
        severity: "info",
        message: `${idle.length} board${idle.length === 1 ? " has" : "s have"} no teacher logins yet${
          idle.every((b) => /french/i.test(b.classification)) ? " — all French-language" : ""
        }.`,
      });
  }
  return out;
}

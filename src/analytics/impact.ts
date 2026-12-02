/* ===========================================================================
   /analytics — DID A SEND MOVE ANYTHING? (v0.6.0)
   The campaign question, over the weekly 2026/27 sources: Power BI (weekly
   active teachers), the Ministry report (weekly snapshots), CST's return-rate
   tracker, the campaign exports and the school calendar.

   The method Justin agreed (19 Nov 2026):

   - A send is judged on its Power BI week (weeks start Sunday): the share of
     logged-in teachers active that week, against the mean share of the
     three ordinary school weeks before it. Holiday, PA-day and break weeks
     are skipped, as are summer weeks and any week not yet finished.
   - The logged-in count for a week is the Power BI board file exported in
     that week, else the Ministry report's tab 2 figure from the snapshot
     dated in that week, else none. Nothing is carried forward. The two count
     differently (Saturday vs Wednesday, different scope), so the send week
     and its three comparison weeks must all use the same source.
   - A board switched on, or a holiday or PA day, in the send week makes it
     "Can't tell". Another send in the same week leaves the verdict standing,
     shared.

   Every function takes the data as an argument (defaulting to the active
   source), so scripts/parse-test.ts can run planted scenarios with no React
   and no real data.
=========================================================================== */
import type {
  Audience,
  BoardReport,
  CalendarEvent,
  CstBoardDay,
  DataSource,
  DripSnapshot,
  PbiBoardSnapshot,
  Region,
  SendRecord,
  SendTool,
} from "../data/schema";
import { src, sources } from "../data/source";
import { SCHOOL_START_2026_27 } from "../data/schoolCalendar";
import { boardKey } from "../data/file/boardNames";
import { onboardEvents, type OnboardEvent } from "./boards";
import { pbiTotals, CST, MINISTRY, PBI, SENDS } from "./importChecks";
import { AUDIENCE_LABEL } from "./importView";
import { int } from "./format";
import { addDays, fmtShort, fromIso, iso } from "../lib/dates";
import {
  BOARD_GAP_MIN,
  COURSE_NO_CHANGE,
  DAILY_DAYS,
  DAILY_MIN_DAYS,
  DAILY_NO_CHANGE,
  EMAIL_NO_CHANGE,
  EXPECTED_WEEKS,
  NO_CHANGE_K,
  NO_CHANGE_MIN,
  RECENT_WEEKS,
  WOBBLE_WEEKS,
} from "./constants";

/** The parts of a source this module reads. `region` is set on a region's
    view (`regionData`), whose `powerbi` is that region's; `base` is the
    source it was made from. Unset means Ontario. */
export type ImpactData = Partial<Pick<DataSource, "powerbi" | "powerbiRegions" | "boards" | "sends" | "cst" | "calendar" | "drip">> & {
  region?: Region;
  base?: ImpactData;
};

/* --- Regions ------------------------------------------------------------------ */

export const REGIONS: Region[] = ["ontario", "alberta", "canada"];
export const REGION_LABEL: Record<Region, string> = { ontario: "Ontario", alberta: "Alberta", canada: "Canada" };

export const regionOf = (s: Pick<SendRecord, "region">): Region => s.region ?? "ontario";

/** Two regions share teachers when they're the same or one is Canada. */
const overlaps = (a: Region, b: Region) => a === b || a === "canada" || b === "canada";

const viewCache = new WeakMap<object, Partial<Record<Region, ImpactData>>>();

/** A source seen from one region: that region's Power BI as `powerbi`.
    The Ministry report and CST tracker are Ontario only. Canada keeps them
    for board switch-ons and the Ontario checks, but never as Canada's
    logged-in count; Alberta gets neither. */
export function regionData(d: ImpactData | null, region: Region): ImpactData | null {
  if (!d) return null;
  const base = d.base ?? d;
  if (region === "ontario") return base;
  const hit = viewCache.get(base)?.[region];
  if (hit) return hit;
  const view: ImpactData = {
    powerbi: base.powerbiRegions?.[region],
    sends: base.sends,
    calendar: base.calendar,
    drip: region === "canada" ? base.drip : undefined,
    boards: region === "canada" ? base.boards : undefined,
    cst: region === "canada" ? base.cst : undefined,
    region,
    base,
  };
  viewCache.set(base, { ...(viewCache.get(base) ?? {}), [region]: view });
  return view;
}

/** Regions with Power BI weekly data, for the region switch. */
export function regionsWithData(d: ImpactData | null = weeklySource()): Region[] {
  const base = d?.base ?? d;
  return REGIONS.filter((r) => !!(r === "ontario" ? base?.powerbi : base?.powerbiRegions?.[r])?.weeks.length);
}

/** The source these pages read: the selected year's when it has Power BI,
    else the newest source that has. Null on Sample and before any weekly
    import, which the pages show as an empty state. */
export function weeklySource(): ImpactData | null {
  if (src().powerbi) return src();
  const all = sources();
  for (let i = all.length - 1; i >= 0; i--) if (all[i].powerbi) return all[i];
  return null;
}

/* --- Dates -------------------------------------------------------------------- */

const lastOf = <T,>(a: readonly T[] | undefined | null): T | undefined => (a && a.length ? a[a.length - 1] : undefined);

/** The Sunday a date's Power BI week starts on. */
export function weekOf(date: string): string {
  const d = fromIso(date.slice(0, 10));
  return iso(addDays(d, -d.getUTCDay()));
}
const weekEnd = (week: string) => iso(addDays(fromIso(week), 6));
const inWeek = (date: string, week: string) => date >= week && date <= weekEnd(week);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};
const SCHOOL_YEAR_FROM = SCHOOL_START_2026_27.slice(0, 4) + "-08-01";

/** Calendar days off touching a week. Every listed day is a weekday. */
function daysOffIn(cal: readonly CalendarEvent[] | undefined, week: string): CalendarEvent[] {
  const end = weekEnd(week);
  return (cal ?? []).filter((e) => e.date <= end && (e.end ?? e.date) >= week);
}

const isSchoolDay = (date: string, cal: readonly CalendarEvent[] | undefined) => {
  const dow = fromIso(date).getUTCDay();
  if (dow === 0 || dow === 6 || date < SCHOOL_START_2026_27) return false;
  return !(cal ?? []).some((e) => e.date <= date && (e.end ?? e.date) >= date);
};

/* --- The weekly series -------------------------------------------------------- */

export type DenomSource = "pbi" | "ministry";

export const DENOM_LABEL: Record<DenomSource, string> = {
  pbi: "logged-in count from Power BI",
  ministry: "logged-in count from the Ministry report (counted to Wednesday)",
};

export interface WeekPoint {
  /** The Sunday the week starts. */
  week: string;
  complete: boolean;
  wau: number | null;
  activeYtd: number | null;
  /** Teachers active for the first time this school year. Null for the first
      week, or after a gap in the weeks. */
  newActive: number | null;
  /** Active teachers who had been active earlier in the year. */
  cameBack: number | null;
  /** Logged-in teachers that week, from each source that has the week. */
  loggedIn: Record<DenomSource, number | null>;
  /** Ends on or after the first school day. */
  school: boolean;
  daysOff: CalendarEvent[];
  switchOns: OnboardEvent[];
  sends: SendRecord[];
  /** Usable as a comparison week: finished, a school week, no day off. */
  clean: boolean;
}

function pbiLoggedIn(d: ImpactData, week: string): number | null {
  const snap = [...(d.powerbi?.boards ?? [])].reverse().find((s) => inWeek(s.asOf, week));
  if (snap) return pbiTotals(snap).loggedIn;
  const hand = d.powerbi?.manualTotals.find((m) => m.week === week && m.loggedIn != null);
  return hand?.loggedIn ?? null;
}

function ministryLoggedIn(r: BoardReport | undefined, week: string): number | null {
  if (!r) return null;
  for (let i = r.dates.length - 1; i >= 0; i--) if (inWeek(r.dates[i], week)) return r.totals[i]?.teachersLoggedIn ?? null;
  return null;
}

const seriesCache = new WeakMap<object, WeekPoint[]>();

/** Every Power BI week, oldest first, including the one in progress
    (`complete: false`, never compared). */
export function weeklySeries(d: ImpactData | null = weeklySource()): WeekPoint[] {
  if (!d?.powerbi) return [];
  const hit = seriesCache.get(d);
  if (hit) return hit;
  const weeks = [...d.powerbi.weeks].sort((a, b) => a.week.localeCompare(b.week));
  const region = d.region ?? "ontario";
  const switchOns = d.boards ? onboardEvents(d.boards) : [];
  const out = weeks.map((w, i): WeekPoint => {
    const p = i ? weeks[i - 1] : null;
    let newActive: number | null = null;
    if (p && p.activeYtd != null && w.activeYtd != null && iso(addDays(fromIso(p.week), 7)) === w.week) {
      newActive = Math.max(0, w.activeYtd - p.activeYtd);
      if (w.wau != null) newActive = Math.min(newActive, w.wau);
    }
    const daysOff = daysOffIn(d.calendar, w.week);
    const school = weekEnd(w.week) >= SCHOOL_START_2026_27;
    return {
      week: w.week,
      complete: w.complete,
      wau: w.wau,
      activeYtd: w.activeYtd,
      newActive,
      cameBack: w.wau != null && newActive != null ? w.wau - newActive : null,
      // The Ministry report is Ontario's: never another region's denominator.
      loggedIn: { pbi: pbiLoggedIn(d, w.week), ministry: region === "ontario" ? ministryLoggedIn(d.boards, w.week) : null },
      school,
      daysOff,
      switchOns: switchOns.filter((e) => inWeek(e.date, w.week)),
      sends: (d.sends ?? []).filter((s) => s.date && inWeek(s.date, w.week) && overlaps(regionOf(s), region)),
      clean: w.complete && school && daysOff.length === 0,
    };
  });
  seriesCache.set(d, out);
  return out;
}

/* --- Expected ------------------------------------------------------------------ */

export interface Expectation {
  ok: boolean;
  /** Why there is no comparison, when `ok` is false. */
  reason?: string;
  week: string;
  source: DenomSource | null;
  /** The comparison weeks, oldest first. */
  weeks: string[];
  actualShare: number | null;
  expectedShare: number | null;
  /** Relative change in share: (actual − expected) / expected. */
  lift: number | null;
  actualWau: number | null;
  /** Expected share × the send week's logged-in teachers. */
  expectedWau: number | null;
  /** Teachers above (or below) expected. */
  liftTeachers: number | null;
  actualNew: number | null;
  /** Mean first-time teachers of the comparison weeks (a raw count). */
  expectedNew: number | null;
  /** The "no clear change" band, as a fraction of expected. */
  band: number;
  direction: "up" | "down" | "flat" | null;
}

function noExpectation(week: string, reason: string, p?: WeekPoint): Expectation {
  return {
    ok: false, reason, week, source: null, weeks: [], actualShare: null, expectedShare: null, lift: null,
    actualWau: p?.wau ?? null, expectedWau: null, liftTeachers: null, actualNew: p?.newActive ?? null,
    expectedNew: null, band: NO_CHANGE_MIN, direction: null,
  };
}

const shareOf = (p: WeekPoint, s: DenomSource) => {
  const li = p.loggedIn[s];
  return p.wau != null && li ? p.wau / li : null;
};

/** The week's share of logged-in teachers against the three ordinary school
    weeks before it. */
export function expectation(week: string, d: ImpactData | null = weeklySource()): Expectation {
  const series = weeklySeries(d);
  const at = series.findIndex((p) => p.week === week);
  if (at < 0) return noExpectation(week, `Power BI has no figures for the week of ${fmtShort(week)} yet.`);
  const p = series[at];
  if (!p.complete) return noExpectation(week, `The week of ${fmtShort(week)} isn't finished yet. It's checked once a later Power BI export completes it.`, p);
  if (!p.school) return noExpectation(week, `The week of ${fmtShort(week)} is before school started.`, p);
  const clean = series.slice(0, at).filter((x) => x.clean);
  const prior = clean.slice(-EXPECTED_WEEKS);
  if (prior.length < EXPECTED_WEEKS)
    return noExpectation(
      week,
      `Fewer than three ordinary school weeks came before it (holiday, PA-day and break weeks are skipped), so there's nothing steady to compare with.`,
      p
    );
  const four = [...prior, p];
  const source: DenomSource | null = four.every((x) => x.loggedIn.pbi)
    ? "pbi"
    : four.every((x) => x.loggedIn.ministry)
      ? "ministry"
      : null;
  if (!source && d?.region && d.region !== "ontario" && !d.powerbi?.boards.length) {
    const r = REGION_LABEL[d.region];
    return noExpectation(
      week,
      `No ${r} board file loaded yet, so there's no ${r} logged-in count to compare with. Add "Board Level Data (${r})" to the weekly Power BI pull.`,
      p
    );
  }
  if (!source) {
    const firstMinistry = d?.boards?.dates[0];
    const lastMinistry = d?.boards?.dates[d.boards.dates.length - 1];
    const none = four.find((x) => !x.loggedIn.ministry && !x.loggedIn.pbi);
    if (!none) {
      // Every week has a count, but not all from one source: never mixed.
      const pbiOnly = four.find((x) => x.loggedIn.pbi && !x.loggedIn.ministry)!;
      return noExpectation(
        week,
        `The week of ${fmtShort(pbiOnly.week)} has a logged-in count only from Power BI, and the weeks before it only from the Ministry report${
          lastMinistry ? ` (which runs to ${fmtShort(lastMinistry)})` : ""
        }. The two count differently, so they aren't mixed in one comparison. A Ministry report covering the week of ${fmtShort(pbiOnly.week)} would let it be checked.`,
        p
      );
    }
    const gap = none;
    return noExpectation(
      week,
      `No logged-in teacher count for the week of ${fmtShort(gap.week)} from the same source as the other weeks: no Power BI board file was exported that week${
        firstMinistry && gap.week < weekOf(firstMinistry)
          ? ` and the Ministry report starts ${fmtShort(firstMinistry)}`
          : lastMinistry && gap.week > weekOf(lastMinistry)
            ? ` and the Ministry report runs only to ${fmtShort(lastMinistry)}`
            : ""
      }.`,
      p
    );
  }
  if (four.some((x) => x.wau == null)) return noExpectation(week, "Power BI is missing a weekly active figure for one of the weeks.", p);
  const shares = prior.map((x) => shareOf(x, source)!);
  const expectedShare = mean(shares);
  const actualShare = shareOf(p, source)!;
  const lift = (actualShare - expectedShare) / expectedShare;
  const expectedWau = expectedShare * p.loggedIn[source]!;

  // The usual wobble: week-on-week % change in share over the clean weeks
  // before, where the same source covers both weeks.
  const wob = clean.slice(-(WOBBLE_WEEKS + 1));
  const changes: number[] = [];
  for (let i = 1; i < wob.length; i++) {
    const a = shareOf(wob[i - 1], source);
    const b = shareOf(wob[i], source);
    if (a && b != null) changes.push((b - a) / a);
  }
  const band = Math.max(NO_CHANGE_MIN, changes.length >= 2 ? NO_CHANGE_K * sd(changes) : 0);
  const news = prior.map((x) => x.newActive);
  return {
    ok: true,
    week,
    source,
    weeks: prior.map((x) => x.week),
    actualShare,
    expectedShare,
    lift,
    actualWau: p.wau,
    expectedWau,
    liftTeachers: p.wau! - expectedWau,
    actualNew: p.newActive,
    expectedNew: news.every((n) => n != null) ? mean(news as number[]) : null,
    band,
    direction: lift > band ? "up" : lift < -band ? "down" : "flat",
  };
}

/* --- Verdict ------------------------------------------------------------------- */

export type VerdictKind = "above" | "below" | "flat" | "cant-tell" | "not-teachers";

export const VERDICT_LABEL: Record<VerdictKind, string> = {
  above: "Above expected",
  below: "Below expected",
  flat: "No clear change",
  "cant-tell": "Can't tell",
  "not-teachers": "Not checked against teachers",
};

export interface Verdict {
  kind: VerdictKind;
  label: string;
  sentence: string;
  /** Short flags for lists: "Board switched on · PA day". */
  flags: string[];
  /** Other sends the same week. */
  shared: string[];
  exp: Expectation | null;
}

const NOT_TEACHERS: Audience[] = ["principals", "board-admins"];
const pctText = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 1000) / 10)}%`;

/** What a send week's confounds are. */
export function confounds(week: string, d: ImpactData | null = weeklySource()): { flags: string[]; sends: SendRecord[] } {
  const p = weeklySeries(d).find((x) => x.week === week);
  const flags: string[] = [];
  if (p?.switchOns.length) flags.push(p.switchOns.length === 1 ? `${p.switchOns[0].board} switched on` : `${p.switchOns.length} boards switched on`);
  for (const e of daysOffIn(d?.calendar, week)) flags.push(e.name);
  return { flags, sends: p?.sends ?? [] };
}

export function sendVerdict(send: SendRecord, data: ImpactData | null = weeklySource()): Verdict {
  // Judged in its own region, whatever view it's listed from.
  const d = regionData(data, regionOf(send));
  const v = (kind: VerdictKind, sentence: string, extra: Partial<Verdict> = {}): Verdict => ({
    kind, label: VERDICT_LABEL[kind], sentence, flags: [], shared: [], exp: null, ...extra,
  });
  if (send.audience && NOT_TEACHERS.includes(send.audience))
    return v("not-teachers", `Went to ${AUDIENCE_LABEL[send.audience].toLowerCase()}, so it isn't checked against teacher activity.`);
  if (!send.date) return v("cant-tell", "No send date yet. Add it on Data Import to check this send.", { flags: ["No date"] });
  const week = weekOf(send.date);
  const exp = expectation(week, d);
  const c = confounds(week, d);
  const shared = c.sends.filter((s) => s.id !== send.id).map((s) => s.name);
  if (c.flags.length) {
    const measured = exp.ok
      ? `${int(Math.abs(exp.liftTeachers!))} ${exp.liftTeachers! >= 0 ? "more" : "fewer"} teachers than expected, but the`
      : "The";
    return v("cant-tell", `${measured} same week had: ${c.flags.join(", ")}. The send can't be credited with the change.`, {
      flags: c.flags, shared, exp,
    });
  }
  if (!d?.powerbi) {
    const r = REGION_LABEL[regionOf(send)];
    return v("cant-tell", `No ${r} Power BI files loaded yet. Load "Active Users (${r})" and "Board Level Data (${r})" on Data Import.`, {
      flags: [`No ${r} data`], shared, exp,
    });
  }
  if (!exp.ok) return v("cant-tell", exp.reason!, { flags: [shortReason(exp.reason!)], shared, exp });
  const also = shared.length ? ` The same week also had ${shared.join(", ")}, so the credit is shared.` : "";
  const t = int(Math.abs(exp.liftTeachers!));
  if (exp.direction === "up")
    return v("above", `${t} more teachers used Edwin than the three ordinary weeks before suggested (${pctText(exp.lift!)} share of logged-in teachers), and nothing else happened that week. A good sign for this send.${also}`, { shared, exp });
  if (exp.direction === "down")
    return v("below", `${t} fewer teachers than the three ordinary weeks before suggested (${pctText(exp.lift!)} share of logged-in teachers). Worth checking what the send asked teachers to do.${also}`, { shared, exp });
  return v("flat", `The share of logged-in teachers active was within ${Math.round(exp.band * 1000) / 10}% of the three ordinary weeks before: inside the usual week-to-week wobble, so the send likely made little difference to usage.${also}`, { shared, exp });
}

function shortReason(r: string): string {
  if (r.startsWith("Fewer than three")) return "Too few weeks before";
  if (r.includes("isn't finished")) return "Week not finished";
  if (r.startsWith("No logged-in") || r.includes("has a logged-in count only") || r.includes("board file loaded yet")) return "No logged-in count";
  if (r.includes("before school")) return "Before school started";
  return "Not enough data";
}

/* --- The five checks ------------------------------------------------------------ */

export type CheckKey = "email" | "daily" | "weekly" | "boards" | "course";
export type CheckResult = "up" | "down" | "flat" | null;

export interface Check {
  key: CheckKey;
  question: string;
  /** Source chip label. */
  source: string;
  ran: boolean;
  result: CheckResult;
  /** One line: the numbers, or why it wasn't checked. */
  detail: string;
}

export interface EmailCheck {
  delivered: number | null;
  openRate: number | null;
  clickRate: number | null;
  replyRate: number | null;
  peerOpenRate: number | null;
  peers: number;
}

export interface DailyBar { date: string; rate: number; after: boolean }
export interface DailyCheck { bars: DailyBar[]; before: number | null; after: number | null; boards: "province" | "targeted" }

export interface BoardsCheck {
  from: string;
  to: string;
  targeted: { n: number; growth: number };
  rest: { n: number; growth: number };
  /** Boards switched on between the snapshots, left out of both groups. */
  excluded: string[];
  /** Chosen boards the Ministry report doesn't name. */
  unmatched: string[];
}

export interface CourseBar { date: string; value: number; isSend: boolean }
export interface CourseCheck { course: string; bars: CourseBar[]; expected: number; actual: number; weeksBefore: number }

export interface SendDetail {
  send: SendRecord;
  verdict: Verdict;
  checks: Check[];
  email: EmailCheck;
  daily: DailyCheck | null;
  boards: BoardsCheck | null;
  course: CourseCheck | null;
  /** Why the panels are empty, keyed by check. */
  why: Partial<Record<CheckKey, string>>;
}

const dir = (x: number, band: number): CheckResult => (x > band ? "up" : x < -band ? "down" : "flat");

function emailCheck(send: SendRecord, all: readonly SendRecord[]): { check: Check; email: EmailCheck } {
  const rate = (n: number | null | undefined) => (n != null && send.delivered ? n / send.delivered : null);
  const peers = all.filter(
    (s) => s.id !== send.id && s.tool === send.tool && s.delivered && s.opened != null && (!send.date || (s.date != null && s.date < send.date))
  );
  const peerOpenRate = peers.length ? median(peers.map((s) => s.opened! / s.delivered!)) : null;
  const email: EmailCheck = {
    delivered: send.delivered,
    openRate: rate(send.opened),
    clickRate: rate(send.clicked),
    replyRate: rate(send.replied),
    peerOpenRate,
    peers: peers.length,
  };
  const base = { key: "email" as const, question: "Did the email land?", source: SENDS };
  if (!send.delivered) return { email, check: { ...base, ran: false, result: null, detail: "The export has no delivered count" } };
  const open = email.openRate;
  if (open == null || peerOpenRate == null)
    return {
      email,
      check: {
        ...base, ran: false, result: null,
        detail: `${int(send.delivered)} delivered${open != null ? `, ${Math.round(open * 100)}% opened` : ""}. No earlier ${send.tool} sends to compare with`,
      },
    };
  return {
    email,
    check: {
      ...base, ran: true, result: dir((open - peerOpenRate) / peerOpenRate, EMAIL_NO_CHANGE),
      detail: `${Math.round(open * 100)}% opened, against ${Math.round(peerOpenRate * 100)}% for earlier ${send.tool} sends (median)`,
    },
  };
}

function targetedKeys(send: SendRecord): Set<string> | null {
  return send.audience === "chosen-boards" && send.boards?.length ? new Set(send.boards.map(boardKey)) : null;
}

/** A board-day's return rate for one window, by the tracker's published
    rule: teachers seen in the last N school days ÷ teachers seen since Aug 1,
    that base capped at the board's classroom teachers, the rate capped at
    100%. The tracker's download gives counts (`n1`…); an older layout gave
    the rate itself (`d1`…), which is used as given. Null when either part
    is missing or the base is zero. */
export function returnRate(r: CstBoardDay, window: 1 | 5 | 10 | 20): number | null {
  const n = r[`n${window}` as "n1"];
  if (n != null) {
    const seen = r.nAug1;
    if (seen == null) return null;
    const base = r.classrooms != null ? Math.min(seen, r.classrooms) : seen;
    return base > 0 ? Math.min(1, n / base) : null;
  }
  return r[`d${window}` as "d1"] ?? null;
}

/** Check 2: CST's 1-day return rate per school day, five days either side. */
export function dailyReturn(send: SendRecord, d: ImpactData | null = weeklySource()): { daily: DailyCheck | null; why?: string } {
  const rows = d?.cst?.rows ?? [];
  if (!rows.length) return { daily: null, why: "No return-rate tracker history yet. Load the tracker download on Data Import, daily if you can." };
  if (!send.date) return { daily: null, why: "No send date." };
  const only = targetedKeys(send);
  const byDate = new Map<string, { w: number; x: number }>();
  for (const r of rows) {
    const d1 = returnRate(r, 1);
    if (d1 == null || (only && !only.has(boardKey(r.board)))) continue;
    const w = r.classrooms ?? 1;
    const a = byDate.get(r.date) ?? { w: 0, x: 0 };
    byDate.set(r.date, { w: a.w + w, x: a.x + d1 * w });
  }
  const days = [...byDate.keys()].filter((x) => isSchoolDay(x, d?.calendar)).sort();
  // About two school weeks either side, so a tracker day weeks away from
  // the send never stands in for the days around it.
  const lo = iso(addDays(fromIso(send.date), -14));
  const hi = iso(addDays(fromIso(send.date), 14));
  const before = days.filter((x) => x >= lo && x < send.date!).slice(-DAILY_DAYS);
  const after = days.filter((x) => x >= send.date! && x < hi).slice(0, DAILY_DAYS);
  if (before.length < DAILY_MIN_DAYS || after.length < DAILY_MIN_DAYS)
    return {
      daily: null,
      why: `The tracker history has ${before.length} school day${before.length === 1 ? "" : "s"} in the two weeks before the send and ${after.length} in the two weeks after; at least ${DAILY_MIN_DAYS} each side are needed.`,
    };
  const rate = (x: string) => byDate.get(x)!.x / byDate.get(x)!.w;
  const bars = [...before.map((x) => ({ date: x, rate: rate(x), after: false })), ...after.map((x) => ({ date: x, rate: rate(x), after: true }))];
  return {
    daily: {
      bars,
      before: mean(before.map(rate)),
      after: mean(after.map(rate)),
      boards: only ? "targeted" : "province",
    },
  };
}

/** Check 4: active-teacher growth (as a share of logged-in) in the chosen
    boards against every other board, between the Ministry snapshots either
    side of the send. */
export function targetedVsRest(send: SendRecord, d: ImpactData | null = weeklySource()): { boards: BoardsCheck | null; why?: string } {
  if (!send.audience) return { boards: null, why: "Who it went to isn't set. Set Sent to on Data Import." };
  if (send.audience !== "chosen-boards") return { boards: null, why: "Went to every board, so there's no group that didn't get it. Choose boards when adding a send to get this check." };
  const only = targetedKeys(send);
  if (!only) return { boards: null, why: "No boards chosen for this send. Pick them on Data Import." };
  const r = d?.boards;
  if (!r || !send.date) return { boards: null, why: "No Ministry report loaded." };
  let before = -1;
  r.dates.forEach((x, i) => {
    if (x < send.date!) before = i;
  });
  const after = r.dates.findIndex((x) => x >= send.date!);
  if (before < 0) return { boards: null, why: `The Ministry report starts ${fmtShort(r.dates[0])}, after this send.` };
  if (after < 0) return { boards: null, why: "The Ministry report has no snapshot after this send yet." };
  const switched = new Set(onboardEvents(r).filter((e) => e.date > r.dates[before] && e.date <= r.dates[after]).map((e) => e.board));
  const g = { in: { d: 0, base: 0, n: 0 }, out: { d: 0, base: 0, n: 0 } };
  const seen = new Set<string>();
  for (const b of r.boards) {
    if (switched.has(b.name)) continue;
    const f0 = b.figures[before];
    const f1 = b.figures[after];
    const k = boardKey(b.name);
    if (only.has(k)) seen.add(k);
    if (f0?.teacherActive == null || f1?.teacherActive == null || !f0.teacherLoggedIn) continue;
    const grp = only.has(k) ? g.in : g.out;
    grp.d += f1.teacherActive - f0.teacherActive;
    grp.base += f0.teacherLoggedIn;
    grp.n++;
  }
  const unmatched = (send.boards ?? []).filter((n) => !seen.has(boardKey(n)));
  if (!g.in.n || !g.out.n) return { boards: null, why: "None of the chosen boards has figures in both Ministry snapshots." };
  return {
    boards: {
      from: r.dates[before],
      to: r.dates[after],
      targeted: { n: g.in.n, growth: g.in.d / g.in.base },
      rest: { n: g.out.n, growth: g.out.d / g.out.base },
      excluded: [...switched],
      unmatched,
    },
  };
}

/** Check 5: first-time openers of the featured course (Ministry tab 4) in the
    snapshot after the send, against the mean of the weeks before. */
export function courseLift(send: SendRecord, d: ImpactData | null = weeklySource()): { course: CourseCheck | null; why?: string } {
  if (!send.featuredCourse) return { course: null, why: "This send didn't feature a course. Pick one when adding a send to get this check." };
  const r = d?.boards;
  const row = r?.resources.find((x) => !x.total && `${x.level} · ${x.course}` === send.featuredCourse);
  if (!r || !row) return { course: null, why: `${send.featuredCourse} isn't in the Ministry report.` };
  if (!send.date) return { course: null, why: "No send date." };
  const delta = (i: number) => (i >= 1 && row.values[i] != null && row.values[i - 1] != null ? row.values[i]! - row.values[i - 1]! : null);
  const at = r.dates.findIndex((x) => x >= send.date!);
  if (at < 0) return { course: null, why: "The Ministry report has no snapshot after this send yet." };
  const prior: number[] = [];
  for (let i = at - 1; i >= 1 && prior.length < EXPECTED_WEEKS; i--) {
    const x = delta(i);
    if (x != null) prior.push(x);
  }
  const actual = delta(at);
  if (actual == null || prior.length < 2)
    return { course: null, why: `The Ministry report starts ${fmtShort(r.dates[0])}, so there are too few weeks before this send to compare with.` };
  const bars: CourseBar[] = [];
  for (let i = Math.max(1, at - EXPECTED_WEEKS); i <= Math.min(r.dates.length - 1, at + 1); i++) {
    const x = delta(i);
    if (x != null) bars.push({ date: r.dates[i], value: x, isSend: i === at });
  }
  return { course: { course: send.featuredCourse, bars, expected: mean(prior), actual, weeksBefore: prior.length } };
}

export function sendDetail(id: string, data: ImpactData | null = weeklySource()): SendDetail | null {
  const send = (data?.base ?? data)?.sends?.find((s) => s.id === id);
  if (!send) return null;
  const region = regionOf(send);
  const d = regionData(data, region);
  const verdict = sendVerdict(send, d);
  // The tracker and the Ministry report are Ontario's: an Alberta send isn't
  // checked against them; a Canada send is, on its Ontario teachers.
  const ontarioOnly = region === "alberta" ? "Ontario data only (Ministry report, CST tracker), so it isn't checked for an Alberta send" : null;
  const { check: c1, email } = emailCheck(send, d?.sends ?? []);
  const why: SendDetail["why"] = {};
  const teachersOnly = verdict.kind === "not-teachers";
  const notTeachers = "Went to principals or board admins, so it isn't checked against teacher activity";
  const sameWeek = verdict.flags.length && verdict.kind === "cant-tell" && verdict.exp?.ok ? ` · same week: ${verdict.flags.join(", ").toLowerCase()}` : "";

  const { daily, why: dWhy } = teachersOnly
    ? { daily: null, why: notTeachers }
    : ontarioOnly
      ? { daily: null, why: ontarioOnly }
      : dailyReturn(send, d);
  if (dWhy) why.daily = dWhy;
  const c2: Check = daily
    ? {
        key: "daily", question: "Back in the days after?", source: CST, ran: true,
        result: dir((daily.after! - daily.before!) / daily.before!, DAILY_NO_CHANGE),
        detail: `${(daily.after! * 100).toFixed(1)}% back per school day after, vs ${(daily.before! * 100).toFixed(1)}% before${sameWeek}`,
      }
    : { key: "daily", question: "Back in the days after?", source: CST, ran: false, result: null, detail: dWhy! };

  const e = verdict.exp;
  const c3: Check = teachersOnly
    ? { key: "weekly", question: "More teachers that week?", source: PBI, ran: false, result: null, detail: notTeachers }
    : e?.ok
      ? {
          key: "weekly", question: "More teachers that week?", source: PBI, ran: true, result: e.direction,
          detail: `${e.liftTeachers! >= 0 ? "+" : "−"}${int(Math.abs(e.liftTeachers!))} teachers vs expected (${pctText(e.lift!)} share)${sameWeek}`,
        }
      : { key: "weekly", question: "More teachers that week?", source: PBI, ran: false, result: null, detail: e?.reason ?? verdict.sentence };
  if (!teachersOnly && !e?.ok) why.weekly = e?.reason ?? verdict.sentence;

  const { boards, why: bWhy } = teachersOnly
    ? { boards: null, why: notTeachers }
    : ontarioOnly
      ? { boards: null, why: ontarioOnly }
      : targetedVsRest(send, d);
  if (bWhy) why.boards = bWhy;
  const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 1000) / 10)}%`;
  const c4: Check = boards
    ? {
        key: "boards", question: "Its boards vs the rest?", source: MINISTRY, ran: true,
        result: dir(boards.targeted.growth - boards.rest.growth, BOARD_GAP_MIN),
        detail: `${pts(boards.targeted.growth)} vs ${pts(boards.rest.growth)} in other boards${sameWeek}`,
      }
    : { key: "boards", question: "Its boards vs the rest?", source: MINISTRY, ran: false, result: null, detail: bWhy! };

  const { course, why: cWhy } = teachersOnly
    ? { course: null, why: notTeachers }
    : ontarioOnly
      ? { course: null, why: ontarioOnly }
      : courseLift(send, d);
  if (cWhy) why.course = cWhy;
  const c5: Check = course
    ? {
        key: "course", question: "Featured course used more?", source: MINISTRY, ran: true,
        result: dir((course.actual - course.expected) / (course.expected || 1), COURSE_NO_CHANGE),
        detail: `${course.actual - course.expected >= 0 ? "+" : "−"}${int(Math.abs(course.actual - course.expected))} teachers vs expected${course.weeksBefore < EXPECTED_WEEKS ? ` (only ${course.weeksBefore} weeks before)` : ""}${sameWeek}`,
      }
    : { key: "course", question: "Featured course used more?", source: MINISTRY, ran: false, result: null, detail: cWhy! };

  return { send, verdict, checks: [c1, c2, c3, c4, c5], email, daily, boards, course, why };
}

/* --- Charts and lists -------------------------------------------------------------- */

export interface AroundWeek {
  week: string;
  complete: boolean;
  isSend: boolean;
  wau: number | null;
  expectedWau: number | null;
  newActive: number | null;
  expectedNew: number | null;
  daysOff: string[];
  /** Onboarding drip emails delivered that week, where two exports bracket it. */
  drip: number | null;
}

/** The weeks around a send, in the send's own region. */
export function sendWeeks(send: SendRecord, d: ImpactData | null = weeklySource()): AroundWeek[] {
  return send.date ? weeksAround(weekOf(send.date), regionData(d, regionOf(send))) : [];
}

/** About eight weeks around a send week, each with its own expected level. */
export function weeksAround(week: string, d: ImpactData | null = weeklySource(), before = 5, after = 2): AroundWeek[] {
  const series = weeklySeries(d);
  const at = series.findIndex((p) => p.week === week);
  if (at < 0) return [];
  const drip = dripWeekly(d);
  return series.slice(Math.max(0, at - before), at + after + 1).filter((p) => p.school || p.week === week).map((p) => {
    const e = p.complete ? expectation(p.week, d) : null;
    return {
      week: p.week,
      complete: p.complete,
      isSend: p.week === week,
      wau: p.wau,
      expectedWau: e?.ok ? e.expectedWau : null,
      newActive: p.newActive,
      expectedNew: e?.ok ? e.expectedNew : null,
      daysOff: p.daysOff.map((x) => x.name),
      drip: drip.find((x) => x.week === p.week)?.delivered ?? null,
    };
  });
}

export interface DripWeek { week: string; from: string; to: string; delivered: number; byStage: Record<string, number> }

/** Onboarding drip emails delivered between consecutive exports, credited to
    the week of the later one. Exports of different report layouts aren't
    differenced. */
export function dripWeekly(d: ImpactData | null = weeklySource()): DripWeek[] {
  const snaps: DripSnapshot[] = [...(d?.drip ?? [])].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const out: DripWeek[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const a = snaps[i - 1];
    const b = snaps[i];
    if (a.layout !== b.layout) continue;
    const byStage: Record<string, number> = {};
    let delivered = 0;
    for (const e of b.emails) {
      const was = a.emails.find((x) => x.key === e.key)?.delivered ?? 0;
      const n = Math.max(0, (e.delivered ?? 0) - was);
      byStage[e.stage] = (byStage[e.stage] ?? 0) + n;
      delivered += n;
    }
    out.push({ week: weekOf(b.asOf), from: a.asOf, to: b.asOf, delivered, byStage });
  }
  return out;
}

export interface SendRow {
  send: SendRecord;
  verdict: Verdict;
  openRate: number | null;
  clickRate: number | null;
}

/** Every send in every region, newest first; undated sends last. Each is
    judged in its own region. */
export function allSends(d: ImpactData | null = weeklySource()): SendRow[] {
  return [...(d?.sends ?? [])]
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .map((s) => ({
      send: s,
      verdict: sendVerdict(s, d),
      openRate: s.delivered && s.opened != null ? s.opened / s.delivered : null,
      clickRate: s.delivered && s.clicked != null ? s.clicked / s.delivered : null,
    }));
}

/** Sends in the last few weeks of Power BI data, newest first. */
export function recentSends(d: ImpactData | null = weeklySource(), weeks = RECENT_WEEKS): SendRow[] {
  const last = lastOf(weeklySeries(d));
  if (!last) return [];
  const from = iso(addDays(fromIso(last.week), -7 * weeks));
  // The region the view is of: the Overview's region switch.
  const region = d?.region ?? "ontario";
  return allSends(d).filter((r) => r.send.date && r.send.date >= from && regionOf(r.send) === region);
}

export interface Funnel {
  classroom: number | null;
  loggedIn: number | null;
  licensed: number | null;
  activeYtd: number | null;
  activeWeek: number | null;
  /** The week "active last week" is. */
  week: string | null;
  boardsAsOf: string | null;
  /** Boards with no classroom figure, left out of the sums. */
  leftOut: string[];
  loggedInOfClassroom: number | null;
  ytdOfLoggedIn: number | null;
  weekOfLoggedIn: number | null;
}

/** Classroom teachers → logged in → active this year → active last complete week. */
export function funnel(d: ImpactData | null = weeklySource()): Funnel {
  const snap: PbiBoardSnapshot | undefined = lastOf(d?.powerbi?.boards);
  const all = snap ? pbiTotals(snap) : null;
  // Classroom teachers exist for Ontario's boards only, so outside Ontario
  // the funnel starts at logged in.
  const t = all && all.outside ? { ...all, classroomTeachers: 0 } : all;
  const weeks = weeklySeries(d);
  const lastDone = [...weeks].reverse().find((p) => p.complete && p.wau != null);
  const ytd = [...weeks].reverse().find((p) => p.activeYtd != null);
  return {
    classroom: t?.classroomTeachers || null,
    loggedIn: t?.loggedIn ?? null,
    licensed: t?.licensed ?? null,
    activeYtd: ytd?.activeYtd ?? null,
    activeWeek: lastDone?.wau ?? null,
    week: lastDone?.week ?? null,
    boardsAsOf: snap?.asOf ?? null,
    leftOut: t?.leftOut ?? [],
    loggedInOfClassroom: t && t.classroomTeachers ? t.loggedIn / t.classroomTeachers : null,
    ytdOfLoggedIn: t?.loggedIn && ytd?.activeYtd != null ? ytd.activeYtd / t.loggedIn : null,
    weekOfLoggedIn: t?.loggedIn && lastDone?.wau != null ? lastDone.wau / t.loggedIn : null,
  };
}

export interface RoomRow { name: string; classroom: number; loggedIn: number; gap: number }

/** Boards with the most classroom teachers not yet logged in. */
export function roomToGrow(n = 5, d: ImpactData | null = weeklySource()): RoomRow[] {
  // Classroom teachers per board exist for Ontario only.
  if (d?.region && d.region !== "ontario") return [];
  const snap = lastOf(d?.powerbi?.boards);
  return (snap?.boards ?? [])
    .filter((b) => b.classroomTeachers != null && b.loggedInTeachers != null)
    .map((b) => ({ name: b.name, classroom: b.classroomTeachers!, loggedIn: b.loggedInTeachers!, gap: Math.max(0, b.classroomTeachers! - b.loggedInTeachers!) }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, n);
}

export interface OverviewWeek {
  week: string;
  complete: boolean;
  wau: number | null;
  newActive: number | null;
  cameBack: number | null;
  sends: { name: string; tool: SendTool }[];
  switchOns: string[];
  daysOff: string[];
}

/** The school year's weeks for the Overview chart, from August. */
export function overviewWeeks(d: ImpactData | null = weeklySource()): OverviewWeek[] {
  return weeklySeries(d)
    .filter((p) => p.week >= SCHOOL_YEAR_FROM)
    .map((p) => ({
      week: p.week,
      complete: p.complete,
      wau: p.wau,
      newActive: p.newActive,
      cameBack: p.cameBack,
      sends: p.sends.map((s) => ({ name: s.name, tool: s.tool })),
      switchOns: p.switchOns.map((e) => e.board),
      daysOff: p.daysOff.map((e) => e.name),
    }));
}

export interface AsOf { label: string; date: string | null }

/** How fresh each source is, for page headers. */
export function dataAsOf(d: ImpactData | null = weeklySource()): AsOf[] {
  const sends = (d?.sends ?? []).map((s) => s.date).filter(Boolean).sort() as string[];
  return [
    { label: d?.region && d.region !== "ontario" ? `Power BI · ${REGION_LABEL[d.region]}` : "Power BI", date: d?.powerbi?.exportedOn ?? lastOf(d?.powerbi?.boards)?.asOf ?? null },
    { label: "Ministry report", date: lastOf(d?.boards?.dates) ?? null },
    { label: "Return rate tracker", date: d?.cst?.asOf ?? null },
    { label: "Newest send", date: lastOf(sends) ?? null },
  ];
}

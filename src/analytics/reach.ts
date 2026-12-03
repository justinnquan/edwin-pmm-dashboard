/* ===========================================================================
   /analytics — BOARDS: WHERE SHOULD THE NEXT SEND AIM? (v0.6.0)
   The Boards page over the newest Power BI board file of a region, joined
   to CST's return-rate tracker by board name.

   Two bases for "not yet logged in":
   - classroom teachers (Grade 1–8 classrooms + secondary FTE): Ontario only,
     the reach base Justin chose. Boards with no classroom figure are left
     out of it.
   - licensed teachers: every region. Licences outnumber classroom teachers,
     so the two give different pictures; the page says so.

   Pure functions with the data as an argument, like impact.ts, so
   scripts/parse-test.ts can run them on planted data.
=========================================================================== */
import type { CstBoardDay, PbiBoard, Region } from "../data/schema";
import { boardKey } from "../data/file/boardNames";
import { pbiTotals } from "./importChecks";
import { REGION_LABEL, REGIONS, returnRate, weeklySource, type ImpactData } from "./impact";
import { int } from "./format";
import { reachRate } from "./returns";
import { fmtShort } from "../lib/dates";

export type ReachBase = "classroom" | "licensed";

/** Licensed teachers per classroom teacher below which a board counts as
    not set up yet (a switch-on still to come). A judgement, not calibrated. */
export const NOT_SET_UP_SHARE = 0.05;
/** Classroom teachers a board needs before it is called "not set up". */
const NOT_SET_UP_MIN = 100;
/** How many boards the gap chart shows. */
export const TOP_BOARDS = 12;

const lastOf = <T,>(a: readonly T[] | undefined | null): T | undefined => (a && a.length ? a[a.length - 1] : undefined);
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Regions with a board file, for the Boards page's region switch. */
export function regionsWithBoards(d: ImpactData | null = weeklySource()): Region[] {
  const base = d?.base ?? d;
  return REGIONS.filter((r) => !!(r === "ontario" ? base?.powerbi : base?.powerbiRegions?.[r])?.boards.length);
}

/** Classroom-teacher figures exist for Ontario's boards only. */
export const canUseClassroom = (region: Region) => region === "ontario";

export interface BoardRowView {
  name: string;
  /** False for an account outside Ontario (the Canada / Alberta layout). */
  ontario: boolean;
  licensed: number | null;
  classroom: number | null;
  loggedIn: number | null;
  /** The base the share and gap are measured against. */
  base: number | null;
  share: number | null;
  /** Base minus logged in, floored at 0. Null where there's no base. */
  gap: number | null;
  /** CST: teachers back in the last N school days, as a share (the tracker's rule). */
  back1: number | null;
  back5: number | null;
  back10: number | null;
  back20: number | null;
  /** CST: teachers seen since Aug 1, as a share of classroom teachers. */
  reach: number | null;
  /** CST: daily and weekly over monthly actives, only when the file carries them. */
  dauMau: number | null;
  wauMau: number | null;
  tier: string | null;
  lead: string | null;
}

export interface Tile { value: string; label: string }
export interface HistBin { label: string; n: number; tone: "low" | "midLow" | "midHigh" | "high" | "over" }
export interface Note { title: string; body: string }

export interface BoardsView {
  region: Region;
  base: ReachBase;
  asOf: string | null;
  /** Ontario boards plus accounts outside Ontario, sorted by gap. */
  rows: BoardRowView[];
  top: BoardRowView[];
  tiles: Tile[];
  hist: HistBin[];
  notes: Note[];
  cstAsOf: string | null;
  /** CST rows whose board name matched no Power BI board. */
  cstUnmatched: string[];
  /** Whether any row carries DAU/MAU or WAU/MAU (not in the tracker's download). */
  stickiness: boolean;
}

/** CST's newest day per board, keyed by board name. */
function cstLatest(rows: CstBoardDay[] | undefined): { asOf: string | null; byKey: Map<string, CstBoardDay> } {
  const byKey = new Map<string, CstBoardDay>();
  let asOf: string | null = null;
  for (const r of rows ?? []) {
    const k = boardKey(r.board);
    const had = byKey.get(k);
    if (!had || r.date >= had.date) byKey.set(k, r);
    if (!asOf || r.date > asOf) asOf = r.date;
  }
  return { asOf, byKey };
}

function rowOf(b: PbiBoard, base: ReachBase, cst: Map<string, CstBoardDay> | null): BoardRowView {
  const ontario = !b.outsideOntario;
  const denom = base === "classroom" ? b.classroomTeachers : b.licensedTeachers;
  const li = b.loggedInTeachers;
  const c = ontario && cst ? cst.get(boardKey(b.name)) : undefined;
  return {
    name: b.name,
    ontario,
    licensed: b.licensedTeachers,
    classroom: ontario ? b.classroomTeachers : null,
    loggedIn: li,
    base: denom ?? null,
    share: denom && li != null ? li / denom : null,
    gap: denom != null && li != null ? Math.max(0, denom - li) : null,
    back1: c ? returnRate(c, 1) : null,
    back5: c ? returnRate(c, 5) : null,
    back10: c ? returnRate(c, 10) : null,
    back20: c ? returnRate(c, 20) : null,
    reach: c ? reachRate(c) : null,
    dauMau: c?.dauMau ?? null,
    wauMau: c?.wauMau ?? null,
    tier: c?.tier ?? null,
    lead: c?.lead ?? null,
  };
}

const BINS: { label: string; lo: number; hi: number; tone: HistBin["tone"] }[] = [
  { label: "Under 25%", lo: 0, hi: 0.25, tone: "low" },
  { label: "25–50%", lo: 0.25, hi: 0.5, tone: "midLow" },
  { label: "50–75%", lo: 0.5, hi: 0.75, tone: "midHigh" },
  { label: "75–100%", lo: 0.75, hi: 1, tone: "high" },
  { label: "100%+", lo: 1, hi: Infinity, tone: "over" },
];

/** The Boards page for one region and base. Null when the region has no board file. */
export function boardsView(region: Region, wanted: ReachBase, data: ImpactData | null = weeklySource()): BoardsView | null {
  const base0 = data?.base ?? data;
  const pb = region === "ontario" ? base0?.powerbi : base0?.powerbiRegions?.[region];
  const snap = lastOf(pb?.boards);
  if (!snap) return null;
  const base: ReachBase = canUseClassroom(region) ? wanted : "licensed";
  // CST is Ontario's; it joins to Ontario boards in Ontario and Canada.
  const cstOn = region !== "alberta";
  const cst = cstOn ? cstLatest(base0?.cst?.rows) : { asOf: null, byKey: new Map<string, CstBoardDay>() };

  const all = snap.boards.map((b) => rowOf(b, base, cstOn ? cst.byKey : null));
  const measured = all.filter((r) => r.gap != null);
  const rows = [...measured].sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name));
  // Boards with no base go to the end, unranked.
  rows.push(...all.filter((r) => r.gap == null).sort((a, b) => a.name.localeCompare(b.name)));

  const totGap = measured.reduce((s, r) => s + r.gap!, 0);
  const top5 = rows.slice(0, 5).reduce((s, r) => s + (r.gap ?? 0), 0);
  const totals = pbiTotals(snap);
  const licensedAll = snap.boards.reduce((s, b) => s + (b.licensedTeachers ?? 0), 0);
  const loggedAll = snap.boards.reduce((s, b) => s + (b.loggedInTeachers ?? 0), 0);
  const top5Share = totGap ? top5 / totGap : 0;
  const where = region === "ontario" ? "province-wide" : `across ${REGION_LABEL[region]}`;
  const tiles: Tile[] =
    base === "classroom"
      ? [
          { value: int(totGap), label: "classroom teachers short of one login each, counting only boards below 100%" },
          { value: pct(top5Share), label: "of that gap is in just five boards" },
          {
            value: totals.classroomTeachers ? pct(totals.loggedIn / totals.classroomTeachers) : "—",
            label: "logged in, as a share of classroom teachers province-wide",
          },
        ]
      : [
          { value: int(totGap), label: "licensed teachers have never logged in" },
          { value: pct(top5Share), label: `of them are in just five ${region === "ontario" ? "boards" : "boards or accounts"}` },
          { value: licensedAll ? pct(loggedAll / licensedAll) : "—", label: `of licensed teachers have logged in, ${where}` },
        ];

  const hist = BINS.map((b) => ({
    label: b.label,
    tone: b.tone,
    n: measured.filter((r) => r.share != null && r.share >= b.lo && r.share < b.hi).length,
  }));

  const notes: Note[] = [];
  const onBoards = snap.boards.filter((b) => !b.outsideOntario);
  if (region === "ontario" && totals.classroomTeachers && totals.licensed > totals.classroomTeachers) {
    const ratio = totals.licensed / totals.classroomTeachers;
    notes.push({
      title: `Licences outnumber classroom teachers ${ratio.toFixed(1)} to 1`,
      body: `${int(totals.licensed)} licences against ${int(totals.classroomTeachers)} classroom teachers. Many licences belong to people who don't have their own class, which is why the two comparisons give such different pictures.`,
    });
  }
  if (region !== "alberta") {
    const notSetUp = onBoards.filter(
      (b) =>
        b.classroomTeachers != null &&
        b.classroomTeachers >= NOT_SET_UP_MIN &&
        (b.licensedTeachers ?? 0) < b.classroomTeachers * NOT_SET_UP_SHARE
    );
    for (const b of notSetUp.slice(0, 3))
      notes.push({
        title: `${b.name} is not set up yet`,
        body: `${int(b.licensedTeachers ?? 0)} licences for ${int(b.classroomTeachers)} classroom teachers. When it is switched on, expect a jump in logins that no campaign caused.`,
      });
  }
  if (region !== "alberta") {
    notes.push(
      cst.asOf
        ? {
            title: "Return rates come from CST",
            body: `The tracker columns are Ken's tracker as of ${fmtShort(cst.asOf)}. 1 to 20 days: teachers back in that many school days, as a share of teachers seen since Aug 1 (capped at the board's classrooms). Since Aug 1: teachers seen, as a share of classroom teachers. Ontario boards only.`,
          }
        : {
            title: "Return rates come from CST",
            body: "Load Ken's tracker on Data Import to fill the return-rate, tier and success-lead columns. Ontario boards only.",
          }
    );
  }
  if (base === "classroom" && totals.leftOut.length)
    notes.push({
      title: `${totals.leftOut.length === 1 ? "One board is" : `${int(totals.leftOut.length)} boards are`} left out`,
      body: `${totals.leftOut.join(", ")} ${totals.leftOut.length === 1 ? "has" : "have"} no classroom count, so ${totals.leftOut.length === 1 ? "it appears" : "they appear"} at the bottom of the table and not in the chart.`,
    });
  if (region !== "ontario")
    notes.push({
      title: "Licensed teachers only",
      body:
        region === "canada"
          ? "Classroom-teacher counts exist for Ontario's boards only, so Canada is measured against licensed teachers. The rows are Ontario's boards plus Power BI's accounts in every other province."
          : "Classroom-teacher counts exist for Ontario's boards only, so Alberta is measured against licensed teachers.",
    });

  const unmatched: string[] = [];
  if (cstOn && cst.byKey.size) {
    const keys = new Set(onBoards.map((b) => boardKey(b.name)));
    for (const [k, r] of cst.byKey) if (!keys.has(k)) unmatched.push(r.board);
  }

  return {
    region,
    base,
    asOf: snap.asOf,
    rows,
    top: rows.filter((r) => r.gap != null && r.gap > 0).slice(0, TOP_BOARDS),
    tiles,
    hist,
    notes,
    cstAsOf: cstOn ? cst.asOf : null,
    cstUnmatched: unmatched.sort(),
    stickiness: all.some((r) => r.dauMau != null || r.wauMau != null),
  };
}

export type BoardSortKey =
  | "name" | "licensed" | "classroom" | "loggedIn" | "share" | "gap"
  | "tier" | "lead" | "back1" | "back5" | "back10" | "back20" | "reach" | "dauMau" | "wauMau";

/** Sort the table; rows missing the sorted value always go last. */
export function sortBoardRows(rows: BoardRowView[], key: BoardSortKey, desc: boolean): BoardRowView[] {
  const val = (r: BoardRowView): string | number | null => r[key];
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
    return desc ? -c : c;
  });
}

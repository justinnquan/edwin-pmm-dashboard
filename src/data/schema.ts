/* ===========================================================================
   /data — TYPED SCHEMA
   The contract every layer above /data honours. Swapping the synthetic
   generator for a real adapter must keep these shapes intact.
=========================================================================== */

/** The five product metrics campaigns can affect and the UI can label. */
export type Metric =
  | "wau"
  | "resourceOpens"
  | "assignmentsCreated"
  | "classesCreated"
  | "ahaUsers";

/** Every numeric field on a daily row the analytics layer may sum. */
export type SummableMetric =
  | "provisioned"
  | "dailyActive"
  | "wau"
  | "resourceOpens"
  | "classesCreated"
  | "assignmentsCreated"
  | "ahaUsers"
  | "retentionW4"
  /** Teachers logging in for the first time in the trailing 7 days — the
      same rolling-week shape as wau, so the two chart on one timeline. */
  | "newLogins"
  /** Distinct teachers active at any point so far this school year — a
      running total that only rises. Not a weekly figure, and never one to
      compare with weekly actives or the monthly-active OKR. */
  | "activeYtd"
  /** Teachers active for the first time this school year in the trailing
      7 days: the week-on-week difference of activeYtd. */
  | "newActive";

export interface Cell {
  id: number;
  province: string;
  grade: string;
  subject: string;
  weight: number;
  engagement: number;
}

/** Which cells a campaign was aimed at. An omitted or empty dimension means
    "all values of it", so `{}` targets the whole platform.

    This is a serializable description rather than a predicate because real
    campaign targeting arrives as data — Pardot list criteria, a CSV column —
    not as code. The data source compiles it into a predicate once. */
export interface TargetSpec {
  province?: string[];
  grade?: string[];
  subject?: string[];
}

export interface CampaignDef {
  id: string;
  name: string;
  type: string;
  channel: string;
  launch: string;
  audience: string;
  targetSpec: TargetSpec;
  sends: number;
  openRate: number;
  clickRate: number;
  /** PMM-authored objective declared before send — the metric this campaign set
      out to move. Survives the real-data swap (unlike `effects`). */
  objectiveMetric: Metric;
  /** Generator ground truth. NEVER read above /data — it will not exist in real
      data. The analytics layer must recover effect size from the data alone. */
  effects: Partial<Record<Metric, number>>;
  halfLife: number;
}

export interface Release {
  date: string;
  name: string;
}

export interface DailyRow {
  date: string;
  cellId: number;
  provisioned: number;
  dailyActive: number;
  wau: number;
  resourceOpens: number;
  classesCreated: number;
  assignmentsCreated: number;
  ahaUsers: number;
  retentionW4: number;
  /** NaN where the source has no figure for the week — the first week of a
      running total that did not start at zero — so it sums to "no data"
      rather than a confident zero. Likewise newActive. */
  newLogins: number;
  activeYtd: number;
  newActive: number;
}

export interface SeriesPoint {
  date: string;
  /** Null on a day the source has no actual for — a school year not yet
      published — while its prior-year baseline can still be drawn. */
  value: number | null;
  baseline: number | null;
}

export interface Filters {
  province: string;
  grade: string;
  subject: string;
}

/** Result of a before/after campaign impact calculation, discriminated on state. */
export type CampaignImpact =
  | { state: "out-of-segment"; n: number }
  | { state: "insufficient-window"; n: number; elapsed: number; needed: number }
  | { state: "insufficient-n"; n: number }
  | { state: "insufficient-volume"; n: number; active: number }
  | { state: "no-baseline"; n: number }
  | {
      state: "ok";
      n: number;
      adjusted: number;
      raw: number;
      expected: number;
      material: boolean;
      se: number; // standard error of the adjusted change (delta method)
      threshold: number; // the bar it had to clear: max(MATERIALITY, Z × se)
      pre: number;
      post: number;
      bPre: number;
      bPost: number;
    };

/* ===========================================================================
   THE DATA CONTRACT
   Everything above /data reaches its data through this interface and nothing
   else. A real adapter satisfies it; the synthetic generator satisfies it; no
   consumer can tell which one it has.
=========================================================================== */

/** A campaign as the app is allowed to see it. Structurally omits `effects`
    and `halfLife` — the generator's answer key — so reading them above /data
    is a compile error rather than something code review has to catch. */
export interface PublicCampaign {
  id: string;
  name: string;
  type: string;
  channel: string;
  launch: string;
  audience: string;
  sends: number;
  opens: number;
  clicks: number;
  openRate: number;
  clickRate: number;
  objectiveMetric: Metric;
  targetSpec: TargetSpec;
  /** Compiled from `targetSpec` by the source. */
  target: (c: Cell) => boolean;
}

/** What this source can actually answer, so the UI can caveat honestly rather
    than presenting a modelled figure as a measured one. */
export interface Coverage {
  /** False where a column is absent from the source and the metric is unavailable. */
  metrics: Record<SummableMetric, boolean>;
  /** True when de-duplicated campaign reach is real rather than unavailable. */
  reach: boolean;

  /** True when `reach` is a delivered-recipients count standing in for a real
      teacher-level figure. Usable as a sample size, but the two populations
      cannot be reconciled without an identity join, so it must be labelled as
      recipients wherever it is shown. */
  reachIsRecipients: boolean;
  /** True when provisioned seats are measured per cell rather than allocated
      from a population-level figure by segment weight. */
  perCellSeats: boolean;
  /** Days of history available. Below YOY_LAG + window, no seasonal baseline
      can be computed and every adjusted figure must degrade to unavailable. */
  historyDays: number;

  /** True when `seatsOn` returns a genuine stock — teachers who hold a licence
      right now — rather than a cumulative counter that only ever grows.

      This gates real arithmetic, not copy. A cumulative "teachers who have ever
      logged in" column looks like a denominator and is not one: it never sheds
      anyone, so every rate built on it falls week after week no matter what
      behaviour does, and the year-over-year rescale it feeds becomes nonsense.
      When this is false, rates over seats are reported unavailable and the
      rescale is skipped. */
  seatsAreStock: boolean;

  /** True when there is enough history for a prior-year comparison. When false
      every seasonally-adjusted figure must be suppressed rather than shown
      alongside a raw one, because a raw before/after in a K-12 product says
      more about the month than about the campaign. */
  canAdjust: boolean;

  /** The grain the source was supplied at. Weekly data is step-expanded to
      days, which drives the within-window variance to ~0 — so the uncertainty
      band must be suppressed rather than printed as a falsely tiny "± 0.1%". */
  grain: "daily" | "weekly";

  /** How the seat figure should be described wherever it appears. */
  seatsLabel: string;

  /** Set when the source deliberately has no prior year — a new population
      kept apart from the last one — with the reason. Absent means any
      missing prior year is simply missing. */
  standalone?: string;
}

/* --- Board uptake ---------------------------------------------------------
   The province's weekly report breaks usage down by school board. It is a
   different shape from the daily rows — one figure per board per snapshot,
   all running totals for the school year — so it travels beside them rather
   than being forced into cells. Plain data only: /analytics derives from it. */

/** One board's figures on one snapshot date. Null where the report has none. */
export interface BoardFigures {
  /** Every licensed account on the board, teachers and non-teachers. */
  boardUsers: number | null;
  boardActive: number | null;
  /** Teacher accounts. Does not reconcile with the province's licensed-teacher
      total, so it is never used as a denominator. */
  teacherUsers: number | null;
  /** Teachers who have logged in so far this school year. */
  teacherLoggedIn: number | null;
  /** Teachers who have done something beyond logging in, so far this year. */
  teacherActive: number | null;
}

export interface BoardRow {
  name: string;
  /** As the report writes it, e.g. "Separate English". */
  classification: string;
  /** Parallel to `BoardReport.dates`. */
  figures: (BoardFigures | null)[];
}

/** Province-wide totals on one snapshot date. */
export interface ProvinceTotals {
  boardUsersLicensed: number | null;
  teachersLicensed: number | null;
  nonTeachersLicensed: number | null;
  boardActive: number | null;
  teachersActive: number | null;
  nonTeachersActive: number | null;
  teachersLoggedIn: number | null;
}

export interface ResourceRow {
  level: string;
  course: string;
  /** True for a level's own total row. */
  total: boolean;
  /** Teachers who have opened a resource for this course so far this year,
      parallel to `BoardReport.dates`. Null where not reported. */
  values: (number | null)[];
  /** The report's own reason when a course has no figures. */
  note?: string;
}

/** Tab 3, Course Availability: courses on offer per subject. Supply, not
    usage — read beside tab 4 to compare what is offered with what is used. */
export interface CourseRow {
  level: string;
  course: string;
  total: boolean;
  /** Parallel to `BoardReport.dates`. */
  values: (number | null)[];
}

export interface BoardReport {
  /** Snapshot ("data as of") dates, ISO, ascending. */
  dates: string[];
  totals: ProvinceTotals[];
  boards: BoardRow[];
  resources: ResourceRow[];
  /** Tab 3, where the report included it. */
  courses?: CourseRow[];
}

/* --- v0.6.0: the weekly sources ---------------------------------------------
   Power BI (teachers only), CST's return-rate tracker, the raw campaign
   exports, the onboarding drip, and the school calendar. Each is plain,
   parsed data that travels beside the daily rows; /analytics derives every
   figure from it. A `from` of "hand" marks a value typed in on Data Import,
   which is labelled "By hand" wherever it is shown. */

export type Origin = "file" | "hand";

/** Who a send went to. Decides which checks the Campaigns page can run. */
export type Audience =
  | "all-classroom"
  | "logged-in"
  | "not-logged-in"
  | "chosen-boards"
  | "principals"
  | "board-admins";

export type SendTool = "Pardot" | "Yesware" | "In-app" | "Webinar" | "Other";

/** Where a send went, and so which Power BI export judges it. Power BI's
    Active Users, board and subject files are exported once per region
    (Justin, 1 Dec 2026): "(Ontario)", "(Alberta)", "(Canada)". Everything
    else — the Ministry report, CST's tracker — is Ontario only. */
export type Region = "ontario" | "alberta" | "canada";
/** Regions held apart from Ontario, which stays in `DataSource.powerbi`. */
export type OtherRegion = Exclude<Region, "ontario">;

/** One one-off send: parsed from an export, or entered by hand. */
export interface SendRecord {
  /** Stable across re-imports of the same export, so an edit survives. */
  id: string;
  name: string;
  subject?: string;
  tool: SendTool;
  /** ISO date sent. Yesware exports carry none; the user supplies it. */
  date?: string;
  audience?: Audience;
  /** The lists a Pardot send went to, internal lists excluded. */
  lists?: string[];
  /** Which region it went to. Missing = Ontario (every send before regions). */
  region?: Region;
  /** Board names, when `audience` is "chosen-boards". */
  boards?: string[];
  /** A Ministry tab 4 course, as "<level> · <course>". */
  featuredCourse?: string;
  delivered: number | null;
  /** Unique opens (Pardot), or open rate × delivered (Yesware). */
  opened?: number | null;
  /** Unique clicks. Null when the tool didn't track clicks (Yesware often
      doesn't: its export then says 0%). */
  clicked?: number | null;
  /** Pardot's total (not unique) HTML opens and clicks. The dashboard shows
      click rates from these (Justin, 7 Dec 2026): total CTR = total clicks ÷
      delivered, click-to-open = total clicks ÷ total opens. */
  opensTotal?: number | null;
  clicksTotal?: number | null;
  replied?: number | null;
  /** Sign-ups for the session the email pointed to (Yesware invitations),
      a stand-in when clicks weren't tracked. */
  registrations?: number | null;
  /** Every label/value the export carried, for the expanded row. */
  extra: Record<string, string>;
  from: Origin;
  /** Which export layout it came from, when it came from a file. */
  layout?: "pardot-email" | "yesware-step";
}

/** One Power BI week (weeks start Sunday). */
export interface PowerBiWeek {
  /** ISO date of the Sunday the week starts. */
  week: string;
  /** Teachers active in that week. */
  wau: number | null;
  /** Teachers active at any point so far this school year (running total). */
  activeYtd: number | null;
  /** False for a week the export was taken partway through. */
  complete: boolean;
  from: Origin;
}

/** One board's row in the Power BI "Board Licensing & Login" export. */
export interface PbiBoard {
  name: string;
  licensedAdmins: number | null;
  /** Grade 1-8 classrooms. */
  elementaryClassrooms: number | null;
  /** Secondary teachers (FTE). */
  secondaryFte: number | null;
  /** Elementary classrooms + secondary FTE. Null where the export has none
      (the Provincial and Demonstration Schools). */
  classroomTeachers: number | null;
  licensedTeachers: number | null;
  loggedInTeachers: number | null;
  invitedStudents: number | null;
  /** From the accounts layout (the "Canada" / Alberta board file: every
      province but Ontario). It has no classroom-teacher figure, but its
      logged-in teachers still count toward that region's total. */
  outsideOntario?: boolean;
}

export interface PbiBoardSnapshot {
  /** The date the export was taken (it carries no date of its own). */
  asOf: string;
  boards: PbiBoard[];
}

export interface SubjectRow {
  /** "English/Language", "Mathematics", … */
  subject: string;
  department: string;
  /** "1"–"12" or "Multi". */
  grade: string;
  interactions: number;
}

export interface SubjectSnapshot {
  asOf: string;
  rows: SubjectRow[];
}

/** Hand-entered week figures (Data Import → Add by hand). */
export interface ManualWeek {
  week: string;
  wau?: number | null;
  activeYtd?: number | null;
  loggedIn?: number | null;
  classroomTeachers?: number | null;
  /** Set when the user edited a week a file also has: the hand value then
      wins. Otherwise a file value always wins for the same week. */
  override?: boolean;
}

export interface PowerBiData {
  /** Every week, oldest first; hand-entered weeks fill gaps a file leaves. */
  weeks: PowerBiWeek[];
  /** The date the newest Active Users export was taken. */
  exportedOn: string | null;
  /** Every board snapshot loaded, oldest first. */
  boards: PbiBoardSnapshot[];
  subjects: SubjectSnapshot[];
  /** Hand-entered logged-in / classroom-teacher figures, by week. */
  manualTotals: ManualWeek[];
}

/** One board on one day, from CST's return-rate tracker.

    The tracker's own download (Dec 2026 on) gives teacher COUNTS: `n1`–`n20`
    (teachers seen in the last N school days) and `nAug1` (seen since Aug 1),
    and no rates. Rates are then worked out in /analytics (`returnRate`) by
    the tracker's published rule. An older layout with rates already as
    percentages fills `d1`–`sinceAug1` directly (fractions, 0.45). */
export interface CstBoardDay {
  board: string;
  /** ISO date the row describes (the history file's `date`). */
  date: string;
  classrooms?: number | null;
  users?: number | null;
  /** Teacher accounts on the board. */
  accounts?: number | null;
  /** Teachers ever seen. */
  ever?: number | null;
  n1?: number | null;
  n5?: number | null;
  n10?: number | null;
  n20?: number | null;
  nAug1?: number | null;
  d1?: number | null;
  d5?: number | null;
  d10?: number | null;
  d20?: number | null;
  sinceAug1?: number | null;
  dauMau?: number | null;
  wauMau?: number | null;
  profile?: string;
  lead?: string;
  tier?: string;
}

export interface CstData {
  /** Every row, oldest first. Several dates per board = history. */
  rows: CstBoardDay[];
  /** The newest date any row carries. */
  asOf: string | null;
}

export interface DripEmail {
  /** "Stage 2 Email 1", or "Completion". */
  key: string;
  stage: string;
  email: string;
  name: string;
  sent: number | null;
  delivered: number | null;
  /** HTML opens (automation report: repeat opens included) or unique opens
      (engagement-program report); see `DripSnapshot.layout`. */
  opens: number | null;
  clicks: number | null;
}

/** One export of the onboarding drip: running totals with no dates, stamped
    with the date it was exported. */
export interface DripSnapshot {
  asOf: string;
  drip: string;
  layout: "pardot-automation" | "pardot-program";
  emails: DripEmail[];
}

/** A day (or span) with no school, for confound flags. */
export interface CalendarEvent {
  /** ISO start date. */
  date: string;
  /** ISO end date, inclusive, for a break. */
  end?: string;
  name: string;
  kind: "holiday" | "pa-day" | "break";
  /** Boards it applies to; absent means every board. */
  boards?: string[];
  from: "fixed" | "hand";
}

export interface DataSource {
  /** Stable identity for this source, e.g. "synthetic" or "file:2026-09-21". */
  readonly id: string;
  /** Human-readable provenance, shown in the methodology strip. */
  readonly label: string;
  /** The as-of date, derived from the data rather than the clock. */
  readonly asOf: Date;
  /** Dense and ordered so that `cells[i].id === i`. */
  readonly cells: readonly Cell[];
  readonly dimensions: { province: string[]; grade: string[]; subject: string[] };

  /** Rows for one date, dense and indexed by cell id. Undefined when the date
      is absent from the source — which must stay distinct from a date whose
      values are genuinely zero. */
  rowsOn(dateKey: string): DailyRow[] | undefined;

  /** Provisioned seats across `cellIds` on `date`. Null outside the seat
      table, so a rescale degrades instead of inventing a denominator. */
  seatsOn(date: Date, cellIds: readonly number[]): number | null;

  /** Distinct teachers reached by at least one of `campaignIds` within
      `cellIds` — a de-duplicated union, not a sum. Null when the source has
      no exposure data. */
  reach(campaignIds: readonly string[], cellIds: readonly number[]): number | null;

  readonly campaigns: readonly PublicCampaign[];
  readonly releases: readonly Release[];
  readonly coverage: Coverage;
  /** Board-level uptake, where the source carries it. */
  readonly boards?: BoardReport;

  /* v0.6.0. Optional, so the synthetic placeholder and 2025/26 carry none of them. */
  readonly powerbi?: PowerBiData;
  /** Power BI for Alberta and for Canada. `powerbi` above is Ontario. */
  readonly powerbiRegions?: Partial<Record<OtherRegion, PowerBiData>>;
  readonly cst?: CstData;
  /** One-off sends, newest first. */
  readonly sends?: readonly SendRecord[];
  /** Drip snapshots, oldest first. */
  readonly drip?: readonly DripSnapshot[];
  /** The fixed school calendar plus anything added by hand. */
  readonly calendar?: readonly CalendarEvent[];
}

/* ===========================================================================
   /analytics — DATA IMPORT VIEW MODELS (v0.6.0)
   What the Data Import page shows for each source, send, drip email and
   week. The page renders these and computes nothing: every rate and status
   is decided here.
=========================================================================== */
import type {
  Audience,
  BoardReport,
  DripSnapshot,
  PowerBiData,
  SendRecord,
} from "../data/schema";
import type { InputFiles } from "../data/file/load";
import { parseEdu } from "../data/file/edu";
import { cardStatus, type CardStatus } from "./importChecks";
import { addDays, fmtShort, fromIso, iso } from "../lib/dates";

/** The last element, or undefined (the build targets a lib without Array.at). */
const lastOf = <T,>(a: readonly T[] | undefined | null): T | undefined => (a && a.length ? a[a.length - 1] : undefined);

export const AUDIENCE_LABEL: Record<Audience, string> = {
  "all-classroom": "All classroom teachers",
  "logged-in": "Logged-in teachers",
  "not-logged-in": "Not-yet-logged-in teachers",
  "chosen-boards": "Chosen boards",
  principals: "Principals",
  "board-admins": "Board admins",
};

export const AUDIENCES = Object.keys(AUDIENCE_LABEL) as Audience[];

/* --- Source cards ------------------------------------------------------------ */

export interface CardFile {
  name: string;
  /** Where its newest data is from, e.g. "to Nov 11, 2026". */
  note: string;
  present: boolean;
}

export interface CardView {
  status: CardStatus;
  newest: string | null;
  files: CardFile[];
}

const newest = (dates: (string | null | undefined)[]): string | null =>
  lastOf(dates.filter((d): d is string => !!d).sort()) ?? null;

/** The four source cards, from what the merged import holds. */
export function sourceCards(input: InputFiles, today: string): Record<"ministry" | "powerbi" | "cst" | "campaigns", CardView> {
  const edu = input.edu ? parseEdu(input.edu) : null;
  const eduTo = lastOf(edu?.report.dates) ?? null;
  const tab = (k: "boards" | "adoption" | "courses" | "resources", name: string): CardFile => ({
    name,
    present: !!input.edu?.[k],
    note: input.edu?.[k] && eduTo ? `to ${fmtShort(eduTo)}` : "not loaded",
  });
  const pb = input.powerbi;
  const pbFile = (name: string, s: { asOf: string } | undefined, many?: number): CardFile => ({
    name,
    present: !!s,
    note: s ? `exported ${fmtShort(s.asOf)}${many && many > 1 ? ` · ${many} kept` : ""}` : "not loaded",
  });
  const lastBoards = lastOf(pb?.boards);
  const lastSubjects = lastOf(pb?.subjects);
  const cstLast = lastOf(input.cst);
  const dripLast = lastOf(input.drip);
  const sends = input.sends ?? [];
  const pardot = sends.filter((s) => s.layout === "pardot-email").length;
  const yesware = sends.filter((s) => s.layout === "yesware-step").length;
  const hand = sends.filter((s) => s.from === "hand").length;
  const sendNewest = newest(sends.map((s) => s.date));
  return {
    ministry: {
      newest: eduTo,
      status: cardStatus(eduTo, today, false),
      files: [
        tab("boards", "1 Board Uptake"),
        tab("adoption", "2 User Adoption"),
        tab("courses", "3 Course Availability"),
        tab("resources", "4 Resource Usage"),
      ],
    },
    powerbi: {
      newest: newest([pb?.active?.asOf, lastBoards?.asOf, lastSubjects?.asOf]),
      status: cardStatus(pb?.active?.asOf ?? null, today, false),
      files: [
        pbFile("Ontario · Active Users", pb?.active),
        pbFile("Ontario · Board Level Data", lastBoards, pb?.boards?.length),
        pbFile("Ontario · Subject Usage", lastSubjects, pb?.subjects?.length),
        ...(["alberta", "canada"] as const).flatMap((r) => {
          const p = input.powerbiRegions?.[r];
          const name = r === "alberta" ? "Alberta" : "Canada";
          return [
            pbFile(`${name} · Active Users`, p?.active),
            pbFile(`${name} · Board Level Data`, lastOf(p?.boards), p?.boards?.length),
            pbFile(`${name} · Subject Usage`, lastOf(p?.subjects), p?.subjects?.length),
          ];
        }),
      ],
    },
    cst: {
      newest: cstLast?.asOf ?? null,
      status: cardStatus(cstLast?.asOf ?? null, today, true),
      files: [{ name: "History CSV (ontario-return-rate-history.csv)", present: !!cstLast, note: cstLast ? `exported ${fmtShort(cstLast.asOf)} · ${input.cst!.length} kept` : "not loaded" }],
    },
    campaigns: {
      newest: newest([dripLast?.asOf, sendNewest]),
      status: cardStatus(newest([dripLast?.asOf, sendNewest]), today, true),
      files: [
        { name: "Pardot automation report", present: !!dripLast, note: dripLast ? `drip, exported ${fmtShort(dripLast.asOf)} · ${input.drip!.length} kept` : "not loaded" },
        { name: "Pardot email reports", present: pardot > 0, note: `${pardot} send${pardot === 1 ? "" : "s"}` },
        { name: "Yesware sequence steps", present: yesware > 0, note: `${yesware} send${yesware === 1 ? "" : "s"}` },
        ...(hand ? [{ name: "Added by hand", present: true, note: `${hand} send${hand === 1 ? "" : "s"}` }] : []),
      ],
    },
  };
}

/* --- Sends ------------------------------------------------------------------- */

export type SendStatus = "Ready" | "Needs a date" | "Needs who it went to" | "Needs boards";

export interface SendRow {
  send: SendRecord;
  status: SendStatus;
  /** Opened as a share of delivered, null when either is missing. */
  openRate: number | null;
  /** Clicked (or, for Yesware, replied) as a share of delivered. */
  clickRate: number | null;
  /** The label for the click column: replies for Yesware. */
  clickLabel: "clicked" | "replied";
  clickCount: number | null;
  /** Session sign-ups the email led to (Yesware), with their share of delivered. */
  registrations: number | null;
  regRate: number | null;
  /** Every label/value pair for the expanded row. */
  detail: [string, string][];
}

const share = (n: number | null | undefined, d: number | null | undefined) => (n == null || !d ? null : n / d);

/** How every page states a send's email figures.
    - Opened: unique opens ÷ delivered (Pardot's HTML open rate).
    - Clicked: total clicks ÷ delivered (Pardot's total CTR), unique clicks
      only when an export has no total.
    - Click-to-open: total clicks ÷ total opens; unique ÷ unique only when
      a send has no totals (one added by hand).
    - Yesware: CTR is registrations ÷ delivered whenever the export has
      registrations (Yesware often doesn't track clicks); its own click
      rate only when there are none.
    Justin (7 Dec 2026): use the total rates, not the unique ones; for
    Yesware, registrations against delivered. */
export interface EmailRates {
  openRate: number | null;
  /** What `clickRate` counts: clicks, or registrations (Yesware). */
  clickBasis: "clicks" | "registrations";
  clicks: number | null;
  clickRate: number | null;
  ctor: number | null;
  /** False when there is nothing to put in the CTR (Yesware reporting 0%
      clicks and no registrations). */
  clicksTracked: boolean;
  replyRate: number | null;
  registrations: number | null;
  regRate: number | null;
}

export function emailRates(s: SendRecord): EmailRates {
  const byReg = s.tool === "Yesware" && s.registrations != null;
  const clicks = byReg ? s.registrations! : s.clicksTotal ?? s.clicked ?? null;
  // Yesware's counts are rates × delivered, so a ratio of them says nothing new.
  const ctor =
    s.tool === "Yesware"
      ? null
      : s.clicksTotal != null && s.opensTotal
      ? s.clicksTotal / s.opensTotal
      : s.clicksTotal == null && s.clicked != null && s.opened
      ? s.clicked / s.opened
      : null;
  return {
    openRate: share(s.opened, s.delivered),
    clickBasis: byReg ? "registrations" : "clicks",
    clicks,
    clickRate: share(clicks, s.delivered),
    ctor,
    clicksTracked: clicks != null,
    replyRate: share(s.replied, s.delivered),
    registrations: s.registrations ?? null,
    regRate: share(s.registrations, s.delivered),
  };
}

/** The Data Import log line for an export's sends. */
export function sendsNote(label: string, sends: readonly SendRecord[]): string {
  if (sends.length === 1) return `${label}: "${sends[0].name}"`;
  const combined = sends.filter((s) => s.extra["Groups combined"]).length;
  return `${label}: ${sends.length} sends${combined ? `, ${combined} of them split into groups and added back together` : ""}`;
}

export function sendRows(sends: readonly SendRecord[]): SendRow[] {
  return sends.map((s) => {
    const replied = s.tool === "Yesware";
    const e = emailRates(s);
    const count = replied ? s.replied ?? null : e.clicks;
    return {
      send: s,
      status: !s.date
        ? "Needs a date"
        : !s.audience
        ? "Needs who it went to"
        : s.audience === "chosen-boards" && !s.boards?.length
        ? "Needs boards"
        : "Ready",
      openRate: e.openRate,
      clickRate: share(count, s.delivered),
      clickLabel: replied ? "replied" : "clicked",
      clickCount: count,
      registrations: e.registrations,
      regRate: e.regRate,
      detail: Object.entries(s.extra).filter(([k]) => k !== "Name"),
    };
  });
}

/** Featured-course options: every course in Ministry tab 4, "<level> · <course>". */
export function courseOptions(report: BoardReport | undefined): string[] {
  return (report?.resources ?? []).filter((r) => !r.total).map((r) => `${r.level} · ${r.course}`);
}

/** Board names to choose from: the newest Power BI board file, else the
    Ministry report's. */
export function boardOptions(pb: PowerBiData | undefined, report: BoardReport | undefined): string[] {
  const names = lastOf(pb?.boards)?.boards.map((b) => b.name) ?? report?.boards.map((b) => b.name) ?? [];
  return [...names].sort((a, b) => a.localeCompare(b));
}

/* --- Drip -------------------------------------------------------------------- */

export const DRIP_WHO: Record<string, string> = {
  "Stage 1": "Not logged in yet",
  "Stage 2": "Logged in, no lesson opened",
  "Stage 3": "Opened content, not used in class",
  "Stage 4": "Used in class, no students invited",
  Completion: "Finished all four",
};

export interface DripRow {
  key: string;
  stage: string;
  label: string;
  firstOfStage: boolean;
  delivered: number | null;
  /** Delivered as a share of the most-delivered email, for the bar. */
  bar: number;
  openRate: number | null;
  clickRate: number | null;
  /** Delivered since the previous export; null on the first. */
  sinceLast: number | null;
  who: string;
}

export function dripRows(snaps: readonly DripSnapshot[]): { asOf: string; layout: DripSnapshot["layout"]; drip: string; rows: DripRow[]; first: boolean } | null {
  const last = lastOf(snaps);
  if (!last) return null;
  const prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
  const max = Math.max(1, ...last.emails.map((e) => e.delivered ?? 0));
  return {
    asOf: last.asOf,
    layout: last.layout,
    drip: last.drip,
    first: !prev,
    rows: last.emails.map((e, i) => {
      const before = prev?.emails.find((x) => x.key === e.key);
      return {
        key: e.key,
        stage: e.stage,
        label: e.key === "Completion" ? "Completion email" : `${e.stage} · ${e.email}`,
        firstOfStage: i === 0 || last.emails[i - 1].stage !== e.stage,
        delivered: e.delivered,
        bar: (e.delivered ?? 0) / max,
        openRate: share(e.opens, e.delivered),
        clickRate: share(e.clicks, e.delivered),
        sinceLast: prev && e.delivered != null ? Math.max(0, e.delivered - (before?.delivered ?? 0)) : null,
        who: DRIP_WHO[e.stage] ?? "",
      };
    }),
  };
}

/* --- Weeks ------------------------------------------------------------------- */

export interface WeekRowView {
  week: string;
  wau: number | null;
  activeYtd: number | null;
  loggedIn: number | null;
  classroomTeachers: number | null;
  from: "File" | "By hand";
  complete: boolean;
}

/** Newest first. Logged-in and classroom teachers come from a board file
    exported during that week (summed, boards with no classroom figure left
    out), or from a hand entry. */
export function weekRows(pb: PowerBiData | undefined): WeekRowView[] {
  if (!pb) return [];
  const rows = pb.weeks.map((w) => {
    const end = iso(addDays(fromIso(w.week), 7));
    const snap = [...pb.boards].reverse().find((s) => s.asOf >= w.week && s.asOf < end);
    const hand = pb.manualTotals.find((m) => m.week === w.week);
    let loggedIn: number | null = null;
    let classroomTeachers: number | null = null;
    if (snap) {
      loggedIn = 0;
      classroomTeachers = 0;
      for (const b of snap.boards) {
        if (b.classroomTeachers == null) continue;
        classroomTeachers += b.classroomTeachers;
        loggedIn += b.loggedInTeachers ?? 0;
      }
    }
    return {
      week: w.week,
      wau: w.wau,
      activeYtd: w.activeYtd,
      loggedIn: hand?.loggedIn ?? loggedIn,
      classroomTeachers: hand?.classroomTeachers ?? classroomTeachers,
      from: w.from === "hand" || hand ? ("By hand" as const) : ("File" as const),
      complete: w.complete,
    };
  });
  return rows.reverse();
}

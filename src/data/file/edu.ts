/* ===========================================================================
   /data/file — THE PROVINCE'S WEEKLY REPORT
   Reads "Edwin Weekly Data Update for EDU", the report Nelson sends the
   province each week from 2026/27, as exported: four tabs, either as the
   workbook or each tab saved as CSV.

     1 Board Uptake        per board, per snapshot: users, active, teachers,
                           teachers logged in, teachers active
     2 User Adoption       province totals per snapshot (required)
     3 Course Availability courses on offer per subject (supply, read beside
                           tab 4 from v0.6.0)
     4 Resource Usage      teachers who opened a resource, per course

   Every usage figure in it is a running total for the school year. Nothing
   in it says how many teachers were active in a given week, so nothing here
   produces a weekly-active figure: "Total Active Teacher Users" becomes
   active_ytd, never wau.

   Tabs are recognised by what they contain rather than by file name, since
   names change week to week ("…EDU Nov 4" held data to Nov 11). Like the
   other adapters this renames and reshapes only; every judgement about what
   the numbers can support stays in ./load.ts and /analytics.
=========================================================================== */
import Papa from "papaparse";
import type { BoardFigures, BoardReport, BoardRow, CourseRow, ProvinceTotals, ResourceRow } from "../schema";
import type { Row } from "./load";
import { parseLooseDate } from "./edwin";
import { readWorkbook, excelDate } from "./xlsx";
import { addDays, fromIso, iso } from "../../lib/dates";

/** Each tab of the report as CSV text, which is also how it is stored and
    published: the export as it arrived, not an interpretation of it. */
export interface EduFiles {
  /** Tab 2, User Adoption. Required: it holds the licensed-teacher total. */
  adoption: string;
  /** Tab 1, Board Uptake. */
  boards?: string;
  /** Tab 4, Resource Usage. */
  resources?: string;
  /** Tab 3, Course Availability. */
  courses?: string;
}

export type EduTab = "adoption" | "boards" | "courses" | "resources";

type Grid = string[][];

const gridOf = (text: string): Grid =>
  Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: false }).data.map((r) =>
    r.map((c) => (c ?? "").trim())
  );

/** Which tab a CSV is, from its contents. Null for anything else. */
export function classifyEduTab(text: string): EduTab | null {
  const g = gridOf(text).slice(0, 6);
  const has = (re: RegExp) => g.some((r) => r.some((c) => re.test(c)));
  if (has(/^School Board$/i) && has(/^Classification$/i)) return "boards";
  if (has(/^Teachers that accessed$/i)) return "resources";
  if (has(/^Available Courses$/i)) return "courses";
  if (has(/^Total Teachers Licensed/i)) return "adoption";
  return null;
}

/** Sort a set of loose files into the report's tabs. */
export function eduFromCsvs(texts: string[]): { files: EduFiles | null; ignored: number } {
  const out: Partial<EduFiles> = {};
  let ignored = 0;
  for (const t of texts) {
    const tab = classifyEduTab(t);
    if (tab) out[tab] = t;
    else ignored++;
  }
  return { files: out.adoption ? (out as EduFiles) : null, ignored };
}

/** The same report as the workbook. Each sheet is kept as CSV text. */
export async function eduFromWorkbook(buf: ArrayBuffer): Promise<{ files: EduFiles | null; ignored: number }> {
  const sheets = await readWorkbook(buf);
  return eduFromCsvs(
    sheets.map((s) => Papa.unparse(s.rows.map((r) => Array.from(r ?? [], (c) => c ?? ""))))
  );
}

/* --- Values ---------------------------------------------------------------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "7-Oct-26", "Data as of October 7, 2026", an Excel serial, or ISO. */
export function reportDate(v: string): string | null {
  const s = v.replace(/^data as of\s*/i, "").trim();
  if (!s) return null;
  const dmy = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(s);
  if (dmy) {
    const m = MONTHS.indexOf(dmy[2].toLowerCase());
    if (m < 0) return null;
    const y = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return iso(new Date(Date.UTC(y, m, Number(dmy[1]))));
  }
  // The loose parse only sees text that names a month and a year: a JS date
  // parser will happily read a stray header as some day in 2001.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /[A-Za-z]{3,}\.? \d{1,2},? \d{4}$/.test(s)) return parseLooseDate(s);
  return excelDate(s);
}

/** `" 202,549 "` → 202549. Blank, "n/a" and other text → null. */
function count(v: string | undefined): number | null {
  const s = (v ?? "").replace(/[,\s]/g, "");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** Header cells that carry a date, by column. */
function dateColumns(row: string[]): Map<number, string> {
  const out = new Map<number, string>();
  row.forEach((c, j) => {
    const d = c ? reportDate(c) : null;
    if (d) out.set(j, d);
  });
  return out;
}

/* --- Tabs ------------------------------------------------------------------ */

const TOTAL_ROWS: [RegExp, keyof ProvinceTotals][] = [
  [/^total board users licensed/i, "boardUsersLicensed"],
  [/^total teachers licensed/i, "teachersLicensed"],
  [/^total non-teacher users licensed/i, "nonTeachersLicensed"],
  [/^total active board users/i, "boardActive"],
  [/^total active teacher users/i, "teachersActive"],
  [/^total active non-teacher users/i, "nonTeachersActive"],
  [/^total teachers that logged in/i, "teachersLoggedIn"],
];

const blankTotals = (): ProvinceTotals => ({
  boardUsersLicensed: null,
  teachersLicensed: null,
  nonTeachersLicensed: null,
  boardActive: null,
  teachersActive: null,
  nonTeachersActive: null,
  teachersLoggedIn: null,
});

/** Tab 2. Columns after the last reported week are pre-laid for the rest of
    the term and hold blanks or zeros; only weeks with a licensed-teacher
    total count as reported. */
function parseAdoption(text: string): { dates: string[]; totals: ProvinceTotals[] } {
  const g = gridOf(text);
  const hi = g.findIndex((r) => r.some((c) => /^week of$/i.test(c)));
  if (hi < 0) return { dates: [], totals: [] };
  const cols = dateColumns(g[hi]);
  const byDate = new Map<string, ProvinceTotals>();
  for (const d of cols.values()) byDate.set(d, blankTotals());
  for (const r of g.slice(hi + 1)) {
    const label = r.find((c) => /[A-Za-z]/.test(c)) ?? "";
    const key = TOTAL_ROWS.find(([re]) => re.test(label))?.[1];
    if (!key) continue;
    for (const [j, d] of cols) byDate.get(d)![key] = count(r[j]);
  }
  const dates = [...byDate.keys()]
    .filter((d) => (byDate.get(d)!.teachersLicensed ?? 0) > 0)
    .sort();
  return { dates, totals: dates.map((d) => byDate.get(d)!) };
}

const BOARD_FIELDS: [RegExp, keyof BoardFigures][] = [
  [/^teacher users that logged in/i, "teacherLoggedIn"],
  [/^teacher active users/i, "teacherActive"],
  [/^teacher users/i, "teacherUsers"],
  [/^board active users/i, "boardActive"],
  [/^board users/i, "boardUsers"],
];

/** Tab 1. A "Data as of …" banner opens each snapshot's block of columns. */
function parseBoards(text: string, dates: string[]): BoardRow[] {
  const g = gridOf(text);
  const hi = g.findIndex((r) => r.some((c) => /^school board$/i.test(c)));
  if (hi < 1) return [];
  const head = g[hi];
  const nameCol = head.findIndex((c) => /^school board$/i.test(c));
  const classCol = head.findIndex((c) => /^classification$/i.test(c));
  const starts = [...dateColumns(g[hi - 1])].sort((a, b) => a[0] - b[0]);
  const blocks = starts.map(([j, d], k) => {
    const end = k + 1 < starts.length ? starts[k + 1][0] : head.length;
    const fields = new Map<keyof BoardFigures, number>();
    for (let c = j; c < end; c++) {
      const f = BOARD_FIELDS.find(([re]) => re.test(head[c]))?.[1];
      if (f && !fields.has(f)) fields.set(f, c);
    }
    return { date: d, fields };
  });

  const out: BoardRow[] = [];
  for (const r of g.slice(hi + 1)) {
    const name = r[nameCol] ?? "";
    // The tab carries no total row today; skip one if it ever does, since
    // the province total comes from tab 2.
    if (!name || /^total\b/i.test(name)) continue;
    const figures = dates.map((d) => {
      const b = blocks.find((x) => x.date === d);
      if (!b) return null;
      const f: BoardFigures = {
        boardUsers: null,
        boardActive: null,
        teacherUsers: null,
        teacherLoggedIn: null,
        teacherActive: null,
      };
      for (const [k, c] of b.fields) f[k] = count(r[c]);
      return Object.values(f).some((v) => v != null) ? f : null;
    });
    out.push({ name, classification: classCol >= 0 ? r[classCol] ?? "" : "", figures });
  }
  return out;
}

/** Tab 4. Values sit under the date in the header row, whatever column. */
function parseResources(text: string, dates: string[]): ResourceRow[] {
  const g = gridOf(text);
  const hi = g.findIndex((r) => r.some((c) => /^week of$/i.test(c)));
  if (hi < 0) return [];
  const cols = dateColumns(g[hi]);
  const colOf = new Map([...cols].map(([j, d]) => [d, j]));
  const out: ResourceRow[] = [];
  for (const r of g.slice(hi + 1)) {
    const [level, course] = r;
    if (!level || !course || /^level$/i.test(level)) continue;
    const note = r.find((c) => /^n\/a/i.test(c));
    out.push({
      level,
      course,
      total: /^total$/i.test(course),
      values: dates.map((d) => (colOf.has(d) ? count(r[colOf.get(d)!]) : null)),
      note: note ? note.replace(/^n\/a\s*-?\s*/i, "") : undefined,
    });
  }
  return out;
}

/** Tab 3. The same "Week of" header as tab 4; weeks pre-laid for the rest
    of the term are blank and drop out because only tab 2's reported dates
    are read. */
function parseCourses(text: string, dates: string[]): CourseRow[] {
  const g = gridOf(text);
  const hi = g.findIndex((r) => r.some((c) => /^week of$/i.test(c)));
  if (hi < 0) return [];
  const colOf = new Map([...dateColumns(g[hi])].map(([j, d]) => [d, j]));
  const out: CourseRow[] = [];
  for (const r of g.slice(hi + 1)) {
    const [level, course] = r;
    if (!level || !course || /^level$/i.test(level)) continue;
    out.push({
      level,
      course,
      total: /^total$/i.test(course),
      values: dates.map((d) => (colOf.has(d) ? count(r[colOf.get(d)!]) : null)),
    });
  }
  return out;
}

/* --- The whole report ------------------------------------------------------ */

export interface EduParse {
  report: BoardReport;
  /** Weekly rows in the CSV contract of ./schema.ts. */
  facts: Row[];
}

/** Null when tab 2 has no reported week. */
export function parseEdu(files: EduFiles): EduParse | null {
  const { dates, totals } = parseAdoption(files.adoption);
  if (!dates.length) return null;
  const report: BoardReport = {
    dates,
    totals,
    boards: files.boards ? parseBoards(files.boards, dates) : [],
    resources: files.resources ? parseResources(files.resources, dates) : [],
    courses: files.courses ? parseCourses(files.courses, dates) : undefined,
  };

  // Each figure is "as of" its date, so it describes the week ending then:
  // the Nov 11 snapshot covers Nov 5–11, and Nov 11 less Nov 4 is the
  // teachers who first logged in during exactly those days. The first
  // snapshot's difference is left blank — the counts did not start at zero.
  const cell = (v: number | null) => (v == null ? "" : String(v));
  const diff = (i: number, k: keyof ProvinceTotals) => {
    const a = totals[i][k];
    const b = i ? totals[i - 1][k] : null;
    return a == null || b == null ? "" : String(Math.max(0, a - b));
  };
  const facts: Row[] = dates.map((d, i) => ({
    week_starting: iso(addDays(fromIso(d), -6)),
    provisioned: cell(totals[i].teachersLicensed),
    cumulative_logins: cell(totals[i].teachersLoggedIn),
    new_logins: diff(i, "teachersLoggedIn"),
    active_ytd: cell(totals[i].teachersActive),
    new_active: diff(i, "teachersActive"),
  }));
  return { report, facts };
}

/** File bytes as text. Excel on Windows saves CSV as Windows-1252, and read
    as UTF-8 that turns "Métis" into "M�tis"; valid UTF-8 is taken as such. */
export function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

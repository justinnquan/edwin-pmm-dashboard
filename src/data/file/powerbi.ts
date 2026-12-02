/* ===========================================================================
   /data/file — POWER BI, TEACHERS ONLY
   Three exports, recognised by their header row:

     Active Users                 Week, Total Active Users, Weekly Active Users
     Board Licensing & Login      Board Name, …, Total Classroom Teachers, …
     Subjects & Grade Interactions  Subject and Grade, Department Subject, Grade, Interactions

   Only the teachers-only exports are wanted (the all-users ones count
   students and admins). The "Total Licensing & Login" export is not read: it
   is malformed (an unquoted thousands comma splits its number) and the
   province total is the sum of the board file instead.

   Active Users is the one source with a real weekly-active count for
   2026/27. "Total Active Users" is a running total for the year (distinct
   teachers active since the start) → activeYtd; "Weekly Active Users" → wau.
   The last row is usually a week the export was taken partway through, so a
   week counts as complete only if it ended on or before the export date.
=========================================================================== */
import type { PbiBoard, PowerBiWeek, Region, SubjectRow } from "../schema";
import { gridOf, headerOf, num } from "./grid";
import { addDays, fromIso, iso } from "../../lib/dates";

export type PowerBiKind = "pbi-active" | "pbi-boards" | "pbi-subjects" | "pbi-total" | "pbi-other";

export function detectPowerBi(text: string): PowerBiKind | null {
  const h = headerOf(text);
  const has = (s: string) => h.includes(s);
  if (has("week") && has("total active users") && has("weekly active users")) return "pbi-active";
  if (has("board name") && has("total classroom teachers") && has("logged in teachers")) return "pbi-boards";
  if (has("subject and grade") && has("interactions")) return "pbi-subjects";
  // Recognised so it can be named and refused, rather than reported unknown.
  // Its header is "Total Classroom Teachers,teachers" with no board column.
  if (has("total classroom teachers") && !has("board name") && h.length <= 3) return "pbi-total";
  // The accounts layout ("Board Level Data (Canada)"; was "Other Provinces
  // Board Level Data"): every account outside Ontario. Never added to
  // Ontario's totals; Canada's logged-in count is it plus the Ontario file.
  if (has("account name") && has("parent account") && has("logged in teachers")) return "pbi-other";
  return null;
}

/** Columns by lower-cased header name. */
function table(text: string): { rows: string[][]; col: (name: string) => number } {
  const g = gridOf(text).filter((r) => r.some((c) => c !== ""));
  const head = (g[0] ?? []).map((c) => c.toLowerCase());
  return { rows: g.slice(1), col: (name) => head.indexOf(name) };
}

/** Active Users → weeks, oldest first. `exportedOn` decides which weeks are
    complete: a week starting on Sunday d is complete when d + 7 ≤ exportedOn. */
export function parseActiveUsers(text: string, exportedOn: string): PowerBiWeek[] {
  const { rows, col } = table(text);
  const w = col("week"), ytd = col("total active users"), wau = col("weekly active users");
  const out: PowerBiWeek[] = [];
  for (const r of rows) {
    const week = (r[w] ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) continue;
    out.push({
      week,
      wau: num(r[wau]),
      activeYtd: num(r[ytd]),
      complete: iso(addDays(fromIso(week), 7)) <= exportedOn,
      from: "file",
    });
  }
  return out.sort((a, b) => a.week.localeCompare(b.week));
}

/** Board Licensing & Login → one row per board. `Login Rate` is not read: it
    is recomputed wherever it is needed. */
export function parsePbiBoards(text: string): PbiBoard[] {
  const { rows, col } = table(text);
  const c = {
    name: col("board name"),
    admins: col("licensed admins"),
    elem: col("grade 1-8 classrooms"),
    sec: col("secondary teachers (fte)"),
    cls: col("total classroom teachers"),
    lic: col("licensed teachers"),
    li: col("logged in teachers"),
    inv: col("invited students"),
  };
  const at = (r: string[], j: number) => (j < 0 ? null : num(r[j]));
  return rows
    .filter((r) => (r[c.name] ?? "") !== "" && !/^total\b/i.test(r[c.name]))
    .map((r) => ({
      name: r[c.name],
      licensedAdmins: at(r, c.admins),
      elementaryClassrooms: at(r, c.elem),
      secondaryFte: at(r, c.sec),
      classroomTeachers: at(r, c.cls),
      licensedTeachers: at(r, c.lic),
      loggedInTeachers: at(r, c.li),
      invitedStudents: at(r, c.inv),
    }));
}

/** The accounts layout ("Board Level Data (Canada)", formerly "Other
    Provinces Board Level Data"): one row per account outside Ontario, with no
    classroom-teacher figure. Read into the same shape as the Ontario board
    file, flagged `outsideOntario`. */
export function parsePbiAccounts(text: string): PbiBoard[] {
  const { rows, col } = table(text);
  const c = {
    name: col("account name"),
    admins: col("licensed admins"),
    lic: col("licensed teachers"),
    li: col("logged in teachers"),
    inv: col("invited students"),
  };
  const at = (r: string[], j: number) => (j < 0 ? null : num(r[j]));
  return rows
    .filter((r) => (r[c.name] ?? "") !== "" && !/^total\b/i.test(r[c.name]))
    .map((r) => ({
      name: r[c.name],
      licensedAdmins: at(r, c.admins),
      elementaryClassrooms: null,
      secondaryFte: null,
      classroomTeachers: null,
      licensedTeachers: at(r, c.lic),
      loggedInTeachers: at(r, c.li),
      invitedStudents: at(r, c.inv),
      outsideOntario: true,
    }));
}

/** Either board layout, by its header. */
export const parseAnyBoards = (text: string): PbiBoard[] =>
  detectPowerBi(text) === "pbi-other" ? parsePbiAccounts(text) : parsePbiBoards(text);

/** The region a Power BI file name says it is for: "Active Users (Alberta).csv".
    Power BI's region exports share one layout, so the name is the only thing
    that tells them apart. Null when the name names none. */
export function regionFromName(name: string): Region | null {
  const m = /\b(ontario|alberta|canada)\b/i.exec(name);
  return m ? (m[1].toLowerCase() as Region) : null;
}

/** Subjects & Grade Interactions → rows. Department names may hold quoted
    commas, which is why this goes through PapaParse. */
export function parseSubjects(text: string): SubjectRow[] {
  const { rows, col } = table(text);
  const s = col("subject and grade"), d = col("department subject"), g = col("grade"), n = col("interactions");
  const out: SubjectRow[] = [];
  for (const r of rows) {
    const v = num(r[n]);
    if (!r[s] || v == null) continue;
    out.push({ subject: r[s], department: r[d] ?? "", grade: r[g] ?? "", interactions: v });
  }
  return out;
}

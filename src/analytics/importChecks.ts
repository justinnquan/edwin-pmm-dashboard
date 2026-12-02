/* ===========================================================================
   /analytics — DATA IMPORT CHECKS (v0.6.0)
   The "Check" step on Data Import: what this week's files say about
   themselves before anything is published. Each finding is one of
   ok ("Looks right"), warning ("Check"), info ("Note") or error.

   Like `anomalies()` in ./boards.ts these take parsed data as arguments, so
   the import screen can check an import before it is the active source.
   Nothing here corrects data: it is shown as reported, with the reason.
=========================================================================== */
import type { BoardReport, PbiBoardSnapshot } from "../data/schema";
import type { Finding } from "../data/file/load";
import type { WeeklyParse } from "../data/file/weekly";
import { matchBoards } from "../data/file/boardNames";
import { fmtShort } from "../lib/dates";
import { int } from "./format";

export const PBI = "Power BI";
export const MINISTRY = "Ministry report";
export const CST = "Return rate tracker";
export const SENDS = "Campaign exports";
export const DRIP = "Onboarding drip";
export const HAND = "Added by hand";

/** A board counts as not yet set up when it holds fewer licences than this
    share of its classroom teachers (and is big enough to matter). */
const NOT_SET_UP_SHARE = 0.25;
const NOT_SET_UP_MIN_CLASSROOMS = 200;

const list = (names: string[], max = 6) =>
  names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`;

/** Province totals from one Power BI board snapshot: the sum of its boards,
    leaving out boards with no classroom-teacher figure. */
export function pbiTotals(s: PbiBoardSnapshot): {
  boards: number;
  classroomTeachers: number;
  loggedIn: number;
  licensed: number;
  leftOut: string[];
  /** Accounts outside Ontario, counted in `loggedIn` and `licensed` only. */
  outside: number;
} {
  let classroomTeachers = 0, loggedIn = 0, licensed = 0, outside = 0;
  const leftOut: string[] = [];
  for (const b of s.boards) {
    // Accounts outside Ontario (a Canada or Alberta snapshot) have no
    // classroom figure by design: their logins count, nothing else.
    if (b.outsideOntario) {
      loggedIn += b.loggedInTeachers ?? 0;
      licensed += b.licensedTeachers ?? 0;
      outside++;
      continue;
    }
    if (b.classroomTeachers == null) {
      leftOut.push(b.name);
      continue;
    }
    classroomTeachers += b.classroomTeachers;
    loggedIn += b.loggedInTeachers ?? 0;
    licensed += b.licensedTeachers ?? 0;
  }
  return { boards: s.boards.length - leftOut.length - outside, classroomTeachers, loggedIn, licensed, leftOut, outside };
}

export function weeklyFindings(w: WeeklyParse, edu: BoardReport | undefined): Finding[] {
  const out: Finding[] = [];
  const f = (severity: Finding["severity"], file: string, message: string, action?: string) =>
    out.push({ severity, file, message, action });

  /* --- Power BI ------------------------------------------------------------ */
  const pb = w.powerbi;
  if (pb) {
    const partial = pb.weeks.filter((x) => !x.complete);
    for (const x of partial)
      f(
        "info",
        PBI,
        `The week of ${fmtShort(x.week)} was still in progress when Active Users was exported${pb.exportedOn ? ` (${fmtShort(pb.exportedOn)})` : ""}. It is kept, but left out of every chart and check until a later export completes it.`
      );
    const done = pb.weeks.filter((x) => x.complete);
    if (done.length)
      f("ok", PBI, `${done.length} complete weeks of weekly active teachers, ${fmtShort(done[0].week)} to ${fmtShort(done[done.length - 1].week)}.`);
    const hand = pb.weeks.filter((x) => x.from === "hand");
    if (hand.length)
      f("info", HAND, `${hand.length} week${hand.length === 1 ? "" : "s"} of usage entered by hand (${list(hand.map((x) => fmtShort(x.week)))}). Marked "By hand" wherever shown.`);

    const latest = pb.boards[pb.boards.length - 1];
    if (latest) {
      const t = pbiTotals(latest);
      f(
        "ok",
        PBI,
        `Board file of ${fmtShort(latest.asOf)}: ${t.boards} boards add up to ${int(t.loggedIn)} logged-in teachers and ${int(t.classroomTeachers)} classroom teachers. These sums are the province totals used everywhere.`
      );
      if (t.leftOut.length)
        f("info", PBI, `${list(t.leftOut)} ${t.leftOut.length === 1 ? "has" : "have"} no classroom-teacher figure, so ${t.leftOut.length === 1 ? "it is" : "they are"} left out of the classroom-teacher totals.`);
      const notSetUp = latest.boards.filter(
        (b) =>
          b.classroomTeachers != null &&
          b.classroomTeachers >= NOT_SET_UP_MIN_CLASSROOMS &&
          (b.licensedTeachers ?? 0) < NOT_SET_UP_SHARE * b.classroomTeachers
      );
      for (const b of notSetUp)
        f(
          "warning",
          PBI,
          `${b.name} has ${int(b.licensedTeachers ?? 0)} licences for ${int(b.classroomTeachers ?? 0)} classroom teachers, so it looks not yet set up. When it is switched on, that week is marked so no campaign is credited with the jump.`
        );
      if (pb.boards.length === 1)
        f("info", PBI, "This is the first board snapshot. Each week's board file is kept, so board history builds up from here.");

      // Board names must join across sources.
      const canon = latest.boards.map((b) => b.name);
      const ministryNames = edu?.boards.map((b) => b.name) ?? [];
      const all = matchBoards(ministryNames, canon).unmatched;
      // Power BI's board file holds the English boards and school
      // authorities only; the French boards are expected to be missing.
      const french = all.filter((n) => /^conseil\b/i.test(n));
      const um = all.filter((n) => !french.includes(n));
      if (french.length)
        f("info", MINISTRY, `${french.length} French-language board${french.length === 1 ? " is" : "s are"} in the Ministry report but not in Power BI's board file, so ${french.length === 1 ? "it has" : "they have"} no classroom-teacher figure. Expected.`);
      if (um.length)
        f("warning", MINISTRY, `${um.length} Ministry board name${um.length === 1 ? "" : "s"} didn't match a Power BI board: ${list(um)}.`, "Add each to the alias table in src/data/file/boardNames.ts.");
      const cstNames = [...new Set(w.cst?.rows.map((r) => r.board) ?? [])];
      const uc = matchBoards(cstNames, canon).unmatched;
      if (uc.length)
        f("warning", CST, `${uc.length} tracker board name${uc.length === 1 ? "" : "s"} didn't match a Power BI board: ${list(uc)}.`, "Add each to the alias table in src/data/file/boardNames.ts.");
    }
    if (pb.subjects.length) {
      const s = pb.subjects[pb.subjects.length - 1];
      f("ok", PBI, `Subjects & Grade of ${fmtShort(s.asOf)}: ${s.rows.length} subject and grade rows.`);
    }
  }

  /* --- Power BI · Alberta and Canada ----------------------------------------- */
  const regionName = { alberta: "Alberta", canada: "Canada" } as const;
  for (const r of ["alberta", "canada"] as const) {
    const p = w.powerbiRegions[r];
    const file = `${PBI} · ${regionName[r]}`;
    if (!p) continue;
    const done = p.weeks.filter((x) => x.complete);
    if (done.length)
      f("ok", file, `${done.length} complete weeks of weekly active teachers, ${fmtShort(done[0].week)} to ${fmtShort(done[done.length - 1].week)}.`);
    else f("info", file, `No Active Users (${regionName[r]}) loaded, so ${regionName[r]} sends can't be checked against teacher activity.`);
    const latest = p.boards[p.boards.length - 1];
    if (latest) {
      const t = pbiTotals(latest);
      f(
        "ok",
        file,
        r === "canada"
          ? `Board files of ${fmtShort(latest.asOf)}: Ontario's ${t.boards} boards plus ${t.outside} accounts in other provinces add up to ${int(t.loggedIn)} logged-in teachers across Canada.`
          : `Board file of ${fmtShort(latest.asOf)}: ${t.outside + t.boards} accounts add up to ${int(t.loggedIn)} logged-in teachers.`
      );
    } else if (done.length)
      f(
        "warning",
        file,
        `No board file for ${regionName[r]}, so there's no ${regionName[r]} logged-in count and every ${regionName[r]} send reads "Can't tell".`,
        `Export "Board Level Data (${regionName[r]})" from Power BI with the same weekly pull.`
      );
    if (r === "canada" && w.canadaUnpaired.length)
      f(
        "warning",
        file,
        `The Canada board file of ${list(w.canadaUnpaired.map(fmtShort))} lists only the provinces outside Ontario, and no Ontario board file was loaded the same week, so it isn't used: Canada's total would be short by all of Ontario.`,
        "Load the Ontario board file from the same pull alongside it."
      );
    if (r === "alberta" && done.length)
      f("info", file, "Alberta is a small group of teachers, so its week-to-week figures swing more. An Alberta send needs a bigger change to read Above or Below expected.");
  }

  // A file loaded under the wrong region shows up as a region larger than
  // Canada. Every week should have Ontario ≤ Canada and Alberta ≤ Canada.
  const ca = w.powerbiRegions.canada?.weeks;
  if (ca?.length) {
    const caBy = new Map(ca.map((x) => [x.week, x.wau]));
    for (const [name, weeks] of [["Ontario", w.powerbi?.weeks ?? []], ["Alberta", w.powerbiRegions.alberta?.weeks ?? []]] as const) {
      const bad = weeks.filter((x) => x.wau != null && caBy.get(x.week) != null && x.wau > caBy.get(x.week)!);
      if (bad.length)
        f(
          "warning",
          PBI,
          `${name}'s weekly active teachers are above Canada's in ${bad.length} week${bad.length === 1 ? "" : "s"}. A file may be under the wrong region.`,
          "Check that each Active Users file name says its region: (Ontario), (Alberta) or (Canada)."
        );
    }
  }

  if (pb && edu)
    f(
      "info",
      MINISTRY,
      "The Ministry report counts to Wednesday and Power BI to Saturday, so their logged-in figures differ by a few days of logins. Headline figures use Power BI; the Ministry report drives the per-board and per-course checks."
    );
  if (edu && !edu.courses?.length)
    f("info", MINISTRY, "No Course Availability tab (tab 3), so Subjects can't compare content on offer with teachers using it.");

  /* --- CST ----------------------------------------------------------------- */
  if (w.cst) {
    const boards = new Set(w.cst.rows.map((r) => r.board)).size;
    const days = new Set(w.cst.rows.map((r) => r.date)).size;
    f("ok", CST, `${boards} boards over ${days} day${days === 1 ? "" : "s"}, to ${w.cst.asOf ? fmtShort(w.cst.asOf) : "—"}. Return rates use the tracker's rule: seen in the last N school days ÷ seen since Aug 1 (capped at classroom teachers).`);
    if (w.cstUnrecognised.length)
      f(
        "warning",
        CST,
        `Unrecognised columns: ${list(w.cstUnrecognised, 10)}.`,
        "These columns aren't read. If the tracker's download changed, add the new names to the aliases in src/data/file/cst.ts."
      );
    if (days < 6)
      f("info", CST, "Fewer than six days of tracker history, so the day-by-day check on a send (5 school days before vs 5 after) can't run yet. It builds up with each download.");
  }

  /* --- Sends --------------------------------------------------------------- */
  for (const s of w.sends) {
    const name = `"${s.name}"`;
    if (!s.date) f("warning", SENDS, `${name} has no date. Add the date it was sent.`);
    if (!s.audience)
      f(
        "warning",
        SENDS,
        `${name} doesn't say who it went to${s.lists?.length ? ` (Pardot list: ${s.lists.join(", ")})` : ""}. Choose "Sent to"; a list's answer is remembered.`
      );
    if (s.audience === "chosen-boards" && !s.boards?.length)
      f("warning", SENDS, `${name} went to chosen boards, but none are picked.`);
    if (s.audience === "principals" || s.audience === "board-admins")
      f("info", SENDS, `${name} went to ${s.audience === "principals" ? "principals" : "board admins"}, so it is listed with its email numbers but not checked against teacher activity.`);
  }

  /* --- Drip ---------------------------------------------------------------- */
  const d = w.drip;
  if (d.length) {
    const last = d[d.length - 1];
    if (!last.emails.some((e) => e.key === "Stage 1 Email 1"))
      f("info", DRIP, "Stage 1 Email 1 is the SendGrid access email, which Pardot doesn't export. Expected; nothing to do.");
    if (d.length === 1)
      f("info", DRIP, `First drip export (${fmtShort(last.asOf)}): it holds running totals with no dates, so weekly counts start with the next export.`);
    else {
      const prev = d[d.length - 2];
      if (prev.layout !== last.layout)
        f(
          "warning",
          DRIP,
          "The last two drip exports are different Pardot reports (automation vs engagement program), so their opens aren't comparable. Export the same report each week.",
        );
      for (const e of prev.emails) {
        const now = last.emails.find((x) => x.key === e.key);
        if (!now) f("warning", DRIP, `${e.key} was in the ${fmtShort(prev.asOf)} export and is missing from ${fmtShort(last.asOf)}.`);
        else if ((now.delivered ?? 0) < (e.delivered ?? 0))
          f("warning", DRIP, `${e.key}'s delivered total went down between ${fmtShort(prev.asOf)} and ${fmtShort(last.asOf)}. Running totals shouldn't fall; check the export.`);
      }
    }
  }

  const handCal = w.calendar.filter((e) => e.from === "hand");
  if (handCal.length)
    f("info", HAND, `${handCal.length} day${handCal.length === 1 ? "" : "s"} off added by hand: ${list(handCal.map((e) => `${e.name} (${fmtShort(e.date)})`))}.`);

  return out;
}

/* --- Card status ------------------------------------------------------------ */

export type CardStatus = "Up to date" | "Due" | "Optional" | "Not loaded";

/** "Due" when the newest data is more than 7 days old. */
export function cardStatus(newest: string | null, today: string, optional: boolean): CardStatus {
  if (!newest) return optional ? "Optional" : "Not loaded";
  const age = (Date.parse(today) - Date.parse(newest)) / 86400000;
  return age > 7 ? "Due" : "Up to date";
}

/** The Wednesday a week after `publishedAt` — when the next publish is due. */
export function nextDue(publishedAt: string): string {
  const d = new Date(publishedAt.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

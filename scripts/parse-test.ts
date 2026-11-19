/* ===========================================================================
   npm run parse-test
   Every v0.6.0 parser and detector against synthetic fixtures in the exact
   layouts of the real exports (scripts/fixtures, made by make-fixtures.cjs).
   Then the whole road: InputFiles → buildInput → a 2026/27 source carrying
   the weekly data, the Check findings, keep-the-rest merging, and the
   publish-size trim.

   Fixtures are made up. Never add a real export here: the repo is public.
   Milestone 2 adds its analytics scenarios (a planted +20% week reads
   "Above", a board switch-on week reads "Can't tell", …) to this file.
=========================================================================== */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectFile } from "../src/data/file/detect";
import { parseActiveUsers, parsePbiBoards, parseSubjects } from "../src/data/file/powerbi";
import { parseCst } from "../src/data/file/cst";
import { parseDrip, parsePardotEmail, parseYeswareStep } from "../src/data/file/campaignExports";
import { boardKey, matchBoards } from "../src/data/file/boardNames";
import { eduFromCsvs, parseEdu } from "../src/data/file/edu";
import { buildInput } from "../src/data/file/input";
import { fitForPublish, mergeInputs, unionSends } from "../src/data/file/merge";
import type { InputFiles } from "../src/data/file/load";
import { schoolCalendar } from "../src/data/schoolCalendar";
import { nextDue, cardStatus } from "../src/analytics/importChecks";

const DIR = join(fileURLToPath(new URL(".", import.meta.url)), "fixtures");
const fx = (n: string) => readFileSync(join(DIR, n), "utf8");

let failed = 0;
let passed = 0;
function ok(cond: unknown, what: string) {
  if (cond) passed++;
  else {
    failed++;
    console.error("  FAIL  " + what);
  }
}
const eq = (a: unknown, b: unknown, what: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${what} — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

/* --- Detection -------------------------------------------------------------- */
const DETECT: [string, string, string][] = [
  ["pbi-active.csv", "powerbi", "pbi-active"],
  ["pbi-boards.csv", "powerbi", "pbi-boards"],
  ["pbi-subjects.csv", "powerbi", "pbi-subjects"],
  ["pbi-total.csv", "powerbi", "pbi-total"],
  ["pardot-email.csv", "campaigns", "pardot-email"],
  ["pardot-automation-1.csv", "campaigns", "pardot-automation"],
  ["pardot-program.csv", "campaigns", "pardot-program"],
  ["yesware-step.csv", "campaigns", "yesware-step"],
  ["edu-adoption.csv", "ministry", "edu-adoption"],
  ["edu-boards.csv", "ministry", "edu-boards"],
  ["edu-courses.csv", "ministry", "edu-courses"],
  ["edu-resources.csv", "ministry", "edu-resources"],
  ["cst-latest.csv", "cst", "cst"],
  ["cst-history.csv", "cst", "cst"],
];
for (const [file, card, kind] of DETECT) {
  const d = detectFile(fx(file));
  eq(d && [d.card, d.kind], [card, kind], `detect ${file}`);
}
eq(detectFile("a,b,c\n1,2,3\n"), null, "an unrelated CSV is not recognised");

/* --- Power BI --------------------------------------------------------------- */
const EXPORTED = "2026-11-18";
const weeks = parseActiveUsers(fx("pbi-active.csv"), EXPORTED);
eq(weeks[0].week, "2026-07-26", "Active Users: BOM stripped, first week read");
eq(weeks.filter((w) => !w.complete).map((w) => w.week), ["2026-11-15"], "Active Users: only the in-progress week is incomplete");
ok(weeks.every((w) => w.wau != null && w.activeYtd != null), "Active Users: every week has both figures");
const boards = parsePbiBoards(fx("pbi-boards.csv"));
eq(boards.length, 6, "Board file: one row per board, no totals row");
const pds = boards.find((b) => /Provincial/.test(b.name));
ok(pds && pds.classroomTeachers === null && pds.loggedInTeachers === 40, "Board file: Provincial Schools row keeps a blank classroom count as null");
const subj = parseSubjects(fx("pbi-subjects.csv"));
ok(subj.some((r) => r.department === "English: First Nations, Métis, and Inuit Studies" && r.grade === "11"), "Subjects: quoted comma survives");
ok(subj.some((r) => r.grade === "Multi"), "Subjects: Multi grade kept");

/* --- Campaign exports ------------------------------------------------------- */
const pe = parsePardotEmail(fx("pardot-email.csv"))!;
eq([pe.name, pe.date, pe.delivered, pe.opened, pe.clicked], ["Example September Newsletter", "2026-09-30", 10485, 2400, 300], "Pardot email: name, date, quoted numbers");
eq(pe.lists, ["Master Edwin Active Teacher List 26/27"], "Pardot email: internal list dropped");
eq(pe.audience, "logged-in", "Pardot email: known list → logged-in teachers");
ok(pe.extra["Total Bounced"] === "3 Soft and 12 hard", "Pardot email: every key kept for the expanded row");
const pu = parsePardotEmail(fx("pardot-email-unknown-list.csv"))!;
eq(pu.audience, undefined, "Pardot email: unknown list → no audience (Needs who it went to)");
eq(parsePardotEmail(fx("pardot-email-unknown-list.csv"), { "example not yet logged in list 26/27": "not-logged-in" })!.audience, "not-logged-in", "Pardot email: remembered list answer applies");
eq(parsePardotEmail(fx("pardot-email.csv"))!.id, pe.id, "Pardot email: same export → same id");
const ys = parseYeswareStep(fx("yesware-step.csv"))!;
eq([ys.name, ys.date, ys.audience, ys.delivered, ys.opened, ys.replied], ["Example Sequence for Principals", undefined, undefined, 400, 240, 8], "Yesware: no date, no audience, opened = rate × delivered");
ok(!JSON.stringify(ys).includes("example body"), "Yesware: the email body is not stored");
const d1 = parseDrip(fx("pardot-automation-1.csv"))!;
eq(d1.drip, "Onboarding Drip 2026", "Drip: name after the dash");
eq(d1.emails.map((e) => e.key), ["Stage 1 Email 2", "Stage 1 Email 3", "Stage 2 Email 1", "Stage 4 Email 3", "Completion"], "Drip: stage order, Completion last");
ok(!d1.emails.some((e) => e.key === "Stage 1 Email 1"), "Drip: Stage 1 Email 1 absent (SendGrid), no error");
const dp = parseDrip(fx("pardot-program.csv"))!;
eq([dp.layout, dp.emails.length, dp.emails[1].delivered, dp.emails[1].opens], ["pardot-program", 2, 3000, 1002], "Program report: unique counts, repeated steps summed");

/* --- CST ---------------------------------------------------------------------- */
const cl = parseCst(fx("cst-latest.csv"), EXPORTED);
eq([cl.history, cl.rows.length, cl.rows[0].date, cl.rows[0].d20, cl.rows[0].profile, cl.rows[0].dauMau], [false, 3, EXPORTED, 0.6, "Thriving", 0.15], "CST latest: stamped, rates as fractions, profile as given");
eq(cl.unrecognised, ["Mystery Column"], "CST: unrecognised column reported");
const ch = parseCst(fx("cst-history.csv"), EXPORTED);
eq([ch.history, ch.rows.length, ch.rows[0].date], [true, 24, "2026-11-02"], "CST history: one row per board per day");

/* --- Board names -------------------------------------------------------------- */
ok(boardKey("Toronto Catholic District School Board") !== boardKey("Toronto District School Board"), "Board key keeps Catholic and public apart");
eq(boardKey("Toronto CDSB"), boardKey("Toronto Catholic District School Board"), "CDSB = Catholic District School Board");
eq(boardKey("Algoma DSB"), boardKey("Algoma District School Board"), "DSB = District School Board");
const m = matchBoards(["Algoma DSB", "Thunder Bay CDSB", "Example Unmatched Board"], boards.map((b) => b.name));
eq(m.unmatched, ["Example Unmatched Board"], "Unmatched names are reported, not dropped");

/* --- Ministry report ---------------------------------------------------------- */
const edu = eduFromCsvs(["edu-adoption.csv", "edu-boards.csv", "edu-courses.csv", "edu-resources.csv"].map(fx)).files!;
const ep = parseEdu(edu)!;
eq(ep.report.dates.length, 6, "Ministry: the pre-laid Nov 18 week is ignored");
ok(ep.report.courses && ep.report.courses.length === 5, "Ministry tab 3: courses read");
ok(ep.report.courses!.some((c) => c.course === "First Nations, Métis & Inuit Studies"), "Ministry tab 3: quoted comma survives");
const fr = ep.report.resources.find((r) => r.course === "Extended French");
ok(fr && fr.values.every((v) => v === null) && fr.note === "not yet available", "Ministry tab 4: n/a row kept as missing with its reason");

/* --- The whole road ----------------------------------------------------------- */
const stamp = (n: string, asOf = EXPORTED) => ({ asOf, text: fx(n), name: n });
const weekly: InputFiles = {
  edu,
  powerbi: { active: stamp("pbi-active.csv"), boards: [stamp("pbi-boards.csv")], subjects: [stamp("pbi-subjects.csv")] },
  cst: [stamp("cst-latest.csv")],
  sends: [pe, pu, ys],
  drip: [stamp("pardot-automation-1.csv", "2026-11-11"), stamp("pardot-automation-2.csv")],
  manual: {
    weeks: [{ week: "2026-11-22", wau: 9000, activeYtd: 40000 }],
    calendar: [{ date: "2026-11-27", name: "Example PA day", kind: "pa-day", from: "hand" }],
  },
};
const rep = buildInput(weekly);
ok(rep.usable, "buildInput: weekly-only import (no campaign sheet) is usable");
const s = rep.sources[rep.sources.length - 1];
ok(s?.powerbi && s.cst && s.sends && s.drip && s.calendar && s.boards, "buildInput: 2026/27 source carries every v0.6.0 field");
eq(s?.powerbi?.weeks.filter((w) => w.from === "hand").map((w) => w.week), ["2026-11-22"], "Hand week fills a gap");
const msgs = rep.findings.map((f) => `${f.severity}|${f.message}`);
const has = (sev: string, re: RegExp, what: string) => ok(msgs.some((x) => x.startsWith(sev + "|") && re.test(x)), what);
has("info", /Nov 15, 2026 was still in progress/, "Check: in-progress week noted");
has("ok", /boards add up to/, "Check: board sums");
has("info", /Provincial and Demonstration Schools has no classroom-teacher figure/, "Check: Provincial Schools left out");
has("warning", /Waterloo Region District School Board has 30 licences/, "Check: board not yet set up");
has("warning", /Example Unmatched Board/, "Check: unmatched Ministry board name");
has("info", /Wednesday and Power BI to Saturday/, "Check: Ministry vs Power BI cut-off");
has("warning", /Mystery Column/, "Check: unrecognised CST column");
has("warning", /"Example Webinar Invite" doesn't say who it went to/, "Check: send missing audience");
has("warning", /"Example Sequence for Principals" has no date/, "Check: send missing date");
has("info", /Stage 1 Email 1 is the SendGrid/, "Check: Stage 1 Email 1 note");
has("warning", /Stage 2 Email 1 was in the .* export and is missing/, "Check: drip email vanished");
has("info", /Example PA day/, "Check: hand-added day off");
ok(!rep.findings.some((f) => f.severity === "error"), "Check: no blocking errors");

// A file week always beats a hand week for the same week, unless edited.
const clash = buildInput({ ...weekly, manual: { weeks: [{ week: "2026-11-08", wau: 1 }] } });
ok(clash.sources.at(-1)?.powerbi?.weeks.find((w) => w.week === "2026-11-08")?.wau !== 1, "File value wins over a hand value");
const edited = buildInput({ ...weekly, manual: { weeks: [{ week: "2026-11-08", wau: 1, override: true }] } });
eq(edited.sources.at(-1)?.powerbi?.weeks.find((w) => w.week === "2026-11-08")?.wau, 1, "An edited week wins");

// Power BI alone still builds a 2026/27 source.
const pbiOnly = buildInput({ powerbi: { active: stamp("pbi-active.csv") } });
ok(pbiOnly.usable && pbiOnly.sources.at(-1)?.powerbi?.weeks.length === 17, "Power BI alone builds a source");

/* --- Keep the rest from Live -------------------------------------------------- */
const live: InputFiles = {
  dailyFacts: "edwin",
  campaigns: "edwin",
  parsed: { facts: [{ week_starting: "2025-09-07", wau: "100" }], campaigns: [] },
  powerbi: { boards: [stamp("pbi-boards.csv", "2026-11-11")] },
  cst: [stamp("cst-latest.csv", "2026-11-10")],
  sends: [{ ...pu, audience: "not-logged-in" }],
  manual: { listAudience: { "example not yet logged in list 26/27": "not-logged-in" } },
};
const merged = mergeInputs({ powerbi: { boards: [stamp("pbi-boards.csv")] }, sends: unionSends(live.sends, [pe]) }, live);
eq(merged.powerbi?.boards?.map((b) => b.asOf), ["2026-11-11", EXPORTED], "Merge: board snapshots appended");
ok(merged.parsed?.facts?.length === 1 && merged.dailyFacts === "edwin", "Merge: 25/26 rollup kept from Live");
eq(merged.sends?.map((x) => x.id).sort(), [pe.id, pu.id].sort(), "Merge: sends unioned by id");
eq(mergeInputs({ sends: [pe] }, live).sends?.map((x) => x.id), [pe.id], "Merge: this week's send list is the whole list (a removal sticks)");
eq(mergeInputs({}, live).sends?.length, 1, "Merge: with no sends this week, Live's are kept");
eq(mergeInputs({}, live).manual?.listAudience, live.manual?.listAudience, "Merge: hand entries kept when not edited");
eq(merged.sends?.find((x) => x.id === pu.id)?.audience, "not-logged-in", "Merge: Live's answered audience kept");
eq(merged.schema, 2, "Merge: stored shape is schema 2");
const again = mergeInputs({ powerbi: { boards: [stamp("pbi-boards.csv")] } }, merged);
eq(again.powerbi?.boards?.length, 2, "Merge: re-loading the same export date replaces, never duplicates");

const many: InputFiles = { ...merged, cst: Array.from({ length: 70 }, (_, i) => stamp("cst-latest.csv", `2026-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, "0")}`)) };
const fit = fitForPublish(many);
eq(fit.input.cst?.length, 60, "Publish: CST capped at 60 exports");
ok(fit.dropped.length === 1, "Publish: what was dropped is reported");

/* --- Calendar and dates ------------------------------------------------------- */
const cal = schoolCalendar([{ date: "2026-10-12", name: "Thanksgiving", kind: "holiday", from: "hand" }]);
eq(cal.filter((e) => e.name === "Thanksgiving").length, 1, "Calendar: a hand duplicate of a fixed day is dropped");
eq(nextDue("2026-11-11T15:00:00Z"), "2026-11-18", "Next due: the Wednesday after");
eq(cardStatus("2026-11-01", EXPORTED, false), "Due", "Card: more than 7 days old is Due");
eq(cardStatus(null, EXPORTED, true), "Optional", "Card: nothing loaded on an optional card");

console.log(`parse-test: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

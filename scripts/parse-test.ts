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
import { parseActiveUsers, parseAnyBoards, parsePbiBoards, parseSubjects, regionFromName } from "../src/data/file/powerbi";
import { parseWeekly } from "../src/data/file/weekly";
import { detectCst, parseCst } from "../src/data/file/cst";
import { parseDrip, parsePardotEmail, parsePardotEmails, parseSends, parseYeswareSheet, parseYeswareStep } from "../src/data/file/campaignExports";
import { emailRates, sendRows, sendsNote } from "../src/analytics/importView";
import { boardKey, matchBoards } from "../src/data/file/boardNames";
import { eduFromCsvs, parseEdu } from "../src/data/file/edu";
import { buildInput } from "../src/data/file/input";
import { fitForPublish, mergeInputs, unionSends } from "../src/data/file/merge";
import type { InputFiles } from "../src/data/file/load";
import { schoolCalendar } from "../src/data/schoolCalendar";
import { nextDue, cardStatus, pbiTotals } from "../src/analytics/importChecks";
import {
  allSends, dailyReturn, expectation, returnRate, funnel, overviewWeeks, recentSends, regionData, regionsWithData, roomToGrow,
  sendDetail, sendVerdict, weekOf, weeklySeries, type ImpactData,
} from "../src/analytics/impact";
import type { BoardReport, PowerBiWeek, SendRecord } from "../src/data/schema";
import { boardsView, regionsWithBoards, sortBoardRows } from "../src/analytics/reach";
import { reachRate, returnsView } from "../src/analytics/returns";
import { courseWeeks, regionsWithSubjects, subjectsView, supplyVsUse } from "../src/analytics/subjects";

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
  ["pardot-emails.csv", "campaigns", "pardot-emails"],
  ["yesware-sheet.csv", "campaigns", "yesware-sheet"],
  ["edu-adoption.csv", "ministry", "edu-adoption"],
  ["edu-boards.csv", "ministry", "edu-boards"],
  ["edu-courses.csv", "ministry", "edu-courses"],
  ["edu-resources.csv", "ministry", "edu-resources"],
  ["cst-latest.csv", "cst", "cst"],
  ["cst-history.csv", "cst", "cst"],
  ["cst-ken-history.csv", "cst", "cst"],
  ["cst-ken-boards.csv", "cst", "cst-latest"],
  ["cst-ken-windows.csv", "cst", "cst-windows"],
  ["pbi-other.csv", "powerbi", "pbi-other"],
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
eq([pe.opensTotal, pe.clicksTotal], [3100, 410], "Pardot email: total opens and clicks kept");

// Pardot summaries stacked in one file; split sends added back together.
const pm = parsePardotEmails(fx("pardot-emails.csv"));
eq(pm.map((s) => [s.date, s.name, s.region ?? null, s.audience ?? null]), [
  ["2026-09-20", "Example Webinar Invite", "canada", "logged-in"],
  ["2026-11-03", "Example Tips Email", "ontario", "logged-in"],
  ["2026-11-24", "Example Tips Email", "ontario", "logged-in"],
  ["2026-12-01", "Example Leaders Note", "alberta", null],
], "Pardot summaries: date, name (suffix and group dropped), region and audience from the coded name; a re-send three weeks later is its own send");
const tips = pm[1];
eq([tips.delivered, tips.opened, tips.clicked, tips.opensTotal, tips.clicksTotal], [2994, 900, 270, 1200, 350], "Pardot summaries: three groups' counts added");
eq([tips.extra["Total Bounced"], tips.extra["Total Delivered"], tips.extra["Total Click Through Rate"], tips.extra["Click to Open Ratio"]], ["3 Soft and 3 hard", "2,994", "11.69%", "30.00%"], "Pardot summaries: rates worked out again from the summed counts");
eq(tips.extra["Groups combined"], "Group 1 (2026-11-03), Group 2 (2026-11-05), Group 3 (2026-11-05)", "Pardot summaries: the groups are named");
eq(pm[2].extra["Groups combined"]?.startsWith("Group 1 (2026-11-24), Group 2"), true, "Pardot summaries: the re-send's own two groups combine");
eq(pm[0].extra["Groups combined"], undefined, "Pardot summaries: a single send keeps Pardot's own figures");
eq(new Set(pm.map((s) => s.id)).size, 4, "Pardot summaries: one id per send");
eq(parsePardotEmails(fx("pardot-emails.csv")).map((s) => s.id), pm.map((s) => s.id), "Pardot summaries: same file → same ids");
const tr = emailRates(tips);
eq([tr.clickRate?.toFixed(4), tr.ctor?.toFixed(4), tr.clicksTracked], [(350 / 2994).toFixed(4), (350 / 1200).toFixed(4), true], "Rates: CTR and click-to-open from total clicks and total opens");
eq(sendsNote("Pardot email summaries", pm), "Pardot email summaries: 4 sends, 2 of them split into groups and added back together", "Data Import log line for a stacked file");

// Yesware campaigns stacked in one sheet.
const yw = parseYeswareSheet(fx("yesware-sheet.csv"));
eq(yw.map((s) => [s.name, s.date, s.audience, s.region, s.delivered, s.opened, s.clicked, s.replied, s.registrations]), [
  ["Example Family Sessions", "2026-10-14", "principals", "ontario", 300, 180, null, 6, 45],
  ["Example Leaders Community: Spring", "2026-11-02", "principals", "ontario", 300, 150, 60, 3, 30],
], "Yesware sheet: date from the title, rates read as fractions, 0% clicks → not tracked, registrations kept");
eq(yw[0].extra["Click Rate"], "0% (clicks not tracked)", "Yesware sheet: the expanded row says clicks weren't tracked");
const yr = emailRates(yw[0]);
eq([yr.clickBasis, yr.clickRate, yr.registrations], ["registrations", 0.15, 45], "Rates: Yesware CTR is registrations ÷ delivered");
eq([emailRates(yw[1]).clickBasis, emailRates(yw[1]).clickRate], ["registrations", 0.1], "Rates: Yesware CTR uses registrations even when clicks were tracked");
eq(emailRates({ ...yw[1], registrations: null }).clickRate, 0.2, "Rates: Yesware with no registrations falls back to its click rate");
eq(emailRates(tips).clickBasis, "clicks", "Rates: Pardot CTR stays total clicks");
eq(sendRows(yw).map((r) => [r.clickLabel, r.clickCount, r.registrations]), [["replied", 6, 45], ["replied", 3, 30]], "Data Import rows: Yesware shows replies and registrations");
eq(parseSends(fx("yesware-sheet.csv")).length + parseSends(fx("pardot-emails.csv")).length + parseSends(fx("pardot-email.csv")).length, 7, "parseSends: every layout through one door");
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

{
  // The tracker's own download: counts, and rates by the tracker's rule.
  const kh = parseCst(fx("cst-ken-history.csv"), "2026-12-01");
  eq([kh.history, kh.counts, kh.unrecognised, kh.rows.length, kh.rows[0].date], [true, true, [], 12, "2026-11-23"], "CST download: history with counts, every column read, dated by its own date column");
  const r0 = kh.rows[0];
  eq([r0.d1, r0.d20, r0.sinceAug1], [undefined, undefined, undefined], "CST download: counts never land in the rate fields");
  ok(r0.n1 != null && r0.nAug1 != null && r0.ever === 520 && r0.accounts === 700, "CST download: counts kept as counts");
  ok(Math.abs(returnRate(r0, 20)! - r0.n20! / r0.nAug1!) < 1e-9, "returnRate: count ÷ seen since Aug 1");
  eq(returnRate({ board: "x", date: "d", classrooms: 100, n5: 90, nAug1: 300 }, 5), 0.9, "returnRate: base capped at classroom teachers");
  eq(returnRate({ board: "x", date: "d", classrooms: 100, n5: 150, nAug1: 300 }, 5), 1, "returnRate: rate capped at 100%");
  eq(returnRate({ board: "x", date: "d", d5: 0.3 }, 5), 0.3, "returnRate: older rate layout used as given");
  eq(returnRate({ board: "x", date: "d", n5: 3 }, 5), null, "returnRate: no base, no rate");
  ok(!detectCst(fx("cst-ken-boards.csv")), "CST per-board file is not loaded as history (its day isn't in the file)");
}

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

// Milestone 2 over the whole fixture road: every page model builds.
{
  const road = rep.sources[rep.sources.length - 1];
  const fn = funnel(road);
  ok(fn.classroom != null && fn.loggedIn != null && fn.activeWeek != null, "Overview: funnel from the fixtures");
  ok(overviewWeeks(road).length > 10, "Overview: weekly bars from the fixtures");
  ok(roomToGrow(5, road).length > 0, "Overview: room to grow from the fixtures");
  const all = allSends(road);
  eq(all.length, 3, "Campaigns: every fixture send listed");
  ok(all.every((r) => sendDetail(r.send.id, road)?.checks.length === 5), "Campaigns: every send has five checks");
  if (process.env.SHOW) for (const r of all) console.log(r.send.name, r.send.date, r.verdict.kind, "|", r.verdict.sentence, "|", sendDetail(r.send.id, road)!.checks.map((c) => `${c.key}:${c.ran ? c.result : "-"} ${c.detail}`).join(" / "));
}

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

/* --- Milestone 2: did a send move anything? (planted scenarios, no real data) --- */
{
  const sundays: string[] = [];
  for (let d = new Date("2026-08-30T00:00:00Z"); d <= new Date("2026-11-22T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 7))
    sundays.push(d.toISOString().slice(0, 10));
  // A steady ~25% of 40,000 logged-in teachers, with a little wobble; the
  // week of Nov 15 is planted 20% higher. Nov 22 is in progress.
  const WOBBLE = [0, 100, -100, 50, -50, 80, -80, 30, -30, 60, -60, 40, 0];
  const wauOf = (w: string, i: number) => (w === "2026-11-15" ? 12000 : 10000 + (WOBBLE[i] ?? 0));
  const weeks: PowerBiWeek[] = sundays.map((w, i) => ({
    week: w, wau: wauOf(w, i), activeYtd: 20000 + 1000 * i, complete: w !== "2026-11-22", from: "file",
  }));
  const wed = ["2026-10-07", "2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04", "2026-11-11", "2026-11-18"];
  const fig = (users: number, loggedIn: number, active: number) => ({
    boardUsers: users, boardActive: active, teacherUsers: users, teacherLoggedIn: loggedIn, teacherActive: active,
  });
  const report = (switchOn: boolean): BoardReport => ({
    dates: wed,
    totals: wed.map(() => ({
      boardUsersLicensed: null, teachersLicensed: 60000, nonTeachersLicensed: null, boardActive: null,
      teachersActive: null, nonTeachersActive: null, teachersLoggedIn: 40000,
    })),
    boards: [
      // Targeted: active grows 400 a week on 4,000 logged in (10 points).
      { name: "Alpha District School Board", classification: "Public English", figures: wed.map((_, i) => fig(5000, 4000, 1000 + 400 * i)) },
      // The rest: 100 a week on 4,000 (2.5 points).
      { name: "Beta Catholic District School Board", classification: "Separate English", figures: wed.map((_, i) => fig(5000, 4000, 1000 + 100 * i)) },
      // Switched on in the week ending Nov 11 when asked.
      { name: "Gamma District School Board", classification: "Public English", figures: wed.map((d) => fig(switchOn && d >= "2026-11-11" ? 3000 : 100, 50, 10)) },
    ],
    resources: [
      { level: "EN Elementary", course: "Mathematics", total: false, values: [1000, 1100, 1200, 1300, 1400, 1900, 2000] },
    ],
  });
  const base = (over: Partial<ImpactData> = {}): ImpactData => ({
    powerbi: { weeks, exportedOn: "2026-11-25", boards: [], subjects: [], manualTotals: [] },
    boards: report(false),
    calendar: schoolCalendar(),
    sends: [],
    ...over,
  });
  const send = (id: string, date: string | undefined, extra: Partial<SendRecord> = {}): SendRecord => ({
    id, name: id, tool: "Pardot", date, audience: "logged-in", delivered: 50000, opened: 20000, clicked: 2000, extra: {}, from: "hand", ...extra,
  });

  eq(weekOf("2026-11-17"), "2026-11-15", "Impact: a Tuesday belongs to the Sunday week");
  const d1 = base();
  const s1 = weeklySeries(d1);
  eq(s1.find((p) => p.week === "2026-09-06")?.clean, false, "Impact: Labour Day week isn't a comparison week");
  eq(s1.find((p) => p.week === "2026-08-30")?.school, false, "Impact: a summer week isn't a school week");
  eq(s1[1].newActive, 1000, "Impact: first-time teachers = change in active this year");

  const up = sendVerdict(send("up", "2026-11-17"), d1);
  eq(up.kind, "above", "Impact: a planted +20% share week reads Above");
  eq(up.exp?.source, "ministry", "Impact: with no Power BI board files, the Ministry count is used");
  eq(up.exp?.weeks, ["2026-10-18", "2026-11-01", "2026-11-08"], "Impact: the PA-day week (Oct 25) is skipped");

  const flat = sendVerdict(send("flat", "2026-11-10"), d1);
  eq(flat.kind, "flat", "Impact: a flat week reads No clear change");

  const sw = sendVerdict(send("sw", "2026-11-10"), base({ boards: report(true) }));
  eq(sw.kind, "cant-tell", "Impact: a board switch-on week reads Can't tell");
  ok(sw.flags.some((f) => f.includes("switched on")), "Impact: the switch-on is named");

  const early = sendVerdict(send("early", "2026-09-29"), d1);
  eq(early.kind, "cant-tell", "Impact: fewer than 3 clean prior weeks reads Can't tell");
  ok(early.sentence.startsWith("Fewer than three"), "Impact: ...and says why");

  const hol = sendVerdict(send("hol", "2026-10-27"), d1);
  eq(hol.kind, "cant-tell", "Impact: a PA day in the send week reads Can't tell");
  ok(hol.flags.includes("PA day"), "Impact: ...naming the PA day");

  const gap = sendVerdict(send("gap", "2026-11-03"), d1);
  eq(gap.kind, "cant-tell", "Impact: a comparison week with no logged-in count (Sep 27) reads Can't tell");
  ok(gap.sentence.includes("Sep 27"), "Impact: ...naming the week: " + gap.sentence);

  // One source per verdict: a Power BI board file only in the send week must
  // not be mixed with Ministry counts for the weeks before.
  const pbiSnap = { asOf: "2026-11-18", boards: [{ name: "Alpha", licensedAdmins: null, elementaryClassrooms: 1, secondaryFte: 0, classroomTeachers: 90000, licensedTeachers: 1, loggedInTeachers: 80000, invitedStudents: null }] };
  const mixed = base({ powerbi: { ...d1.powerbi!, boards: [pbiSnap] } });
  eq(expectation("2026-11-15", mixed).source, "ministry", "Impact: never mixes Power BI and Ministry counts in one verdict");

  const shared = base({ sends: [send("a", "2026-11-16"), send("b", "2026-11-18")] });
  const sv = sendVerdict(shared.sends![0], shared);
  eq([sv.kind, sv.shared], ["above", ["b"]], "Impact: another send the same week leaves the verdict, shared");

  const pr = base({ sends: [send("pr", "2026-11-17", { audience: "principals", tool: "Yesware" })] });
  const prd = sendDetail("pr", pr)!;
  eq(prd.verdict.kind, "not-teachers", "Impact: a principals send isn't judged on teachers");
  eq(prd.checks.map((c) => c.key === "email" || !c.ran), [true, true, true, true, true], "Impact: a principals send runs check 1 only");

  const tb = base({
    sends: [send("tb", "2026-11-09", { audience: "chosen-boards", boards: ["Alpha DSB"], featuredCourse: "EN Elementary · Mathematics" })],
  });
  const tbd = sendDetail("tb", tb)!;
  eq(tbd.checks.find((c) => c.key === "boards")?.result, "up", "Impact: chosen boards growing faster than the rest reads Up");
  eq(tbd.boards?.targeted.n, 1, "Impact: the chosen board is matched by name");
  eq(tbd.checks.find((c) => c.key === "course")?.result, "up", "Impact: a featured-course jump reads Up");
  eq(tbd.course?.expected, 100, "Impact: course expected = mean weekly change before");
  eq(tbd.checks.find((c) => c.key === "daily")?.ran, false, "Impact: no tracker history, daily check not run");

  const em = base({ sends: [send("old", "2026-10-01", { opened: 10000 }), send("new", "2026-11-17", { opened: 25000 })] });
  eq(sendDetail("new", em)!.checks[0].result, "up", "Impact: open rate above earlier sends' median reads Up");
  eq(sendDetail("old", em)!.checks[0].ran, false, "Impact: the first send of a tool has nothing to compare with");
}

{
  // Check 2: a planted jump in CST's 1-day return rate after a Monday send.
  const days = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
  const rows = days.flatMap((date) => [
    { board: "Alpha", date, classrooms: 100, d1: date >= "2026-11-16" ? 0.13 : 0.1 },
    { board: "Beta", date, classrooms: 300, d1: date >= "2026-11-16" ? 0.13 : 0.1 },
  ]);
  const dd: ImpactData = { calendar: schoolCalendar(), cst: { rows, asOf: "2026-11-20" }, sends: [] };
  const r = dailyReturn({ id: "x", name: "x", tool: "Pardot", date: "2026-11-16", delivered: 1, extra: {}, from: "hand" }, dd);
  eq(r.daily?.bars.length, 10, "Daily: five school days either side");
  ok(r.daily && Math.abs(r.daily.after! - 0.13) < 1e-9 && Math.abs(r.daily.before! - 0.1) < 1e-9, "Daily: weighted return rate before and after");
  const far = dailyReturn({ id: "y", name: "y", tool: "Pardot", date: "2026-10-01", delivered: 1, extra: {}, from: "hand" }, dd);
  eq(far.daily, null, "Daily: tracker days weeks away from the send aren't used");
}

/* --- Regions: Ontario, Alberta, Canada (planted, no real data) ------------------ */
{
  // Files: the region comes from the name; the accounts layout is outside Ontario.
  eq(regionFromName("Active Users (Alberta).csv"), "alberta", "Region: read from the file name");
  eq(regionFromName("Board Level Data (Canada).csv"), "canada", "Region: Canada from the file name");
  eq(regionFromName("Active Users.csv"), null, "Region: none named");
  const acc = parseAnyBoards(fx("pbi-other.csv"));
  ok(acc.length === 2 && acc.every((b) => b.outsideOntario && b.classroomTeachers === null), "Accounts layout: rows outside Ontario, no classroom figure");

  // Canada's board snapshot = Ontario's board file + the accounts outside
  // Ontario, from the same week. Without an Ontario file that week, unused.
  const regional: InputFiles = {
    powerbi: { boards: [stamp("pbi-boards.csv", "2026-11-18")] },
    powerbiRegions: { canada: { boards: [stamp("pbi-other.csv", "2026-11-18"), stamp("pbi-other.csv", "2026-12-01")] } },
  };
  const wp = parseWeekly(regional);
  const ca = wp.powerbiRegions.canada!;
  const onT = pbiTotals(wp.powerbi!.boards[0]);
  const caT = pbiTotals(ca.boards[0]);
  eq(ca.boards.map((s) => s.asOf), ["2026-11-18"], "Canada: a board file with no Ontario file that week isn't used");
  eq(wp.canadaUnpaired, ["2026-12-01"], "Canada: ...and is named for the Check step");
  eq(caT.loggedIn, onT.loggedIn + 150, "Canada: logged in = Ontario's boards + the accounts outside Ontario");
  eq(caT.classroomTeachers, onT.classroomTeachers, "Canada: classroom teachers stay Ontario's (accounts have none)");
  eq(caT.outside, 2, "Canada: accounts outside Ontario counted");

  // Keep-the-rest keeps each region; a new week's file is appended.
  const mergedR = mergeInputs({ powerbiRegions: { alberta: { active: stamp("pbi-active.csv", "2026-12-01") } } }, regional);
  ok(mergedR.powerbiRegions?.canada?.boards?.length === 2 && mergedR.powerbiRegions?.alberta?.active, "Merge: regions kept and added");
  ok(!fitForPublish(mergedR).dropped.length, "Publish: regions fit");

  // Verdicts. Ontario is flat throughout; Alberta is planted +50% in the
  // week of Nov 15. Board snapshots every week, so Power BI is the source.
  const sundays: string[] = [];
  for (let d = new Date("2026-08-30T00:00:00Z"); d <= new Date("2026-11-22T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 7))
    sundays.push(d.toISOString().slice(0, 10));
  const wed = (s: string) => weekOf(s) && new Date(Date.parse(s + "T00:00:00Z") + 3 * 864e5).toISOString().slice(0, 10);
  const series = (wau: (w: string, i: number) => number): PowerBiWeek[] =>
    sundays.map((w, i) => ({ week: w, wau: wau(w, i), activeYtd: 1000 + 10 * i, complete: w !== "2026-11-22", from: "file" }));
  const wob = (i: number) => [0, 2, -2, 1, -1, 2, -2, 1, -1, 2, -2, 1, 0][i] ?? 0;
  const snaps = (row: () => Record<string, unknown>) => sundays.map((s) => ({ asOf: wed(s), boards: [row() as never] }));
  const ontarioRow = () => ({ name: "Alpha", licensedAdmins: null, elementaryClassrooms: 1, secondaryFte: 0, classroomTeachers: 50000, licensedTeachers: 1, loggedInTeachers: 40000, invitedStudents: null });
  const albertaRow = () => ({ name: "Example AB", licensedAdmins: null, elementaryClassrooms: null, secondaryFte: null, classroomTeachers: null, licensedTeachers: 1500, loggedInTeachers: 1000, invitedStudents: null, outsideOntario: true });
  const pbiData = (wau: (w: string, i: number) => number, row: () => Record<string, unknown>) => ({
    weeks: series(wau), exportedOn: "2026-11-25", boards: snaps(row), subjects: [], manualTotals: [],
  });
  const ministry: BoardReport = {
    dates: ["2026-11-11"],
    totals: [{ boardUsersLicensed: null, teachersLicensed: 60000, nonTeachersLicensed: null, boardActive: null, teachersActive: null, nonTeachersActive: null, teachersLoggedIn: 40000 }],
    boards: [],
    resources: [],
  };
  const rs = (id: string, region: SendRecord["region"]): SendRecord => ({
    id, name: id, tool: "Pardot", date: "2026-11-17", region, audience: "logged-in", delivered: 1000, opened: 400, clicked: 40, extra: {}, from: "hand",
  });
  const sends = [rs("on", "ontario"), rs("ab", "alberta"), rs("ca", "canada")];
  const dR: ImpactData = {
    powerbi: pbiData((_, i) => 10000 + 100 * wob(i), ontarioRow),
    powerbiRegions: { alberta: pbiData((w, i) => (w === "2026-11-15" ? 300 : 200 + wob(i)), albertaRow) },
    boards: ministry,
    calendar: schoolCalendar(),
    sends,
  };
  eq(sendVerdict(sends[0], dR).kind, "flat", "Region: an Ontario send is judged on Ontario (flat)");
  const ab = sendVerdict(sends[1], dR);
  eq(ab.kind, "above", "Region: an Alberta send is judged on Alberta (planted +50%)");
  eq(ab.shared, ["ca"], "Region: an Alberta send shares its week with a Canada send, not with an Ontario one");
  const abD = sendDetail("ab", dR)!;
  ok(["daily", "boards", "course"].every((k) => !abD.checks.find((c) => c.key === k)!.ran && abD.checks.find((c) => c.key === k)!.detail.startsWith("Ontario data only")), "Region: an Alberta send skips the Ontario-only checks, saying why");
  const caV = sendVerdict(sends[2], dR);
  eq([caV.kind, caV.flags], ["cant-tell", ["No Canada data"]], "Region: a Canada send with no Canada files reads Can't tell");
  ok(sendVerdict(sends[0], dR).shared.includes("ca"), "Region: a Canada send shares Ontario's week");
  eq(regionsWithData(dR), ["ontario", "alberta"], "Region switch: regions with weekly data");
  eq(recentSends(regionData(dR, "alberta")).map((r) => r.send.id), ["ab"], "Region switch: Alberta lists Alberta's sends");
  eq(recentSends(dR).map((r) => r.send.id), ["on"], "Region switch: Ontario lists Ontario's sends");
  ok(weeklySeries(dR).some((p) => p.loggedIn.ministry != null), "Region: Ontario may use the Ministry count");
  const dCa: ImpactData = { ...dR, powerbiRegions: { ...dR.powerbiRegions, canada: pbiData((_, i) => 10500 + 100 * wob(i), ontarioRow) } };
  ok(weeklySeries(regionData(dCa, "canada")).every((p) => p.loggedIn.ministry == null), "Region: Canada never uses Ontario's Ministry count");
  eq(funnel(regionData(dR, "alberta")).classroom, null, "Region: the Alberta funnel has no classroom-teacher step");
  eq(roomToGrow(5, regionData(dR, "alberta")), [], "Region: room to grow is Ontario only");
}

/* --- Milestone 3: Boards and Subjects (fixtures and planted data, no real data) --- */
{
  const d = s as ImpactData;
  eq(regionsWithBoards(d), ["ontario"], "Boards: regions with a board file");
  const bv = boardsView("ontario", "classroom", d)!;
  eq(bv.rows.map((r) => r.gap), [2888, 2000, 1400, 90, 40, null], "Boards: classroom gaps sorted, no-classroom board last");
  eq(bv.tiles[0].value, "6,418", "Boards: total classroom gap");
  eq(bv.tiles[1].value, `${Math.round(((2888 + 2000 + 1400 + 90 + 40) / 6418) * 100)}%`, "Boards: share of gap in the top five");
  eq(bv.top.length, 5, "Boards: chart shows boards with a gap");
  eq(bv.hist.map((h) => h.n), [1, 0, 1, 3, 0], "Boards: histogram of classroom share");
  ok(bv.notes.some((n) => /^Licences outnumber classroom teachers 1\.8 to 1/.test(n.title)), "Boards: licences vs classroom teachers note");
  ok(bv.notes.some((n) => n.title === "Waterloo Region District School Board is not set up yet"), "Boards: a board with almost no licences is flagged as not set up");
  ok(bv.notes.some((n) => /left out/.test(n.title) && /Provincial/.test(n.body)), "Boards: boards with no classroom figure are named");
  const algoma = bv.rows.find((r) => /Algoma/.test(r.name))!;
  eq([algoma.back20, algoma.lead], [0.6, "Lead A"], "Boards: CST joined by board name");
  ok(bv.notes.some((n) => n.title === "Return rates come from CST"), "Boards: CST note");
  const lv = boardsView("ontario", "licensed", d)!;
  eq(lv.rows.slice(0, 3).map((r) => r.gap), [19000, 3900, 520], "Boards: licensed base gaps");
  ok(lv.rows.every((r) => r.gap != null), "Boards: every board has a licensed figure");
  eq(sortBoardRows(bv.rows, "name", false)[0].name, "Algoma District School Board", "Boards: table sorts by name");
  const byBack = sortBoardRows(bv.rows, "back20", true);
  const firstNull = byBack.findIndex((r) => r.back20 == null);
  ok(firstNull > 0 && byBack.slice(firstNull).every((r) => r.back20 == null), "Boards: rows missing the sorted value go last");
  // Alberta: licensed only, no CST.
  const other = parseAnyBoards(fx("pbi-other.csv"));
  const dA: ImpactData = {
    ...d,
    powerbiRegions: { alberta: { weeks: [], exportedOn: null, boards: [{ asOf: EXPORTED, boards: other }], subjects: [{ asOf: EXPORTED, rows: subj }], manualTotals: [] } },
  };
  eq(regionsWithBoards(dA), ["ontario", "alberta"], "Boards: Alberta appears once it has a board file");
  const av = boardsView("alberta", "classroom", dA)!;
  eq([av.base, av.rows.map((r) => r.gap)], ["licensed", [60, 15]], "Boards: Alberta falls back to licensed teachers");
  ok(av.rows.every((r) => r.back20 == null && r.classroom == null) && !av.notes.some((n) => /CST/.test(n.title)), "Boards: Alberta has no classroom or CST figures");
  eq(boardsView("canada", "classroom", dA), null, "Boards: no view for a region with no board file");

  eq(regionsWithSubjects(d), ["ontario"], "Subjects: regions with a Subject Usage file");
  const sv = subjectsView("ontario", d)!;
  eq(sv.total, 39300, "Subjects: total interactions");
  eq(sv.shares.map((x) => x.name), ["Mathematics", "English/Language", "Science", "Social Studies", "Other"], "Subjects: ranked, Other last");
  eq(sv.grades.map((g) => g.grade), ["2", "3", "4", "5", "6", "9", "11"], "Subjects: single grades in order");
  eq(sv.multiGrade, 700, "Subjects: multi-grade interactions left out of the grade chart");
  eq(sv.grades.reduce((a, g) => a + g.total, 0) + sv.multiGrade, sv.total, "Subjects: grade chart plus multi-grade adds up");
  eq(sv.ideas.map((i) => i.title), ["Mathematics is 40% of all use", "Grades 9 to 12 are 16% of use", "English/Language peaks in Grade 3"], "Subjects: the three ideas");
  ok(/122 courses to elementary's 42/.test(sv.ideas[1].body), "Subjects: secondary idea uses the Ministry course counts");
  eq(
    supplyVsUse(d),
    { rows: [{ level: "EN Elementary", courses: 42, teachers: 30000 }, { level: "EN Secondary", courses: 122, teachers: 7500 }], asOf: "2026-11-11" },
    "Subjects: supply vs use skips the unfilled week"
  );
  const cw = courseWeeks(d)!;
  eq(cw.map((c) => c.course), ["EN Elementary · Mathematics", "EN Elementary · Language"], "Subjects: courses with figures, most teachers first");
  eq(cw[0].bars.map((b) => b.value), [1000, 1000, 1500, 1000, 1000], "Subjects: weekly new teachers per course");
  const feat: SendRecord = {
    id: "f", name: "Math feature", tool: "Pardot", date: "2026-10-30", audience: "logged-in",
    featuredCourse: "EN Elementary · Mathematics", delivered: 100, extra: {}, from: "hand",
  };
  const cwS = courseWeeks({ ...d, sends: [feat] })!;
  eq(cwS[0].bars.filter((b) => b.isSend).map((b) => b.date), ["2026-11-04"], "Subjects: a featured send marks the next Ministry week");
  ok(cwS[1].bars.every((b) => !b.isSend), "Subjects: only the featured course is marked");
  const asv = subjectsView("alberta", dA)!;
  ok(asv.supply === null && asv.courses === null, "Subjects: Ministry panels are Ontario only");
}

/* --- Return rates: Overview panel and Boards columns (fixtures only, no real data) --- */
{
  const near = (a: number | null | undefined, b: number, tol = 0.001) => a != null && Math.abs(a - b) < tol;
  // Boards: every tracker column joins, and the older layout's DAU/MAU shows.
  const bv = boardsView("ontario", "classroom", s as ImpactData)!;
  const al = bv.rows.find((r) => /Algoma/.test(r.name))!;
  eq([al.back1, al.back5, al.back10, al.back20, al.reach, al.tier, al.dauMau, al.wauMau], [0.12, 0.3, 0.45, 0.6, 0.83, "T2", 0.15, 0.48], "Returns: Boards row carries every tracker column");
  ok(bv.stickiness, "Returns: DAU/MAU columns shown when the file has them");
  eq(sortBoardRows(bv.rows, "back1", true)[0].name, al.name, "Returns: Boards table sorts by 1-day rate");
  // Overview panel on the tracker's own download (counts).
  const kd = parseCst(fx("cst-ken-history.csv"), "2026-12-01");
  const send = (id: string, date: string, region: SendRecord["region"]): SendRecord => ({ id, name: id, tool: "Pardot", date, audience: "logged-in", delivered: 100, extra: {}, from: "hand", region });
  const rd: ImpactData = { cst: { rows: kd.rows, asOf: "2026-11-30" }, sends: [send("Weekend send", "2026-11-28", "ontario"), send("Alberta send", "2026-11-26", "alberta"), send("Canada send", "2026-11-24", "canada")] };
  const rv = returnsView("ontario", rd)!;
  eq([rv.asOf, rv.prevDate, rv.boards, rv.series.length], ["2026-11-30", "2026-11-23", 2, 6], "Returns: newest day, the day a week before, boards, trend length");
  eq(rv.tiles.map((t) => t.key), ["d1", "d5", "d10", "d20", "reach"], "Returns: five tiles in the tracker's order");
  ok(near(rv.tiles[0].rate, 0.15) && near(rv.tiles[0].prev, 0.1), "Returns: 1-day rate now and a week earlier, weighted by classroom teachers");
  ok(near(rv.tiles[3].rate, (296 / 494 * 600 + 5358 / 8930 * 13000) / 13600, 1e-9), "Returns: 20-day rate is the classroom-weighted board rates");
  ok(near(rv.tiles[4].rate, (494 + 8930) / 13600, 1e-9), "Returns: since Aug 1 is teachers seen over classroom teachers");
  eq(rv.sends, [{ date: "2026-11-24", name: "Canada send" }, { date: "2026-11-30", name: "Weekend send" }], "Returns: sends reaching Ontario marked on the next tracker day; Alberta's left out");
  eq([rv.byTier.map((g) => g.name), rv.byLead.map((g) => g.name)], [["T1", "T2"], ["Lead B", "Lead A"]], "Returns: tier and lead groups, most classroom teachers first");
  ok(!rv.stickiness, "Returns: the download has no DAU/MAU");
  ok(returnsView("canada", rd) != null && returnsView("alberta", rd) === null && returnsView("ontario", {}) === null, "Returns: Ontario and Canada only, and only with the tracker loaded");
  eq(reachRate({ board: "x", date: "d", classrooms: 100, nAug1: 150 }), 1, "reachRate: capped at 100%");
}

console.log(`parse-test: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

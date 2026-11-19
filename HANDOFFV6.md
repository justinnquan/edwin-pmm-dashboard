# Edwin PMM Dashboard — Handoff V6

**Owner:** Justin Quan, Product Marketing Manager, Nelson Education
**Covers:** the sessions of 18–19 November 2026: simplify the dashboard around campaign impact, mock it up, plan the build
**Companion to:** `HANDOFF.md` (the codebase as of v0.3.0), `HANDOFFV2.md`–`HANDOFFV5.md` (v0.5.0 is the latest code)
**Status:** design agreed in a mockup. **Nothing in this handoff is built yet.** This document is the build brief for v0.6.0.

---

## Read this first (for a fresh session)

1. **The repo is public** (https://github.com/justinnquan/edwin-pmm-dashboard). Never commit, bundle or
   paste into source a real Edwin figure, real board-level number, or a real export. This file is
   committed like the other handoffs, so it deliberately holds **no real figures**: it describes file
   *layouts* only. Real files are read in the browser (or by a throwaway script in a scratch
   directory, reading them where they sit in `C:\Users\quanj\Downloads`) and reach Live only through
   **Publish**, which writes to the private Vercel Blob. Test fixtures must be synthetic.
2. **Branch.** v0.5.0 is commit `b847298` on `feat/edu-2627`, **not pushed or merged**. Branch from
   it (`feat/simplify-v06`). Do not push or merge anything until Justin has reviewed in the browser.
   Pushing from this machine needs Git Credential Manager forced interactive (see "Pushing" at the end).
3. **The mockup is the spec for layout and copy.** Design canvas (private to Justin):
   https://claude.ai/artifact/NCZ8phKi2oVf9zcmGhnDvU. Read it with the Artifact tool:
   `action: "read"` on the URL, then `path: "project/<Board>.dc.html"` for each board —
   `Main`, `Overview`, `Campaigns`, `Boards`, `Subjects`, `DataImport`. Each file is HTML with
   `{{holes}}` and a `class Component extends DCLogic` whose `renderVals()` holds the mock data and
   copy. The mock data mixes real and example values; take **layout and wording** from it, never numbers.
4. **Architecture rules that must survive** (from `HANDOFF.md`): layers are
   `src/theme → lib → data → analytics → state → components → pages`; **the UI never computes a
   metric** — every number a page shows comes from a function in `src/analytics`; all gating and
   "can't tell" reasons live in `/analytics`. `npm run check:layers` enforces that synthetic data
   (`src/data/{calendar,generate,campaigns,segments,synthetic}.ts`) is not reachable from
   analytics/components/pages/state/lib.
5. **Style.** Phia (Edwin's design system) is already applied: palette in `src/theme/tokens.ts` (`T`),
   Tailwind v4 utilities for layout, colours as inline `style={{ color: T.x }}`, `.phia-*` classes in
   `src/index.css`, primitives in `src/components/primitives.tsx` (`Card`, `Chip`, `Select`,
   `sectionTitle`, `fieldStyle`), empty states in `src/components/states.tsx`. SVG icons, never emoji
   or glyphs. Plain, specific copy, sentence case. Recharts pattern: `ResponsiveContainer` +
   `ComposedChart`, height ~320, custom tooltip (see `TrendChart.tsx`).

---

## Why this change

Justin found the nine-page dashboard confusing and asked how marketing impact was actually being
tracked. Honest answer: on real data, it wasn't. `campaignImpact` (`src/analytics/attribution.ts`)
returns `no-baseline` for every 26/27 campaign, because seasonal adjustment needs 374 days of history
(364-day year-on-year lag + ±3-day smoothing + a 7-day window) and 26/27 is kept apart from the 25/26
pilot by design (V5). So Campaign Impact, Marketing Performance's lift, the OKR gauges and much of
Adoption could only ever say "unavailable".

Meanwhile the team now has data the app doesn't read at all: Power BI teacher exports with a real
**weekly active** count, per-board classroom-teacher counts, subject/grade interactions, CST's daily
return-rate tracker, and the raw Pardot/Yesware exports.

**The goal, in Justin's words: "show how our campaigns have an affect on all these metrics."**
v0.6.0 rebuilds the app around that question using a simple, transparent comparison (this week vs
the three weeks before) instead of the seasonal model, and hides everything that can't run.

## Decisions made by Justin

| Question | Decision |
|---|---|
| Main purpose | Show campaign effect on the metrics. Campaigns is the core page. |
| First page | **Overview stays first**, aimed at leadership. Graphs and visuals over tables. |
| Reach base ("how many teachers could we reach") | **Total classroom teachers** (Power BI board file), **not licences**. Licences far outnumber classroom teachers (accounts include non-classroom staff, duplicates, unused seats). |
| Weekly active is a share of… | **Logged-in teachers**. Licensed doesn't mean they've ever logged in. |
| 50% monthly-active target | **CST's goal, not marketing's. Don't show it anywhere.** (`MONTHLY_TARGET` and the OKR gauges go.) |
| Power BI exports | Use the **teachers-only** exports. The earlier all-users exports included students/admins. |
| Province totals | **Sum the Power BI board file.** The "Total Licensing & Login" CSV is malformed (an unquoted thousands comma splits the number) and doesn't reconcile with the board sum. Don't import it. |
| Return rates | From Ken's CST tracker, shown "as CST reports them". |
| Who uploads | Justin, manually: Power BI and Ministry weekly; Ken's tracker file daily-ish; campaign exports weekly and after one-off sends. |
| Manual entry | Data Import must let Justin **add a week's numbers and a campaign send by hand**, marked "By hand" wherever shown. |
| Pardot list `Master Edwin Active Teacher List 26/27` | Means **logged-in teachers**. |
| Yesware "Edwin Informational Sessions for Families" | Sent **Oct 16, 2026** to **principals**. |
| Onboarding drip | Defined in `C:\Users\quanj\Downloads\Edwin Onboarding Drip 2026.md` (summary below). |

## The five pages

Routes and nav labels. Everything else is removed from `NAV` and its `<Route>` deleted (see
"Pages that go").

| Nav | Route | Audience |
|---|---|---|
| Overview | `/` | Leadership |
| Campaigns | `/campaigns` (and `/campaigns/:id`) | PMM |
| Boards | `/boards` | PMM |
| Subjects | `/subjects` | PMM |
| Data Import | `/data` | Justin |

Recommended: remove the Leadership / Product Marketing view toggle (`filterStore.view`,
`navForView`, `pmmOnly`) — five pages don't need it. Confirm with Justin before deleting.

### 1. Overview (leadership)

Mockup board `Overview.dc.html`. Top to bottom:

- **Header**: "Overview", the data-as-of date for each source in small text.
- **Funnel** (horizontal bars, each with count and % of the step before):
  Classroom teachers → Logged in (% of classroom teachers) → Active this school year (% of logged in)
  → Active last week (% of logged in, labelled with the week). Source: Power BI board file (first two)
  and Active Users (last two). No 50% line.
- **Weekly active teachers**, stacked bars per Power BI week since the school year began:
  *came back* (`wau − newActive`) and *first time* (`newActive = Δ Total Active Users`). Event chips
  above the bars: one-off sends (colour by tool), board switch-ons (from the Ministry tab 1
  onboarding detection that already exists, `onboardEvents`), holidays and PA days (calendar below).
  The in-progress week is drawn hatched or omitted, never as a drop.
- **Recent sends**: diverging bars, one per send in the last ~6 weeks, showing the week's weekly
  active vs expected (% above/below), coloured by verdict, "Can't tell" in grey with its reason.
  Each links to `/campaigns/:id`.
- **Biggest room to grow**: top boards by `classroom teachers − logged in`, as bars.

### 2. Campaigns

Mockup board `Campaigns.dc.html` (interactive). Top to bottom:

- **Send picker** (list or select of every send, newest first; drip is not in it).
- **Verdict box** for the picked send: **Above expected / Below expected / No clear change /
  Can't tell**, one sentence of why, and any confound flags.
- **Five checks**, as a row of tiles. Each tile: the source chip, the result (up / down / no change /
  not checked), one line of numbers, and if not checked, why.

  | # | Check | Source | Runs when |
  |---|---|---|---|
  | 1 | Did the email land? Delivered, unique open rate, click rate; compared with the median of earlier sends from the same tool | Campaign exports | Always |
  | 2 | Were teachers back in the days after? Returning teachers per school day, 5 school days before vs 5 after | Ken's tracker (history) | Tracker history covers the dates |
  | 3 | Were more teachers active that week? Weekly active in the send's Power BI week vs expected; also first-time teachers | Power BI Active Users | 3 complete prior weeks exist, send week complete |
  | 4 | Did the boards it went to beat the rest? Δ active teachers ÷ logged-in, targeted boards vs all others, the Ministry snapshot after the send vs the one before | Ministry tab 1 | `Sent to = Chosen boards` |
  | 5 | Was the featured course opened more? Δ "Teachers that accessed" for that course in the week after vs the mean Δ of the 3 weeks before | Ministry tab 4 | A featured course is set |

  Sends to principals or board admins run check 1 only, and say so ("went to principals, so it isn't
  checked against teacher activity").
- **Weekly charts** for the send: weekly active and first-time teachers, ~8 weeks around the send,
  solid line for actual, dashed line for expected, the send week highlighted.
- **Daily return panel** (check 2) as a bar chart of the 10 school days around the send.
- **Boards panel** (check 4): targeted vs others, two bars plus the list of targeted boards.
- **Featured course panel** (check 5): weekly bars for that course, send week in amber.
- **Email funnel**: delivered → opened → clicked (or replied for Yesware).
- **Every send** table: date, name, tool, sent to, delivered, open %, click %, verdict.
- **Onboarding drip** strip: weekly delivered per stage as a thin background band under the weekly
  chart (it is always on, so never given a verdict of its own).
- **"How to read this"** note: expected = average of the three weeks before; why a check can be
  "Can't tell"; that this is a before/after comparison, not a controlled test.

### 3. Boards

Mockup board `Boards.dc.html` (interactive). Tiles (boards, classroom teachers, logged in, not yet
logged in); a toggle **Classroom teachers / Licensed** for the base (default classroom); top 12
boards by gap as stacked bars (logged in + not yet); histogram of boards by share logged in; "Worth
knowing" notes (licences vs classroom teachers, boards not yet set up, return rates come from CST,
boards left out because they have no classroom-teacher figure); a full sortable table:

| Column group | Columns |
|---|---|
| Power BI · teachers | Board, Licensed, Classroom teachers, Logged in, % logged in (bar), Not yet |
| Return rate tracker (CST) | Back in last 20 school days (%), CST profile chip, Success lead |

CST profiles and their chip colours: Thriving (green), Building (blue), Steady (grey), Cooling
(amber), Concerning (red). Board names differ between sources, so join with a normaliser
(lowercase; strip "district school board", "dsb", "cdsb", "catholic", "public", punctuation; map
"conseil scolaire…" as is) plus an explicit alias table in `src/data/file/boardNames.ts` for leftovers.
Report unmatched names as Notes on the import report.

### 4. Subjects

Mockup board `Subjects.dc.html`. Teacher interactions by subject (share bar) and by grade (stacked
bars) from Power BI; three "ideas" cards generated by analytics (largest subject's share; secondary
share vs number of secondary courses; the grade where each subject peaks); **Content on offer vs
teachers using it** (Ministry tab 3 courses per level vs tab 4 teachers per level, paired bars);
**New teachers opening each course, week by week** (small multiples, one per course with the most
teachers, bars = weekly Δ of tab 4, send weeks for sends featuring that course in amber).

### 5. Data Import

Mockup board `DataImport.dc.html` (interactive). Replaces today's `DataImport.tsx` sections. Header
"Data Import — The weekly update: load this week's files, add anything by hand, check, publish",
"Last published … · next due Wed …". A 4-step strip: **Load files · Add by hand · Check · Publish**.

**Step 1 — Load this week's files.** One card per source: name, cadence, a status chip
(Up to date / Due / Optional — "Due" when the newest data is more than 7 days old), the files it
expects with a tick or a warning each, and a file chooser. Files are recognised **by content, not
name** (detectors below), so a single chooser per card is enough; also accept a drop of everything at
once onto the page and route each file.

| Card | Expects |
|---|---|
| Ministry weekly report | the workbook, or tabs 1–4 as CSVs |
| Power BI · teachers only | Active Users, Board Licensing & Login, Subjects & Grade Interactions |
| Return rate tracker (CST) | the per-board CSV downloaded from Ken's tracker; an **Open tracker** button opening the share link in a new tab |
| Campaign exports | any number of Pardot email reports, Pardot automation reports, Yesware step exports |

Then a **Campaigns** block (mockup: "Campaigns · drop in the exports"):
- Three format cards saying what each export gives and what the user must add.
- **One-off sends found** table: Send (name + subject), Tool, Date sent (editable; amber border when
  missing), Sent to (select: All classroom teachers / Logged-in teachers / Not-yet-logged-in
  teachers / Chosen boards / Principals / Board admins; shows the Pardot list it came from), Boards
  (multi-select, when Chosen boards), Featured course (select of every course in Ministry tab 4),
  Delivered, Opened, Clicked/replied, Status chip (**Ready** / **Needs a date** / **Needs who it
  went to**). Click a row to expand every metric in the export.
- **Onboarding drip** panel: per email, a bar of delivered so far, delivered, opened %, CTR, and
  "Who is in this stage" (fixed text from the drip doc). Note that weekly counts start from the
  second export.

**Step 2 — Add by hand.** Toggle "A week's numbers" / "A campaign send".
- Week: Week starting (Sunday), Weekly active teachers, Active this school year, Logged-in
  teachers, Classroom teachers; "Add week". Table of weeks with a **File** or **By hand** chip and
  Edit. A file value always wins over a hand value for the same week unless the user edits it.
- Send: Date sent, Name, Tool (Pardot / Yesware / In-app / Webinar / Other), Sent to, Boards,
  Featured course, Delivered, Opened, Clicked; "Add send". For sends with no export (webinars,
  in-app, conferences).
- Also: holiday / PA day entry (date, name, all boards or chosen boards).

**Step 3 — Check.** A list of findings with a chip **Looks right / Check / Note**. Required findings:
in-progress Power BI week kept but not charted; board rows sum to the totals shown; Ministry
(Wednesday cut-off) vs Power BI (Saturday cut-off) differ by a few days — headline uses Power BI;
boards with licences far below classroom teachers (not yet set up) — their switch-on week is marked;
sends missing a date or audience; unmatched board names; a drip email that vanished or shrank between
exports; sends to principals/admins are listed but not checked against teachers.

**Step 4 — Publish.** "Preview in this tab" and "Publish as Live" (existing flow), with
"Anything you didn't load this week is kept from the last publish."

## Data sources and file layouts

All files below live in `C:\Users\quanj\Downloads` on Justin's machine. Read them only from there,
in a scratch script, to verify parsers. Build synthetic fixtures with the same layout for anything
committed.

### Power BI · teachers only (weekly; weeks start Sunday)

**Active Users** — e.g. `Active Users (teachers nov 18).csv`, UTF-8 with BOM.
```
Week,Total Active Users,Weekly Active Users
2026-07-26 00:00:00,<int>,<int>
```
- `Week` is the Sunday the week starts. Rows start in late July (before the school year).
- `Total Active Users` is a **running total for the year** (distinct teachers active since the
  start) → `active_ytd`. `Weekly Active Users` → `wau`. `newActive = Δ active_ytd`.
- The **last row is usually an in-progress week** (export taken mid-week). Treat a week as complete
  only if `week_start + 7 days ≤ export date`; ask for the export date on load (default: today) and
  keep incomplete weeks out of every chart and check.
- Unlike the Ministry report, **this gives a real weekly active figure for 26/27.** That revives
  `wau` for 26/27 (V5 had none).

**Board Licensing & Login** — e.g. `Board Licensing & Login (teachers nov 18).csv`.
```
Board Name,Licensed Admins,Grade 1-8 Classrooms,Secondary Teachers (FTE),Total Classroom Teachers,Licensed Teachers,Logged In Teachers,Login Rate,Invited Students
```
- One row per board (64 boards in the Nov 18 file), no totals row. Full board names
  ("Thunder Bay Catholic District School Board").
- `Total Classroom Teachers` = Grade 1-8 Classrooms + Secondary Teachers (FTE). Blank for
  "Provincial and Demonstration Schools" → exclude from classroom-teacher totals, list it in the
  "left out" note.
- `Login Rate` = logged in ÷ classroom teachers, as "52%". It can exceed 100% (logged-in counts
  include non-classroom staff). Don't import it; recompute.
- It is a **snapshot with no date**: stamp it with the export date on load and keep every
  snapshot, so board history accumulates week to week.

**Subjects & Grade Interactions** — e.g. `Subjects & Grade Interactions (teachers nov 18).csv`.
```
Subject and Grade,Department Subject,Grade,Interactions
English/Language,English,9,<int>
```
- Subjects: English/Language, Mathematics, Science, Social Studies, Other. Grades 1–12 plus
  "Multi". Some `Department Subject` values contain commas inside quotes (e.g. a First Nations,
  Métis and Inuit studies course) — use PapaParse, never `split(',')`.
- A snapshot (interactions so far this year); stamp and keep like the board file.

**Total Licensing & Login** — don't import (see decisions).

### Ministry weekly report — "Edwin Weekly Data Update for EDU" (weekly; Wednesday snapshot)

Already parsed by `src/data/file/edu.ts` (V5): tab 1 board uptake → `BoardReport.boards`, tab 2 user
adoption → province facts, tab 4 resource usage → `BoardReport.resources`. **New in v0.6.0: read
tab 3, Course Availability.** Layout:
```
,Week of,7-Oct-26,14-Oct-26,…
Level,Course,Available Courses,Available Courses,…
EN Elementary,Total,<n>,<n>,…
EN Elementary,The Arts,<n>,…
```
`classifyEduTab` already recognises it ("Available Courses"). Add `courses?: CourseRow[]`
(`{level, course, values[]}`) to `BoardReport`, parsed like `parseResources`. Weeks pre-laid for the
rest of term show 0 or blank: ignore them as tab 2 already does. Tab 4 for comparison:
```
,,Week of,7-Oct-26,…
Level,Course,Expected Total of Teachers (EDU),Teachers that accessed,…
EN Elementary,Total,,<n>,…
EN Elementary,Extended French,,n/a - not yet available,…
```
Tab 4 counts are running totals → weekly new teachers per course = Δ between snapshots.

### Return rate tracker (CST, Ken) — daily

- Share link: held by Justin, **not written here** — anyone with it can open the tracker, which holds real
  per-board figures and success-lead names, and this file is committed to a public repo. Data Import keeps it in
  the browser only (localStorage), never in source.
- **It can't be fetched by the dashboard.** Tested 19 Nov: a plain GET of the share link returns
  claude.ai's page shell (HTTP 200, ~37 KB HTML); the numbers load afterwards inside a sandboxed
  frame from claude.ai's own storage. There is no public data URL. So: an **Open tracker** button +
  **CSV upload**. Justin is asking Ken to add a "Download CSV" button.
- What the tracker holds (its datasets, as read on 19 Nov):
  - `boards` — "Per-board teacher counts by Last Seen window (instructional days) from the latest
    daily teacher export, with Total Classroom Teachers, success lead and tier (from the OEB2 Jira
    project)."
  - `history` — "One row per board per export day, built from the daily teacher exports."
  - `windows` — "The first instructional day of each window for the latest export…"
- The tracker's board table shows these columns: **Profile, Board, Lead, Classrooms, Users, 1D,
  5D, 10D, 20D, Since Aug 1, DAU/MAU, WAU/MAU**, filterable by success lead and Tier (T1/T2).
- Its definitions (from the tracker's "How these are counted" note):
  - **1D–20D are return rates**: teachers seen in the last N school days ÷ teachers seen since
    Aug 1, with that base capped at the board's Total Classroom Teachers (rate capped at 100%).
    Counts are cumulative, so 5D includes 1D.
  - **Since Aug 1 is reach**: teachers seen ÷ Total Classroom Teachers, capped at 100%.
  - **Classrooms** = Total Classroom Teachers (Grade 1-8 classrooms + secondary FTE) — the same
    figure as the Power BI board file.
  - Windows count back in **instructional days** from each export date, using the 2026–27 Kawartha
    Pine Ridge DSB calendar (187 days) for every board; Thanksgiving (Oct 12) and the Oct 26 PA day
    are skipped. Reuse this as the default calendar for confound flags.
  - **Profiles** use each board's percentile rank among the 60 boards: level = mean of its four
    window ranks (above/below 50th); direction = 1D/5D ranks vs 10D/20D ranks. Thriving = high and
    building; Cooling = high but recent ranks lower; Building = low but recent ranks higher;
    Concerning = low and falling; Steady otherwise. **Show CST's profile as given; don't recompute.**
  - The Boards page's "Back, 20 days" column is **20D**.
- **The exact CSV columns of the download aren't confirmed** (the tracker's data files couldn't be
  read through the artifact). Build the importer against header aliases for the columns above plus an
  export date, and show a clear "unrecognised columns: …" finding. Confirm with the first real file.
  Accept the latest-per-board shape and the daily `history` shape; check 2 needs `history` (1D per
  board per export day).
- Don't commit success-lead names; they come in with the file.

### Campaign exports — detect by layout

**A. Pardot email report (one send)** — e.g. `Individual Pardot Send (nov 18).csv`. Not a table:
key/value lines.
```
261101 - MKT - Nurt - Teacher - ON - November Academy Newsletter,
View email,
…
Campaign,Edwin Monthly Newsletter - 2025+
Subject,Halfway to the holidays - November tips from Edwin!
Started At,2026-11-01 6:06
Sent To,"Commercial Team Internal , Master Edwin Active Teacher List 26/27"
Suppressed From,Marketing Email Suppression List 26/27
Total Sent,"12,345"
Total Bounced,5 Soft and 21 hard
Total Delivered,"…"
Unique HTML Opens,"…"
Unique Clicks,"…"
Total Opt Outs,…
Prospects on Recipient Lists,"…"
Suppressed Prospects,"…"
```
(Numbers shown above are placeholders.) Detect: a line starting `Started At,` and one starting
`Total Delivered,`. Name = first line minus the trailing comma. Date = `Started At`. Numbers are
quoted with thousands commas. **Audience from `Sent To`** via a remembered list map
(list name → audience); ignore internal lists (contain "Internal"). Unknown list → status
"Needs who it went to". Keep every key in an `extra` map for the expanded row.

**B. Pardot automation report (a drip)** — e.g. `Onboarding Drip Automation (nov 18).csv`. A table:
```
"Name","Sent","Delivered","Hard Bounces","Soft Bounces","HTML Opens","Total Clicks","CTR"
"Stage 4 Email 3 - Onboarding Drip 2026",<n>,<n>,<n>,<n>,<n>,<n>,"5.17%"
…
"Completion Email  - Onboarding Drip 2026",…
```
Detect: header exactly these columns. Parse stage and email from the name
(`/Stage (\d) Email (\d)/`, or `Completion`); the drip name is the text after ` - `.
**Running totals with no dates.** Store each export as a snapshot stamped with its export date;
weekly volume per email = Δ Delivered between consecutive snapshots (first snapshot → no weekly
figure). HTML Opens counts repeat opens (rate runs high — label it). A drip is **not a send**: it gets
no verdict, it is drawn as a background band.

**C. Yesware sequence step** — e.g. `Individual Yesware send (nov 18).csv`. A stacked layout,
value line then label line:
```
Edwin Informational Sessions for Families     ← sequence name
Automated Email 1                             ← step name
1%      / Reply Rate
77%     / Open Rate
0%      / Click Rate
10      / Replied
0       / Scheduled
882     / Delivered
0       / Skipped
Subject / <subject line>
Email Body / <multi-line quoted body, ends with attachment names>
```
(Values illustrative.) Detect: lines `Reply Rate`, `Open Rate`, `Delivered` each preceded by a value.
No date, no audience → user supplies both. Opened = round(Open Rate × Delivered). Ignore the body
after `Email Body` (don't store it).

**D. Today's cleaned campaign sheet** (`Marketing Communications Metrics_Cleaned_Corrected.csv`,
parsed by `campaignsFromStackedCsv` in `edwin.ts`) holds 25/26 campaigns already in Live. Keep that
parser; it stays the route for 25/26.

Unreviewed: `C:\Users\quanj\Downloads\Welcome Drip Campaign (26_27).csv` — likely another
automation export; check its layout and add it to detection if so.

### Onboarding Drip 2026 (from `Edwin Onboarding Drip 2026.md`)

| Stage | Who is in it | Leaves when | What the data can show |
|---|---|---|---|
| 1 Log in | Access created, no login | First login | Power BI logged in (board snapshots over time) |
| 2 Find content | Logged in, LO access count < 1 | Opens a lesson/activity | Ministry tab 4 / Power BI interactions |
| 3 Use in class | Stage 2 done, no classroom use | Any of: resources opened, LO share link created, Presentation Mode used | **Not in any export** |
| 4 Share with students | Stage 3 done, invites below threshold | Student invites reach threshold | Power BI `Invited Students` |
| Completion | All conditions met | — | — |

Stage 1 Email 1 is the Day 0 **SendGrid** access email, so it is **absent from Pardot's export** —
expected, not an error. Emails per stage: 3 (stage 1 has Email 2 and 3 in Pardot). Show "Who is in
this stage" with the wording above.

### School calendar (for confound flags)

`src/data/calendar.ts` is synthetic and blocked by check-layers — don't use it. Add
`src/data/schoolCalendar.ts` (real, no figures, safe to commit) with Ontario 2026/27 dates and let
Justin add PA days by hand on Data Import. Ken's tracker uses the 2026–27 Kawartha Pine Ridge DSB
instructional calendar (187 days; includes an Oct 26 PA day) for every board — use the same one so
the two agree. Confirm these before relying on them:
Thanksgiving Mon Oct 12 2026 · winter break Mon Dec 21 2026 – Fri Jan 1 2027 · Family Day Mon Feb 15
2027 · March break Mon Mar 15 – Fri Mar 19 2027 · Good Friday Mar 26 / Easter Monday Mar 29 2027 ·
Victoria Day Mon May 24 2027. PA days vary by board.

## Analytics to write (`src/analytics/`)

New file `impact.ts` (and small helpers elsewhere). Pure functions over the data source; no React.

- **`funnel(asOf)`** → classroom teachers, logged in, active YTD, active last complete week, with
  each share and the as-of dates. Logged in and classroom teachers come from the newest Power BI
  board snapshot (summed, excluding rows without classroom teachers).
- **`weeklySeries()`** → per complete Power BI week: `wau`, `newActive`, `cameBack = wau − newActive`,
  `share = wau ÷ logged in` (logged in = the latest board snapshot on or before that week; null if
  none), `complete: boolean`.
- **`expected(week, metric)`** = mean of the **three complete weeks before**. Null (→ Can't tell,
  "fewer than 3 weeks before it") if any is missing.
- **`verdictBand`**: "No clear change" when |actual − expected| / expected < `max(NO_CHANGE_MIN,
  NO_CHANGE_K × sd)`, sd = standard deviation of the week-on-week % change over the 6 complete weeks
  before. Put `NO_CHANGE_MIN = 0.03`, `NO_CHANGE_K = 1` in `constants.ts` with a comment that they are
  a judgement, not calibrated, and should be revisited after a term of data.
- **`confounds(week)`** → board switch-ons that week (existing `onboardEvents` over the Ministry
  report, mapped to the Power BI week containing the snapshot), holidays/PA days, other sends in the
  same week. Any board switch-on or a holiday → verdict "Can't tell" with the reason; another send in
  the same week → the verdict stands but says "shared with <send>".
- **`sendChecks(sendId)`** → the five checks: `{ key, ran: boolean, result: 'up'|'down'|'flat'|null,
  reason?, figures }`, rules as in the Campaigns table above. Check 1 compares with the median of
  earlier sends from the same tool (null if none).
- **`sendVerdict(sendId)`** → from check 3 (the primary) + confounds: Above / Below / No clear change
  / Can't tell (+ reason). Sends to principals/admins → "Not checked against teachers".
- **`targetedVsRest(sendId)`** (check 4) → for the Ministry snapshots just before and just after the
  send: per board Δ teacherActive ÷ teacherLoggedIn; mean for targeted boards vs the rest; n of each.
- **`courseLift(course, sendDate)`** (check 5) → weekly Δ of tab 4 for that course: the week after vs
  mean of the 3 before.
- **`dailyReturn(sendDate)`** (check 2) → from the CST history: province (or targeted boards')
  returning teachers per school day, 5 before vs 5 after, skipping non-school days.
- **`dripWeekly()`** → per stage and week, Δ delivered between consecutive drip snapshots.
- **Boards**: `boardGaps(base: 'classroom'|'licensed')`, `loginShareHistogram()`, joined CST columns.
- **Subjects**: `subjectShares()`, `gradeBySubject()`, `subjectIdeas()`, `supplyVsUse()` (tab 3 vs
  tab 4 by level), `courseWeeks(topN)`.

`campaignImpact`, seasonal baselines and `null-test` stay in the code for 25/26 and Sample, but no
v0.6.0 page calls them. Don't delete them in this pass.

## Data model changes (`src/data/`)

Today everything flows through `InputFiles` (`src/data/file/load.ts` L113) → `buildInput`
(`src/data/file/input.ts`) → one `DataSource` per school year → `src()`. Live stores
`{ publishedAt, input: InputFiles }` at `live/edwin-live.json` (`api/live.ts`). Keep that road.

1. **Extend `InputFiles`** with:
   ```ts
   powerbi?: {
     active?: Stamped<string>;            // newest Active Users CSV (it carries full history)
     boards?: Stamped<string>[];          // every Board Licensing snapshot, by export date
     subjects?: Stamped<string>[];        // every Subjects & Grade snapshot
   };
   cst?: Stamped<string>[];               // Ken's CSVs, by export date (keep the last ~60)
   sends?: SendRecord[];                  // one-off sends: parsed exports + hand-entered
   drip?: Stamped<string>[];              // automation-report snapshots
   manual?: {
     weeks?: ManualWeek[];                // hand-entered week numbers
     calendar?: CalendarEvent[];          // PA days etc.
     listAudience?: Record<string, Audience>; // Pardot list → audience (remembered)
   };
   ```
   `Stamped<T> = { asOf: string /* ISO date */; text: T }`. `SendRecord = { id, name, subject?,
   tool, date?, audience?, boards?: string[], featuredCourse?, delivered, opened?, clicked?,
   replied?, extra: Record<string,string>, from: 'file'|'hand' }`. Keep raw text where the existing
   design does (so parsers can improve later), but store sends parsed (Justin edits them).
   Watch the 4 MB Blob body limit (`api/live.ts`): CST history is the risk; cap it.
2. **New parsers** in `src/data/file/`: `powerbi.ts`, `cst.ts`, `campaignExports.ts`
   (`detectCampaignExport(text) → 'pardot-email'|'pardot-automation'|'yesware-step'|null` plus one
   parser each), `boardNames.ts`, and tab 3 in `edu.ts`. One `detectFile(name, text|buf)` router for
   the drop zone, returning the card it belongs to.
3. **26/27 facts.** In `buildInput`, when `powerbi.active` is present, build the 26/27 daily facts
   from it at weekly grain (`week_starting`, `wau`, `active_ytd`) and take `cumulative_logins` from
   the Ministry adoption tab as today; hand-entered weeks fill gaps (a file value wins). Keep the
   26/27 source standalone (no 25/26 baseline).
4. **New `DataSource` fields** (optional, so Sample and 25/26 still type-check): `powerbi?`
   (parsed board snapshots, subjects, weekly series, completeness), `cst?`, `sends?`, `drip?`,
   `calendar?`. `BoardReport.courses` for tab 3.
5. **`api/live.ts` POST validation** currently requires usage *and* `campaigns`; relax to "at least
   one of: dailyFacts, edu, powerbi". Bump the stored shape with a `schema: 2` field and keep reading
   the old shape.
6. **Keep the rest from Live** (`DataImport.tsx` L405–433) must merge the new keys: anything not
   loaded this time is taken from Live; snapshot arrays are **appended** (dedupe by `asOf`), sends
   merged by id (an edited send wins), manual entries kept.
7. **Sample mode.** The synthetic source has none of the new data, so the new pages would be empty on
   Sample. Recommended: add synthetic generators for the new inputs (Power BI weekly series, board
   snapshots, a few sends, a drip) in `src/data/synthetic*`/`scripts`, so the public site still demos.
   Ask Justin; the alternative is to show an empty state on Sample.

## Pages that go

Remove from `NAV` (`src/components/nav.ts`) and `App.tsx`: Marketing Performance (`/marketing`),
Campaign Impact (`/campaign`, `/campaign/:id` → replaced by `/campaigns`), Activity Timeline
(`/timeline`), Adoption & Engagement (`/adoption`), Segments (`/segments` → replaced by Subjects),
Campaign Calendar (`/calendar`), Board Uptake (`/boards` → rebuilt as Boards). Redirect old paths to
their replacement. Delete page files and components that nothing else imports once the build is
green (`AdoptionViz`, `ProductImpact`, `MethodologyModal`, `InsightStrip` if unused…). Today → new:

| Today | v0.6.0 |
|---|---|
| Executive Overview | Overview (rebuilt) |
| Campaign Impact, Marketing Performance, Activity Timeline, Campaign Calendar | Campaigns |
| Board Uptake | Boards |
| Segments | Subjects |
| Adoption & Engagement | hidden (its useful funnel moves to Overview) |
| Data Import | Data Import (reworked; Manual data and Generic CSV sections fold into "Add by hand" and an "Advanced" collapsible) |

## Build order

Each step ends with `npm run typecheck`, `npm run check:layers`, `npm run build` passing.

1. Branch `feat/simplify-v06` from `feat/edu-2627`.
2. Parsers + detectors with **synthetic fixtures** in `scripts/fixtures/` (same layouts as above,
   made-up numbers) and a `scripts/parse-test.ts` (`npm run parse-test`) asserting each fixture
   parses and is detected correctly, including the in-progress week, the quoted-comma subject, the
   Provincial Schools blank row, the n/a resource row, and Stage 1 Email 1 absent.
3. `InputFiles` extension, `buildInput`, Live schema 2, keep-the-rest merge.
4. Analytics (`impact.ts` etc.) with a synthetic scenario test in `parse-test` (a planted +20% week
   reads "Above", a board switch-on week reads "Can't tell", < 3 prior weeks reads "Can't tell").
5. Data Import page (the loading path must work before the pages have data).
6. Overview, Campaigns, Boards, Subjects; nav and routes; remove old pages.
7. Real-file check **from a scratch script outside the repo** reading `C:\Users\quanj\Downloads`:
   every file detected and parsed; board sums reconcile with what Power BI shows; the drip parses 12
   emails; the Pardot send gets its date and list; the Yesware step gets no date. Print counts, not
   figures, in any summary that might be pasted anywhere.
8. Bump to **v0.6.0** (`package.json` and the rail footer label), update `README.md` and
   `HANDOFF.md`'s current-state sections, and add a "What was built" section to this file.
9. Justin reviews on `npm run dev` with Preview (Live can't be reached from localhost — known), then
   push and let Vercel deploy, then Publish.

Verification that must stay true: `npm run null-test` output unchanged (the old attribution engine is
untouched); `check:layers` green; no real figure in any committed file (`git diff` review before
each commit — search for 4+ digit numbers in new non-test files).

## Weekly routine after the build

1. Export Power BI teachers-only CSVs (Active Users, Board Licensing & Login, Subjects & Grade).
2. Export the Ministry report (workbook or 4 tab CSVs).
3. Download Ken's CSV from the tracker.
4. Export Pardot email reports for the week's sends, the Pardot automation report for the drip, and
   any Yesware steps.
5. `/data` → drop everything → fill dates/audiences/featured courses → read Check → Preview →
   Publish as Live.

## Open questions

- **Ken**: add a "Download CSV" to the tracker; confirm its columns.
- **Ministry**: what tab 2's "Total Teachers Licensed" counts (it is narrower than Power BI's
  licensed teachers).
- **Justin**: keep or drop the Leadership/PMM view toggle; Sample mode — synthetic data for the new
  pages, or an empty state; confirm the 2026/27 calendar dates; the list → audience map for any other
  Pardot lists; whether `Welcome Drip Campaign (26_27).csv` belongs in the import.
- More 26/27 one-off sends are needed before Campaigns says much: so far one Pardot newsletter
  (Nov 1, logged-in teachers) and one Yesware step (Oct 16, principals).

## Pushing from this machine

Git is user-installed and not on PATH in fresh shells:
```powershell
$env:Path = "C:\Users\quanj\AppData\Local\Programs\Git\cmd;" + $env:Path
$env:GIT_TERMINAL_PROMPT = "1"; $env:GCM_INTERACTIVE = "true"
git -c credential.interactive=true push -u origin <branch>
```
`gh` isn't installed. Vercel deploys `main` automatically; env vars `LIVE_VIEW_PASSWORD`,
`LIVE_PUBLISH_PASSWORD`, `BLOB_READ_WRITE_TOKEN` are already set there.

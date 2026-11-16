# Edwin PMM Dashboard — Handoff V5

**Owner:** Justin Quan, Product Marketing Manager, Nelson Education
**Covers:** the session of 16 November 2026: 2026/27 usage arrives, as the province's weekly report
**Companion to:** `HANDOFF.md` (the current state), `HANDOFFV2.md`–`HANDOFFV4.md`

---

## What this was

From 2026/27 Nelson sends the Ministry a weekly report, **Edwin Weekly Data Update for EDU**. It is
the first 26/27 usage the dashboard has seen. This session taught the dashboard to read it, to keep
it apart from 25/26, and to show it board by board. Version 0.4.0 → 0.5.0.

No real figure from the report is in this repository. The files were read where they sit (in
Downloads) by a script in a scratch directory, and the numbers reach Live only through **Publish**,
which sends them to the private Blob store.

## The report, and what it is not

Four tabs, exported as CSV (Windows-1252) or kept as the workbook:

| Tab | Holds | Used as |
|---|---|---|
| 1 Board Uptake | Per board, per weekly snapshot: board users, board active users, teacher users, teachers that logged in, teacher active users | The board view and onboarding detection |
| 2 User Adoption | Province totals per snapshot | **Required.** Licensed teachers → `provisioned`; teachers logged in → `cumulative_logins`; active teachers → `active_ytd` |
| 3 Course Availability | Courses on offer per subject | Not read: it is supply, not usage |
| 4 Resource Usage | Teachers who opened a resource, per course | The resource table on Board Uptake |

The point that shaped everything: **every usage figure in it is a running total for the school
year.** "Total Active Teacher Users" counts everyone active at any time since the year began; it
only rises. The 25/26 rollup's "Weekly Engaged Teachers" counted teachers active *in that week*. So
the 26/27 report has no weekly-active figure, and nothing in the dashboard pretends it does:
`active_ytd` is its own metric, never mapped to `wau`.

Snapshots are "data as of" a Wednesday. Each is treated as the week *ending* on it, so the Nov 11
snapshot covers Nov 5–11, and Nov 11 less Nov 4 is exactly the teachers who first logged in during
those days. The first snapshot's weekly difference is left blank (NaN through the loader, read as a
missing day by `sumOn`), because its counts did not start at zero.

## Decisions, made by Justin before any code changed

| Question | Choice |
|---|---|
| What to build | **Both**: a board uptake page, and 26/27 fed into the existing trends |
| Denominator for rates | Tab 2 **Total Teachers Licensed**. Tab 1's per-board teacher accounts do not reconcile with it (they sum to far more), so per-board shares are of logged-in teachers, never of licensed |
| 25/26 vs 26/27 | **Kept separate.** No 25/26 dotted line under 26/27 — the pilot and the province-wide rollout are different populations |

## What changed

**One source per school year.** `src/data/file/input.ts` (`buildInput`) is now the road every
import, preview, manual edit and Live fetch takes. It builds the 25/26 rollup and the 26/27 report
into **separate** `DataSource`s, each through `buildFileSource` with its full validation. Joining
them would have been wrong three ways: a pilot line under a rollout, the history passing 374 days and
switching seasonal adjustment on against the pilot, and coverage that could not say what each year
has. `src/data/source.ts` holds the list; `src()` is the selected year's, moved by `selectFor()` when
the school year changes. `period.ts` offers every year any source touches and measures each year's
window against its own source. Sample has one source, so nothing changes for it.

**The contract.**
- `wau` is optional. A source needs at least one usage column instead.
- New metrics `activeYtd` and `newActive` (`active_ytd`, `new_active`), the latter differenced from
  the former exactly as `new_logins` is from `cumulative_logins`.
- `Coverage.standalone` carries the reason a source deliberately has no prior year; the import
  report and the Overview say "kept apart from the pilot" rather than "supply last year".
- `DataSource.boards` carries the board report beside the daily rows.
- A blank cell in a present weekly-count column is NaN ("no figure that week"), not zero.

**Reading the report.** `src/data/file/edu.ts` recognises tabs by content, not file name (the file
named "Nov 4" held data to Nov 11). It reads "7-Oct-26", "Data as of October 7, 2026" and Excel
serials; `" 202,549 "` as a number; "n/a – not yet available" as missing with its reason kept. Weeks
pre-laid for the rest of the term are ignored until they carry a licensed-teacher total.
`decodeText()` reads Windows-1252 exports correctly, so "Métis" survives.

**Board analytics.** `src/analytics/boards.ts`: province weeks, the board table, resource lines, and
two things worth knowing about:
- **Onboarding detection.** A board whose teacher accounts gain ≥ 500 *and* at least double in a
  week is a board being switched on. On the November data that flags exactly four boards, and
  correctly leaves out a large board that added accounts with no login surge. Those weeks are drawn
  as dashed amber lines on the Overview trend and the Timeline, and split out of each week's new
  logins on Board Uptake, so a board arriving is not read as a campaign response.
- **Anomalies.** Impossible rows (more active than logged in, more logged in than accounts), running
  totals that fall by more than a correction, boards not adding to the province, and the known
  tab 1 / tab 2 mismatch. Shown on the import report and on Board Uptake, never corrected.

**Pages.**
- **Board Uptake** (`/boards`, Product Marketing view only; the nav hides it in Leadership):
  licensed → logged in → active; new logins and newly active per week with the onboarding share;
  a sortable, filterable table of all boards; resource use by course (flagged as overlapping);
  data notes.
- **Executive Overview**, for a year with running totals and no weekly actives: *Active this school
  year* (share of licensed, labelled as not the 50% monthly-active OKR), *Logged in this school
  year*, *New logins this week* (with newly active and the onboarding share), and *Weekly active
  teachers* shown unavailable with the reason.
- Every page that read weekly actives now checks coverage first, since a missing column reads as
  zero: Adoption's gauges, Segments, the attribution volume gate. Trend charts and the Timeline open
  on the first metric the selected year has.
- **Data Import**: a third slot for the weekly report (the workbook, or the tabs as CSVs chosen
  together), and **Keep the rest from Live**, so a weekly update is one file pick that keeps 25/26
  and the campaigns as published. The validation report shows one summary per school year.
- **Manual data** carries the weekly report through untouched, so a hand edit to 25/26 cannot
  publish over 26/27.

## Weekly routine from here

1. Export the four tabs (or keep the workbook).
2. `/data` → **Load your Edwin exports** → choose the weekly report files, leave **Keep the rest
   from Live** ticked → **Load and validate**.
3. Read the report: the 2026/27 summary, any new anomaly.
4. **Preview in this tab** to check, then **Publish as Live**.

## Worth asking the data team

- Why tab 1's teacher users sum to far more than tab 2's licensed teachers. Until that is answered
  no per-board share of licensed teachers can be shown.
- Whether a weekly (or monthly) active count can be added. It is the one thing that would restore
  the active-teacher rate and the OKR gauges for 26/27.
- One board on Oct 21 reports more active teachers than logged in, and more logged in than accounts.

## Verification

- `npm run typecheck`, `npm run check:layers` — pass.
- `npm run null-test` — output **byte-identical** to before the change.
- `npm run export-sample` — round trip passes (worst drift 0.11%).
- `npm run build` — passes.
- The real report and the real 25/26 rollup together, from a scratch script: both years build;
  2026/27 resolves to its own source with no dotted line and no seasonal adjustment; the first
  week's new logins are blank; the province figures match a hand reconciliation of tab 1 against
  tab 2; tabs are recognised from their contents; "Métis" decodes.
- Not done here: a visual pass in the browser with real data, which has to happen on Preview.

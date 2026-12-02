# Edwin PMM Dashboard — Handoff V9

**Owner:** Justin Quan, Product Marketing Manager, Nelson Education
**Covers:** the sessions of 1–2 December 2026, end to end. v0.6.0 is complete and reviewed by Justin.
**Status:** **v0.6.0 is live.** `main` was fast-forwarded to this branch and pushed on 2 Dec 2026; Vercel deployed it
(checked: v0.6.0, five pages, Live still reads its data). Still to do: Justin publishes the Dec 1 pull to Live.
**Read with:** `README.md` (the app as it is now), `HANDOFFV6.md` (the v0.6.0 brief), `HANDOFFV7.md` (Milestones
1–2 and the decisions behind them), `HANDOFFV8.md` (Milestone 3 detail and the old→new commit ID table).
`HANDOFF.md` describes the codebase only up to v0.5.0.

---

## Start here (for a fresh session)

1. **The repo is public.** Never commit a real Edwin figure, a real export, or a link that opens real data. Real files
   live under `C:\Users\quanj\Downloads` and are read only by throwaway scripts in the session scratchpad, printing
   counts and checks, never figures. `scripts/fixtures` holds made-up files in the real layouts.
2. **Don't push** without Justin's go-ahead (he gave it for Milestone 4). Commit only when he asks.
3. **Real one-off sends (Pardot / Yesware) are on hold** until Justin supplies them. Every page reads well with zero sends.
4. **Gates** before every commit: `npm run typecheck`, `npm run check:layers`, `npm run parse-test` (185 checks),
   `npm run build`. `npm run null-test` output must not change (it guards the old 25/26 engine).
5. **Running it:** `npm run dev` (http://localhost:5173, or 5174 if taken). Pages are empty until files are loaded on
   Data Import and previewed. To check pages with no real data, load the fixtures into a Preview: in the browser
   console on `/data`, fetch `/scripts/fixtures/*.csv` from the dev server, build an `InputFiles` object and store it
   in `sessionStorage["edwin-pmm.import.v1"]`, then reload. Chrome screenshots time out on this machine; read pages
   with `get_page_text` or JavaScript.

## What the app is now (v0.6.0)

Five pages, all on the weekly 2026/27 sources:

| Page | Question | Main sources |
|---|---|---|
| Overview `/` | How is Edwin doing, and when did marketing send something? | Power BI, Ministry report, sends |
| Campaigns `/campaigns` | Did this send move anything? (verdict + five checks) | all five |
| Boards `/boards` | Where should the next send aim? | Power BI board file, Ken's CST tracker |
| Subjects `/subjects` | What should the next send feature? | Power BI subject usage, Ministry tabs 3 and 4 |
| Data Import `/data` | The weekly update | everything |

Overview, Boards and Subjects have an **Ontario / Alberta / Canada** switch. Sample mode shows "Switch to Live to see
this" on every page. The old v0.5.0 pages, the Leadership / Product Marketing toggle and the date filter bar are gone;
old paths redirect.

## What we accomplished (1–2 Dec 2026)

### 1. The regular weekly pull reads cleanly
Justin's pull is `Downloads\Dec 1 Data Pull\` with three folders: Power BI, Ministry Data Report, Ken's Return Rate.
- **Ken's tracker download** (three files). `ontario-return-rate-history.csv` is loaded. It holds **counts**
  (date, board, lead, tier, classrooms, accounts, ever, d1, d5, d10, d20, aug1), which an earlier version misread as
  rates. Rates are now worked out by the tracker's rule in `returnRate()` (`analytics/impact.ts`). The undated
  boards file (a repeat of the newest day) and the windows summary are recognised and set aside, so nothing is
  counted twice.
- **CST profile chip:** dropped (Justin's option c). It isn't in the download and isn't recomputed.
- **No overlap:** re-exported Power BI weeks keep only the newest export; board and subject snapshots are kept by
  export date. A real-data run showed no week counted twice and no stray figures.
- **Ministry report:** its newest snapshot is Nov 11 and that's all there is. Kept: it gives Ontario's logged-in
  count for weeks before the Power BI board files began, board switch-ons, and tabs 3 and 4.
- **Fixed:** a stray backspace byte in the French board-name pattern made French boards show as unmatched. Old copy
  on the Provenance note and the error screen was updated (both components were later removed with the old pages).

### 2. Regions: Ontario, Alberta, Canada
Campaigns go to one of three regions, and Power BI now exports Active Users, Board Level Data and Subject Usage
**per region**.
- The region comes from the **file name** ("(Ontario)", "(Alberta)", "(Canada)"; no region = Ontario). The
  accounts layout ("Board Level Data" outside Ontario) is Canada unless the name says Alberta.
- **Canada's logged-in count = Ontario's board file + the Canada accounts file** from the same Sunday week. Data
  Import warns if a Canada file has no Ontario partner that week.
- **Each send has a region** (default Ontario; a Region picker on the send forms) and is judged on that region's
  Power BI. Sends share credit when regions overlap (same region, or either is Canada).
- **Ontario-only data:** the Ministry report and CST. They are never Canada's denominator, and the daily-return,
  targeted-boards and featured-course checks are skipped for Alberta sends, saying why.
- **Alberta needs a "Board Level Data (Alberta)" export** each week. Without it, Alberta sends read "Can't tell"
  with a note naming the missing file, and Boards has no Alberta view.
- The "How a send is judged" ⓘ has a Region section.

### 3. Milestone 3: Boards, Subjects, clean-up, v0.6.0
- **Boards:** three tiles, the twelve boards furthest short, a histogram by share logged in, "Worth knowing" notes
  worked out from the data (licences per classroom teacher, boards not yet set up, where return rates come from,
  boards left out), and a sortable table with CST's 20-day return rate and success lead joined by board name.
  Compare against **classroom** or **licensed** teachers; outside Ontario only licensed exists, so it's locked.
- **Subjects:** share of interactions by subject (top four + Other), use by grade, three suggestions worked out from
  the figures, and for Ontario the Ministry's courses on offer vs teachers using them, plus new teachers per course
  week by week with featured-send weeks in amber.
- **Removed:** the view toggle, the filter bar and methodology strip, eight old pages and the components only they
  used. The 25/26 analytics are kept, unused, as HANDOFFV6 said.
- **v0.6.0** in `package.json`; README rewritten.
- Checked on real files (counts only): Ontario Boards measures every board with a classroom figure against
  classroom teachers, CST joins all of them with no unmatched names, return rates are all between 0 and 1;
  Subjects adds up in all three regions.

### 4. Justin's review fixes
- On Overview, picking Alberta moved the region switch to the far right; then the date chips moved beside it instead
  of below. Both were line wrapping (Alberta shows fewer chips). The switch now has its own line with the chips
  always below, on Overview, Boards and Subjects. Checked: same position in every region.

### 5. Ken's link removed from git history
Ken's tracker share link sat in one line of `HANDOFFV6.md` in the HANDOFFV6 commit. That line now reads "held by
Justin, not written here"; every later commit was rebuilt, and the old objects were purged. No object in the repo
holds the link, the newest code is identical, and GitHub's `main` was never affected (the link was never pushed).
**All commit IDs from the HANDOFFV6 commit on changed**; the old→new table is in `HANDOFFV8.md`.

## Commits on `feat/simplify-v06` (newest first, after `main`)

| Commit | What |
|---|---|
| (newest) | HANDOFFV9 (this file) |
| `33a4b05` | HANDOFFV8: link out of history, old→new ID table |
| `dac1ff2` | Region switch on its own line, chips below |
| `657c2f1` | Region switch first in its row |
| `9f462a5` | HANDOFFV8 commit note |
| `92842c8` | Milestone 3: Boards, Subjects, old pages removed, v0.6.0 |
| `ede4666` | Regions + Dec 1 importer fixes + copy fixes |
| `6d3b7f7` | Milestone 2: Overview, Campaigns, impact analytics |
| `7f75a55`, `6f3a758`, `0db3dbe` | HANDOFFV7, drip-layout refusal, denominator decision |
| `82371e3` | Milestone 1: weekly sources, Data Import rebuilt |
| `52a8875` | HANDOFFV6 (tag `checkpoint-pre-v06`, also `feat/edu-2627`) |
| `b847298` | v0.5.0: 2026/27 from the province's weekly report |
| `fef2438` | v0.4.0 Phia redesign = GitHub `main` |

## What's left

### Milestone 4: ship v0.6.0 (steps 1–2 done 2 Dec 2026; step 3 is Justin's)
HANDOFFV6's last build step. Nothing in the code blocks it.
1. **Merge `feat/simplify-v06` into `main`** (fast-forward: `main` is its ancestor) and **push**. This also ships
   v0.5.0, which was never deployed. See HANDOFFV6 "Pushing from this machine":
   Git Credential Manager must be forced interactive.
2. **Vercel deploys** `main` automatically. Check the live site loads, the Live password works, and Live's existing
   data still reads (the API accepts the old payload shape).
3. **Publish** on the live site: Data Import → load the Dec 1 pull → Check → **Publish as Live**, keeping the rest
   from Live. Live can't be reached from `npm run dev`, so this is done on the deployed site.
4. Delete the `redesign` branch (same commit as `main`) and decide whether to keep `feat/edu-2627` and the
   `checkpoint-pre-v06` tag.

### Milestone 5: real campaign sends (when Justin is ready)
Load the 2026/27 Pardot and Yesware exports, set each send's region, date (Yesware has none), audience and featured
course on Data Import, and review the verdicts. The onboarding drip file is `Onboarding Drip Automation (…).csv`,
not the Welcome Drip engagement-program report.

### Ongoing: the weekly routine
Each week: export Power BI per region (Active Users, Board Level Data, Subject Usage), the Ministry report if a new
one arrives, Ken's history file, and any send exports. Load them on Data Import with "Files exported on" set to the
export date, check the findings, Publish. **Ask the Power BI owner to add "Board Level Data (Alberta)".**

### Smaller open items and backlog
- The Ministry report's French levels have course counts but no teacher totals; Subjects shows "—" for them.
- Board switch-ons come only from the Ministry report, which stopped at Nov 11. Optional: detect them from
  successive Power BI board files instead.
- The verdict bands (`NO_CHANGE_MIN`, `NO_CHANGE_K`) are a judgement; revisit after a term of real sends.
- July falls outside every school year (backlog).
- `HANDOFF.md` still describes v0.5.0; a full rewrite could replace HANDOFFV6–V9 with one current document.
- Optional clean-up: the unused 25/26 engine (`attribution`, `campaign`, `kpis`, `adoption`, `segments`,
  `insights`) and `null-test`, if Justin no longer needs 25/26 or Sample.

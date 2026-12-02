# Edwin PMM Dashboard — Handoff V8

**Owner:** Justin Quan, Product Marketing Manager, Nelson Education
**Covers:** the session of 1 December 2026: the regular weekly pull, regions, and **Milestone 3** (v0.6.0 complete)
**Companion to:** `HANDOFFV6.md` (the v0.6.0 brief), `HANDOFFV7.md` (decisions, Milestones 1–2), `HANDOFF.md` (the codebase as of v0.5.0)
**Status:** v0.6.0 built on `feat/simplify-v06`. Regions committed locally (`38c5bac`); Milestone 3 not yet committed. **Nothing pushed.**

---

## Read this first (for a fresh session)

1. **The repo is public.** Never commit a real Edwin figure, a real export, or a link that opens real data. Real
   files live under `C:\Users\quanj\Downloads` and are read only by throwaway scripts in the session scratchpad,
   printing counts and checks, never figures. Fixtures (`scripts/fixtures`) are made up.
2. **Don't push** until Justin says so. Before any push, Ken's tracker share link must be dealt with: it sits in
   commit `d3ad732` (`HANDOFFV6.md` at the time). Squash it out of history or get Justin's and Ken's OK.
3. **Real one-off sends (Pardot / Yesware) are still on hold.** Pages read well with zero sends.
4. Gates: `npm run typecheck`, `npm run check:layers`, `npm run parse-test`, `npm run build`; `npm run null-test`
   output must not change.

## Decisions made by Justin this session

| Question | Decision |
|---|---|
| The weekly pull | `Downloads\Dec 1 Data Pull\` is the shape of the regular pull: a Power BI folder, the Ministry report, and Ken's tracker download. |
| Ken's tracker download | Three files. `…-history.csv` is loaded: **counts**, not rates (date, board, lead, tier, classrooms, accounts, ever, d1, d5, d10, d20, aug1). The undated `…-boards.csv` repeats the newest day and `…-windows.csv` is a summary; both are recognised and set aside. Rates are worked out by the tracker's rule (`returnRate` in `analytics/impact.ts`). |
| CST profile chip | **Dropped** (option c): it isn't in the download and isn't recomputed. The Boards table has no profile column. |
| Ministry report | Its newest snapshot is Nov 11, and that is all there is. Keep it: it's the logged-in count for Ontario weeks before the Power BI board files began, plus switch-ons and tabs 3 and 4. |
| Regions | Campaigns go to **Ontario, Alberta or Canada**. Power BI exports Active Users, Board Level Data and Subject Usage once per region; the region is read from the file name ("(Ontario)", "(Alberta)", "(Canada)"; none = Ontario). Each send carries a region and is judged on that region's Power BI. |
| Canada's logged-in count | Ontario's board file **plus** "Board Level Data (Canada)" (the accounts layout: every province except Ontario), from the same Sunday week. |
| Alberta | Needs a **"Board Level Data (Alberta)"** export each week; until then Alberta sends read Can't tell and Boards has no Alberta view. |
| Region switch | On the Overview (and now Boards and Subjects). Remembered per browser. |

## What was built

### Dec 1 importer fixes (commit `38c5bac`, with the regions)
- `data/file/cst.ts` reads Ken's count layout; `detect.ts` recognises the set-aside CST files and the Power BI
  accounts layout (`pbi-other`).
- A stray backspace byte in the French board-name regex (`importChecks.ts`) is fixed; French boards no longer
  show as unmatched.

### Regions (commit `38c5bac`)
- `Region` / `SendRecord.region` / `DataSource.powerbiRegions` in `schema.ts`; per-region parsing and Canada pairing
  in `data/file/weekly.ts`; merging in `merge.ts`.
- `analytics/impact.ts`: `regionData(d, region)` (a source seen from one region), `regionsWithData`, `regionOf`;
  sends share credit when regions overlap (same region, or either is Canada). The Ministry report and CST are
  Ontario only: never Canada's denominator, and checks 2, 4 and 5 are skipped for Alberta with the reason given.
- `components/RegionSwitch.tsx`; region pickers on the send forms; the Data Import Power BI card lists all nine
  region files; region findings in the Check list.

### Milestone 3 (not yet committed)
- **Boards** (`/boards`, `pages/Boards.tsx`, `analytics/reach.ts`): tiles, the twelve boards furthest short,
  a histogram by share logged in, "Worth knowing" notes (licences vs classroom teachers, boards not set up yet,
  where return rates come from, boards left out), and a sortable table with CST's 20-day return rate and success
  lead joined by board name. Base toggle **Classroom teachers / Licensed teachers**; outside Ontario only licensed
  exists, so the toggle is locked there. Canada's rows are Ontario's boards plus the accounts in every other province.
- **Subjects** (`/subjects`, `pages/Subjects.tsx`, `analytics/subjects.ts`): share of interactions by subject (top
  four plus Other), interactions by grade stacked by subject (multi-grade rows left out and counted), three ideas
  worked out from the figures, and, for Ontario, Ministry tab 3 courses vs tab 4 teachers per level and new teachers
  per course week by week, with weeks that had a send featuring the course in amber.
- **Removed:** the Leadership / Product Marketing toggle (`filterStore.view`, `navForView`, `pmmOnly`), the global
  filter bar and methodology strip, and the v0.5.0 pages and the components only they used. Old paths redirect
  (`App.tsx` `REDIRECTS`). The 25/26 analytics (`attribution`, `campaign`, `kpis`, `adoption`, `segments`,
  `insights`) are kept, unused by any page, as HANDOFFV6 said.
- **v0.6.0** in `package.json`; README rewritten for the five pages.
- `parse-test`: 185 checks, including Boards and Subjects on the fixtures, the Alberta fallback to licensed
  teachers, and a featured send marking the right Ministry week.

### Verified
- All gates pass; `null-test` output identical to the commit before.
- Browser (localhost, fixtures only, via a session Preview): all five pages render with no console errors in
  every region; old paths redirect; Sample shows "Switch to Live to see this".
- Real files (scratch script, counts only): Boards on Ontario uses classroom teachers for every board with a
  classroom figure, CST joins every one of them with no unmatched names, return rates are all between 0 and 1;
  Canada's table combines Ontario's boards with the other provinces' accounts; Subjects adds up for all three
  regions; the Ministry panels read through Nov 11.

## Open items

- **Push and deploy** when Justin says so, after Ken's link is out of history. Then Publish on Live with the
  Dec 1 pull ("Keep the rest from Live").
- **Alberta board file** in the weekly pull.
- The Ministry report's French levels have course counts (tab 3) but no teacher totals (tab 4); Subjects shows "—".
- Real Pardot / Yesware sends, when Justin is ready.
- July outside every school year (backlog, unchanged).
- Optional: detect board switch-ons from successive Power BI board files if the Ministry report stops.

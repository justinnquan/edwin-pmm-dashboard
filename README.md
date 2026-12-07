# Edwin Product Marketing Dashboard

A Product Marketing dashboard for Nelson Education's **Edwin**. Its main question is whether a
marketing send moved teacher use of Edwin, and it also shows where the next send should aim and what
it should feature.

**Live:** https://edwin-pmm-dashboard.vercel.app · **Version:** 0.6.0 (shown bottom-left of the app)

## Status

v0.6.0 is five pages built on the weekly 2026/27 sources:

| Page | Question | Reads |
|---|---|---|
| **Overview** (`/`) | How is Edwin doing this year, and when did marketing send something? | Power BI, Ministry report, CST return-rate tracker, campaign exports |
| **Campaigns** (`/campaigns`, `/campaigns/:id`) | Did this send move anything? | All five sources |
| **Boards** (`/boards`) | Where should the next send aim? | Power BI board file, CST return-rate tracker |
| **Subjects** (`/subjects`) | What should the next send feature? | Power BI subject usage, Ministry report tabs 3 and 4 |
| **Data Import** (`/data`) | The weekly update: load, add by hand, check, publish | Everything |

Overview, Boards and Subjects have an **Ontario / Alberta / Canada** switch, and each send is judged
in the region it went to. Power BI is exported once per region; the Ministry report and CST's tracker
are Ontario only, so the panels built on them show for Ontario (and, for board switch-ons, Canada).

**Return rates (Ken's CST tracker).** Overview's "Teachers coming back" panel shows the 1, 5, 10 and
20-day return rates and reach since Aug 1 against a week earlier, the trend by tracker day with sends
marked, and the rates by tier and by success lead. Each board's rate uses the tracker's rule, and boards
are weighted by classroom teachers (the same as a send's "The days after" check). The Boards table carries every
tracker column per board. DAU/MAU and WAU/MAU show only if the file has them; the tracker's download
doesn't.

The v0.5.0 pages (Executive Overview, Marketing Performance, Campaign Impact, Activity Timeline,
Campaign Calendar, Adoption & Engagement, Segments, Board Uptake) are gone; their old paths redirect
to the page that replaced them. The Leadership / Product Marketing toggle and the global date filter
bar are gone too. The 25/26 attribution engine and `null-test` stay in the code, unused by any page.

`HANDOFF.md` is the reference for the codebase up to v0.5.0; `HANDOFFV6.md` (the v0.6.0 brief) and
`HANDOFFV7.md` (decisions and Milestones 1–2) record v0.6.0. `docs/DATA-REQUIREMENTS.md` is the ask for
the BI team.

## Stack

React 18 · TypeScript · Vite · Tailwind v4 · Recharts · Zustand · React Router · PapaParse ·
one Vercel function with Vercel Blob for Live data

## Live and Preview

- **Always Live.** The dashboard shows Live, or a Preview from Data Import in that tab. There is no
  Sample mode. During a Preview the rail (on phones, the start of the top nav) says so and has
  **Back to Live**.
- **Viewing Live.** The first visit asks for the shared Live password, which is then
  remembered in that browser. Until real data has loaded, Live shows a locked, loading or
  "nothing published" state in place of every page. It never renders the synthetic data underneath.
- **Updating Live.** **Data Import** (`/data`) takes the weekly files (Power BI per region, the
  Ministry report, Ken's return-rate tracker, the Pardot and Yesware exports, the onboarding drip),
  sorts each to its source by layout and file name, lets you add a week, a send or a day off by hand,
  and lists what it checked. Then either:
  - **Preview in this tab**: the dashboard uses the files in this tab only. Nothing is uploaded; it
    survives a reload and is discarded when the tab closes.
  - **Publish as Live**: enter the publish password and the files join what Live already holds.
  The 25/26 loaders, the manual editor and the generic CSV route are under **Advanced**.
- **Where the data lives.** This repository is public, so real Edwin figures are never committed or
  bundled. Published data is one private Vercel Blob object (`live/edwin-live.json`), read only by
  `api/live.ts` with the function's server-side store credentials and returned only for the correct password.

### One-time Vercel setup

1. In the Vercel project, **Storage → Create → Blob**, choose **private** access, and connect it to
   this project. That adds `BLOB_STORE_ID` (older stores add `BLOB_READ_WRITE_TOKEN` instead).
2. **Settings → Environment Variables**, for Production and Preview:
   - `LIVE_VIEW_PASSWORD`: shared with anyone who should see Live
   - `LIVE_PUBLISH_PASSWORD`: kept by the owner; allows replacing Live data
3. Redeploy, open `/data`, load the weekly files, and **Publish as Live**.

Until this is done, Live reports that it is not configured.

## How a send is judged

The ⓘ beside Overview's "Recent sends" and the Campaigns verdict explains this in the app.

- The measure is teachers active in the send's Power BI week (Sunday to Saturday) as a **share of
  logged-in teachers**, so new logins as boards come on aren't read as the send working.
- **Expected** is the mean share of the three ordinary school weeks before. Weeks with a holiday, PA
  day or break, summer weeks and unfinished weeks are skipped.
- The logged-in count for a week is the Power BI board file exported that week, else (Ontario only)
  the Ministry report's count for that week. One source per verdict, never carried forward.
- **No clear change** is inside the usual week-to-week wobble. **Can't tell** means a board was
  switched on, a holiday fell in the week, fewer than three ordinary weeks came before, a week has no
  logged-in count, or the week isn't finished.
- It is a before-and-after comparison, not a controlled test.

**Email figures.** Pardot: opened is unique opens ÷ delivered; CTR is **total** clicks ÷ delivered;
click-to-open is total clicks ÷ total opens. Sends split into "Group 1/2/3" of the master teacher
list are added back into one send, and every rate is worked out again from the summed counts.
Yesware: CTR is **registrations ÷ delivered** (sign-ups for the session the email pointed to; Yesware
often doesn't track clicks). Data Import reads Pardot's stacked email summaries (date, region and
audience come from the coded email name) and Yesware's stacked campaign sheet (.xlsx or CSV).

## Develop

```bash
npm install
npm run dev              # http://localhost:5173 (Preview only; Live needs the deployed site)
npm run typecheck        # tsc --noEmit, app and api/
npm run build            # layer check + typecheck + production build
npm run parse-test       # parsers, page models and planted scenarios on synthetic fixtures
npm run null-test        # 25/26 attribution false-positive regression gate
npm run check:layers     # fails if the generator is reachable above /data
npm run export-sample    # write synthetic data as CSV, re-import, round-trip test
npm run gen:requirements # regenerate docs/DATA-REQUIREMENTS.md from the CSV schema
```

`npm run dev` has no serverless functions, so Live reports that the service is not running. To check
real files locally, load them on Data Import and use **Preview**. To use Live locally, run
`vercel dev` with the project linked and its environment variables pulled (`vercel env pull`).

`scripts/fixtures` holds made-up files in the exact layouts of the real exports
(`scripts/make-fixtures.cjs` writes them). Never add a real export there: the repo is public.

Bump `version` in `package.json` for each release; the sidebar footer reads it at build time.

## Layered architecture

Two invariants, both enforced by `npm run check:layers` rather than by convention: the UI never
computes a metric, and nothing above `/data` can reach the synthetic generator. Everything gets its
data through one function, `src()`, so replacing the source replaces the whole app's data.

```
api/
  live.ts      Vercel function: password-gated read/publish of the private Live blob
src/
  lib/         pure date arithmetic and school-year helpers
  theme/       Phia design tokens (colours, type, shadows)
  data/        THE SWAP POINT: the DataSource contract and its implementations
    source.ts     src() / setSource(), the only door to data
    synthetic.ts  the seeded generator, wrapped (placeholder under the Live gate)
    live.ts       client for /api/live (Live)
    file/         parsers for every weekly file, merging, validation, session persistence
  analytics/   impact.ts (sends, regions, Overview), reach.ts (Boards), returns.ts (return rates),
               subjects.ts (Subjects),
               importChecks.ts / importView.ts (Data Import); the 25/26 engine is kept beside them
  state/       Zustand: the data-source mode + version signal, school year
  components/  Layout shell, Live / Preview status, Live gate, region switch, how-we-judge explainer
  pages/       Overview · Campaigns · Boards · Subjects · Data Import
```

## Design system

The dashboard is styled with **Phia**, Edwin's design system: the off-white canvas, a light 240px
sidebar with the edwin logotype and Phia line icons, Source Sans Pro for text and Inter for numbers,
Phia's blue, green, red-orange and violet, hairline cards with soft shadows, and sentence-case headings.
Every colour comes from `src/theme/tokens.ts`; the Phia icons are inlined in
`src/components/Icon.tsx`, and the fonts and logotype are bundled under `src/assets/`.

## Deployment

Deployed on Vercel with GitHub auto-deploy: every push to `main` builds and deploys; branches get
preview URLs. `vercel.json` rewrites every path except `/api/*` to the single-page app.

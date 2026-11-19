/* ===========================================================================
   /analytics — GATING & LABELLING CONSTANTS
=========================================================================== */
import type { Metric } from "../data/schema";

export const MIN_N = 300; // minimum exposed teachers before a result renders
export const MIN_DAILY_ACTIVE = 400; // minimum mean daily-active volume in each comparison window
/** A rolling 7-day distinct count covers more people than one day of the same
    population. Used to scale the volume floor when a source carries weekly
    actives but no daily ones, so the gate keeps roughly the same strictness
    rather than firing on every campaign or none. */
export const WAU_TO_DAILY = 2.5;
export const MATERIALITY = 0.05; // floor for a material seasonally-adjusted change
export const CONFIDENCE_Z = 1.96; // ~95% band; a change must also clear Z × its own std error
export const YOY_LAG = 364; // preserves day-of-week alignment
export const BASELINE_SMOOTH = 3; // ±N-day centred window for the prior-year baseline (tunable)

export const METRIC_LABEL: Record<Metric, string> = {
  wau: "Weekly active teachers",
  resourceOpens: "Resource engagement",
  assignmentsCreated: "Assignments created",
  classesCreated: "Classes created",
  ahaUsers: "Adoption (class or assignment created)",
};

/** Labels for every metric a chart can draw, including ones no campaign can
    declare as its objective. */
export const SERIES_LABEL: Record<string, string> = {
  ...METRIC_LABEL,
  newLogins: "New logged-in teachers",
  activeYtd: "Active teachers this school year",
  newActive: "Newly active teachers",
  dailyActive: "Daily active teachers",
  provisioned: "Provisioned seats",
  retentionW4: "4-week retention",
};

/** The dotted line's name wherever it appears. */
export const LAST_YEAR_LABEL = "Last school year (same week)";

/* --- v0.6.0: did a send move anything? (analytics/impact.ts) ---------------
   These bands are a judgement, not calibrated. Revisit them once a full term
   of 2026/27 weeks exists: if most quiet weeks land outside the band it is
   too tight, if real sends never clear it, too wide. */

/** "No clear change" when the send week's share sits within this fraction of
    expected… */
export const NO_CHANGE_MIN = 0.03;
/** …or within this many standard deviations of the usual week-to-week
    change in share (over the clean weeks before), whichever is wider. */
export const NO_CHANGE_K = 1;
/** Clean weeks the wobble is measured over. */
export const WOBBLE_WEEKS = 6;
/** Ordinary school weeks averaged for "expected". */
export const EXPECTED_WEEKS = 3;
/** Check 1: an open rate within this fraction of the tool's median is "no change". */
export const EMAIL_NO_CHANGE = 0.05;
/** Check 2: a return rate within this fraction of the days before is "no change". */
export const DAILY_NO_CHANGE = 0.05;
/** Check 2: school days either side of the send, and the fewest needed each side. */
export const DAILY_DAYS = 5;
export const DAILY_MIN_DAYS = 3;
/** Check 4: targeted boards must beat the rest by at least this many points
    of logged-in teachers (0.005 = half a point). */
export const BOARD_GAP_MIN = 0.005;
/** Check 5: a weekly count within this fraction of expected is "no change". */
export const COURSE_NO_CHANGE = 0.1;
/** Weeks of sends the Overview's "Recent sends" covers. */
export const RECENT_WEEKS = 6;

/* ===========================================================================
   /components — KPI METADATA REGISTRY
   Definition, calculation, and limitation for every headline KPI, surfaced via
   InfoTip. Kept next to the presentation layer because it is display copy, not
   analytics. Wording mirrors the PRD's KPI framework (Phase 4).
=========================================================================== */
import type { KpiInfo } from "./InfoTip";
import { MATERIALITY } from "../analytics/constants";
import { pctAbs } from "../analytics/format";

export const KPI_INFO = {
  activeRate: {
    definition: "Active teachers as a share of provisioned teachers, per period. The north-star: PMM's real lever is activating provisioned seats.",
    calculation: "Weekly active teachers ÷ provisioned teachers, over the trailing 7 days.",
    limitation: "Needs a reliable provisioned denominator — in this prototype that denominator is modelled, not measured. Highly seasonal, so read the adjusted figure.",
  },
  wau: {
    definition: "Distinct teachers with at least one meaningful action in a rolling 7 days.",
    calculation: "Count of distinct active teachers over the trailing 7 days, in the current segment.",
    limitation: "Strongly seasonal (school calendar); the raw figure is paired with a seasonally-adjusted one, measured against a ±3-day smoothed prior-year baseline.",
  },
  adoption: {
    definition: "Share of active teachers who performed a high-value 'aha' behaviour — creating a class or an assignment.",
    calculation: "Teachers with a class-or-assignment event ÷ weekly active teachers.",
    limitation: "The 'aha' definition is fixed here as class-or-assignment; a different definition shifts the number.",
  },
  retention: {
    definition: "Share of a start cohort still active four weeks later — the durability test.",
    calculation: "Active in week 4 ÷ cohort size, seat-weighted across the cells in the current segment.",
    limitation: "Needs sufficient history depth; small cohorts are noisy.",
  },
  campaignAssociated: {
    definition: "Change in each recent campaign's own declared objective metric for exposed teachers, versus the seasonal baseline.",
    calculation: "Exposure-weighted mean of each recent campaign's seasonally-adjusted before/after change, using the objective the campaign was authored against.",
    limitation: `Association only — confounded by seasonality and selection. A campaign contributes only if it clears a ${pctAbs(MATERIALITY)} floor or its own uncertainty band (whichever is higher), the minimum-sample gate, and a minimum activity-volume gate.`,
  },
  day7: {
    definition: "Share of newly invited teachers who reach an activation event within 7 days (Edwin OKR ≥ 70%).",
    calculation: "Modelled from weekly-active intensity of the provisioned population (no per-user cohort events here).",
    limitation: "A modelled proxy; a real build counts distinct invite→activation events. Sits below target during the fall ramp.",
  },
  monthly: {
    definition: "Distinct teachers active on any LMS feature in the last month (Edwin OKR ≥ 50%).",
    calculation: "Modelled as the reach across four independent weeks: 1 − (1 − weekly-active-rate)^4.",
    limitation: "A modelled estimate from aggregate data; treat the exact percentage as directional.",
  },
  activeYtd: {
    definition: "Licensed teachers who have done something in Edwin beyond logging in — opened or shared a curriculum resource — at any point so far this school year.",
    calculation: "Total Active Teacher Users ÷ Total Teachers Licensed, both from tab 2 of the province's weekly report, on the latest snapshot.",
    limitation: "A running total: it can only rise, and a teacher active once in September still counts in June. It is not weekly or monthly activity, so it cannot be read against the 50% monthly-active OKR.",
  },
  loggedInYtd: {
    definition: "Licensed teachers who have logged in to Edwin at least once so far this school year.",
    calculation: "Total Teachers that Logged into Edwin ÷ Total Teachers Licensed, from tab 2 of the province's weekly report.",
    limitation: "A running total. Nelson's own Teacher Login Rate divides by EFIS classroom teachers instead, so the two rates differ.",
  },
  newLogins: {
    definition: "Teachers who logged in for the first time this school year during the week ending on the latest snapshot.",
    calculation: "This week's logged-in total less last week's. The first week of the report has no figure, since its count did not start at zero.",
    limitation: "Includes teachers on boards switched on that week, who log in because their board arrived rather than because of anything marketing sent. Those weeks are marked on the charts.",
  },
} satisfies Record<string, KpiInfo>;

export type KpiInfoKey = keyof typeof KPI_INFO;

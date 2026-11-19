/* ===========================================================================
   /components — NAVIGATION CONFIG
   Single source of truth for the left rail and the top-bar title/subtitle.
=========================================================================== */
import type { IconName } from "./Icon";

export interface NavItem {
  label: string;
  path: string;
  title: string;
  subtitle: string;
  phase?: string; // set for sections not yet built
  icon?: IconName; // Phia line icon shown beside the label
  /** Shown in the Product Marketing view only — an operating view, never a
      leadership headline. */
  pmmOnly?: boolean;
}

export const NAV: NavItem[] = [
  {
    label: "Overview",
    path: "/",
    icon: "dashboard",
    title: "Overview",
    subtitle: "Edwin in 2026/27, teachers only, and when marketing sent something.",
  },
  {
    label: "Campaigns",
    path: "/campaigns",
    icon: "star",
    title: "Campaigns",
    subtitle: "Did this send move anything?",
  },
  {
    label: "Executive Overview (old)",
    path: "/executive",
    icon: "dashboard",
    title: "Executive Overview",
    subtitle: "How is Edwin doing, and what is marketing contributing?",
  },
  {
    label: "Marketing Performance",
    path: "/marketing",
    icon: "notifications",
    title: "Marketing Performance",
    subtitle: "Every campaign, its channel engagement, and the product behaviour that followed.",
  },
  {
    label: "Activity Timeline",
    path: "/timeline",
    icon: "history",
    title: "Activity Timeline",
    subtitle: "Campaigns and product releases against the product metrics.",
  },
  {
    label: "Campaign Impact",
    path: "/campaign",
    icon: "star",
    title: "Campaign Impact",
    subtitle: "A single campaign's associated product impact, with honest caveats.",
  },
  {
    label: "Adoption & Engagement",
    path: "/adoption",
    icon: "heart",
    title: "Adoption & Engagement",
    subtitle: "The activation funnel and the Day-7 / monthly-active OKR gauges.",
  },
  {
    label: "Segments",
    path: "/segments",
    icon: "geography",
    title: "Segments",
    subtitle: "Where the opportunity is, by province, grade, and subject.",
  },
  {
    label: "Board Uptake",
    path: "/boards",
    icon: "school",
    pmmOnly: true,
    title: "Board Uptake",
    subtitle: "The province's weekly report, board by board — and which weeks were boards being switched on.",
  },
  {
    label: "Campaign Calendar",
    path: "/calendar",
    icon: "calendar",
    title: "Campaign Calendar",
    subtitle: "Campaigns and product events laid out on a calendar.",
  },
  {
    label: "Data Import",
    path: "/data",
    icon: "download-cloud",
    title: "Data Import",
    subtitle: "The weekly update: load this week's files, add anything by hand, check, publish.",
  },
];

/** The sections to list for a view. */
export const navForView = (view: string): NavItem[] =>
  NAV.filter((n) => !n.pmmOnly || view === "Product Marketing");

/** Longest-prefix match so /campaign/:id resolves to the Campaign Impact item. */
export function navFor(pathname: string): NavItem {
  const matches = NAV.filter(
    (n) => (n.path === "/" ? pathname === "/" : pathname.startsWith(n.path))
  ).sort((a, b) => b.path.length - a.path.length);
  return matches[0] ?? NAV[0];
}

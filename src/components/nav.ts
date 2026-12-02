/* ===========================================================================
   /components — NAVIGATION CONFIG
   Single source of truth for the left rail and the top-bar title/subtitle.
   v0.6.0: five pages. The Leadership / Product Marketing view toggle is gone
   (Justin, 19 Nov 2026), so every page shows for everyone.
=========================================================================== */
import type { IconName } from "./Icon";

export interface NavItem {
  label: string;
  path: string;
  title: string;
  subtitle: string;
  icon?: IconName; // Phia line icon shown beside the label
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
    label: "Boards",
    path: "/boards",
    icon: "school",
    title: "Boards",
    subtitle: "Where should the next send aim?",
  },
  {
    label: "Subjects",
    path: "/subjects",
    icon: "geography",
    title: "Subjects",
    subtitle: "What should the next send feature?",
  },
  {
    label: "Data Import",
    path: "/data",
    icon: "download-cloud",
    title: "Data Import",
    subtitle: "The weekly update: load this week's files, add anything by hand, check, publish.",
  },
];

/** Longest-prefix match so /campaigns/:id resolves to the Campaigns item. */
export function navFor(pathname: string): NavItem {
  const matches = NAV.filter(
    (n) => (n.path === "/" ? pathname === "/" : pathname.startsWith(n.path))
  ).sort((a, b) => b.path.length - a.path.length);
  return matches[0] ?? NAV[0];
}

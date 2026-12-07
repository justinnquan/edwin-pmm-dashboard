/* ===========================================================================
   /data/file — WHICH FILE IS THIS?
   Data Import accepts a drop of everything at once and routes each file to
   its card. Files are recognised by content, never by name: names change
   week to week, and the Ministry file named "Nov 4" held data to Nov 11.
=========================================================================== */
import { classifyEduTab, type EduTab } from "./edu";
import { detectPowerBi, type PowerBiKind } from "./powerbi";
import { detectCst, detectCstLatestCounts, detectCstWindows } from "./cst";
import { detectCampaignExport, type CampaignLayout } from "./campaignExports";

export type ImportCard = "ministry" | "powerbi" | "cst" | "campaigns";

export type FileKind =
  | `edu-${EduTab}`
  | "edu-workbook"
  | PowerBiKind
  | "cst"
  | "cst-latest"
  | "cst-windows"
  | CampaignLayout;

export interface Detected {
  card: ImportCard;
  kind: FileKind;
  /** Plain-language name for the file list. */
  label: string;
}

const LABEL: Record<FileKind, string> = {
  "edu-adoption": "Ministry tab 2 · User Adoption",
  "edu-boards": "Ministry tab 1 · Board Uptake",
  "edu-courses": "Ministry tab 3 · Course Availability",
  "edu-resources": "Ministry tab 4 · Resource Usage",
  "edu-workbook": "Ministry workbook",
  "pbi-active": "Power BI · Active Users",
  "pbi-boards": "Power BI · Board Licensing & Login",
  "pbi-subjects": "Power BI · Subjects & Grade Interactions",
  "pbi-total": "Power BI · Total Licensing & Login (not used)",
  "pbi-other": "Power BI · Board Level Data (accounts outside Ontario)",
  cst: "Return rate tracker (CST)",
  "cst-latest": "Return rate tracker · per-board file — not needed: it repeats the newest day of the history file. Load ontario-return-rate-history.csv",
  "cst-windows": "Return rate tracker · window dates — not needed",
  "pardot-email": "Pardot email report",
  "pardot-emails": "Pardot email summaries",
  "pardot-automation": "Pardot automation report (drip)",
  "pardot-program": "Pardot engagement program report (drip)",
  "yesware-step": "Yesware sequence step",
  "yesware-sheet": "Yesware campaigns",
};

const make = (card: ImportCard, kind: FileKind): Detected => ({ card, kind, label: LABEL[kind] });

/** Text files only. An .xlsx is the Ministry workbook, or else Yesware's
    campaign sheet (Data Import turns its sheets into text and asks again). */
export function detectFile(text: string): Detected | null {
  const edu = classifyEduTab(text);
  if (edu) return make("ministry", `edu-${edu}`);
  const pbi = detectPowerBi(text);
  if (pbi) return make("powerbi", pbi);
  const camp = detectCampaignExport(text);
  if (camp) return make("campaigns", camp);
  if (detectCst(text)) return make("cst", "cst");
  if (detectCstLatestCounts(text)) return make("cst", "cst-latest");
  if (detectCstWindows(text)) return make("cst", "cst-windows");
  return null;
}

export const workbookDetected: Detected = make("ministry", "edu-workbook");

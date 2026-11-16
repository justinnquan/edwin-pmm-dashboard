/* ===========================================================================
   /data/file — ONE PUBLISH, ONE SOURCE PER SCHOOL YEAR
   The road every import, preview, manual edit and Live fetch takes from
   `InputFiles` to what the dashboard shows.

   The 2025/26 weekly rollup and the province's 2026/27 weekly report are
   kept as separate sources rather than one long series, deliberately:

   - They measure different populations. 25/26 is the pilot; 26/27 is the
     province-wide rollout, several times larger. A dotted "same week last
     year" line from the pilot under the rollout would compare nothing with
     anything.
   - Joined, the history would pass the 374 days seasonal adjustment needs,
     and every 26/27 figure would quietly be "adjusted" against the pilot.
   - They carry different metrics. 25/26 has weekly engaged teachers and no
     licence count; 26/27 has licensed teachers and only running totals.
     Coverage is per source, so each year can say honestly what it has.

   Both still go through `buildFileSource`, so each gets the full validation.
=========================================================================== */
import type { DataSource } from "../schema";
import { buildFileSource, type InputFiles, type ValidationReport, type Finding } from "./load";
import { parseEdu } from "./edu";
import { DAILY_FACTS } from "./schema";
import { anomalies } from "../../analytics/boards";
import { fromIso, schoolYearOf } from "../../lib/dates";

export const EDU_FILE = "Weekly report for EDU";

export interface SourcePart {
  /** School year the part's data ends in, e.g. "2026/27". */
  year: string;
  label: string;
  summary: ValidationReport["summary"];
}

export interface LoadReport extends ValidationReport {
  /** One per school year, oldest first. Populated when usable. */
  sources: DataSource[];
  parts: SourcePart[];
}

const yearOf = (r: ValidationReport): string => schoolYearOf(fromIso(r.summary.dateTo ?? "1970-01-01"));

/** `labelFor` names each year's source; by default the input's label plus
    the year. */
export function buildInput(input: InputFiles, labelFor?: (year: string) => string): LoadReport {
  const name = (r: ValidationReport) =>
    labelFor ? labelFor(yearOf(r)) : `${input.label ?? "Edwin export"} · ${yearOf(r).slice(2)}`;
  const findings: Finding[] = [];
  const sources: DataSource[] = [];
  const parts: SourcePart[] = [];
  let usable = true;
  let last: ValidationReport | null = null;

  const add = (r: ValidationReport, extra?: Partial<DataSource>) => {
    last = r;
    if (!r.usable || !r.source) {
      usable = false;
      return;
    }
    const label = name(r);
    sources.push({ ...r.source, ...extra, label });
    parts.push({ year: yearOf(r), label, summary: r.summary });
  };

  // The rollup, or a generic CSV. Without an EDU report this is the whole
  // import and behaves exactly as before.
  if (input.dailyFacts || !input.edu) {
    const r = buildFileSource({ ...input, edu: undefined });
    findings.push(...r.findings);
    add(r);
  }

  if (input.edu) {
    const parsed = parseEdu(input.edu);
    if (!parsed) {
      usable = false;
      findings.push({
        severity: "error",
        file: EDU_FILE,
        message: "The User Adoption tab has no week with a licensed-teacher total.",
        action: "Check it is tab 2 of the weekly report, with Week of dates across the top.",
      });
    } else {
      const r = buildFileSource({
        dailyFacts: "edu",
        campaigns: input.campaigns,
        reach: input.reach,
        releases: input.releases,
        parsed: {
          facts: parsed.facts,
          campaigns: input.parsed?.campaigns,
          reach: input.parsed?.reach,
          releases: input.parsed?.releases,
        },
        label: input.label,
        standalone:
          "Kept apart from the 2025/26 pilot, which counted a different and far smaller group of teachers, so there is no last-year line or seasonal adjustment for this year. That is by design, not a missing export.",
      });
      // Campaign and release findings were reported with the first part;
      // only the usage findings are new. Re-filed under the report's name.
      const own = r.findings
        .filter((f) => f.file === DAILY_FACTS.file || !input.dailyFacts)
        .map((f) => (f.file === DAILY_FACTS.file ? { ...f, file: EDU_FILE } : f));
      findings.push(...own);
      if (!parsed.report.boards.length)
        findings.push({
          severity: "info",
          file: EDU_FILE,
          message: "No Board Uptake tab, so there is no board view and no onboarding markers.",
        });
      for (const a of anomalies(parsed.report))
        findings.push({
          severity: a.severity,
          file: EDU_FILE,
          message: (a.date ? `${a.date}: ` : "") + a.message,
          action: a.severity === "warning" ? "Shown as reported. Worth raising with whoever produces the report." : undefined,
        });
      add(r, { boards: parsed.report });
    }
  }

  const years = parts.map((p) => p.year);
  const dup = years.find((y, i) => years.indexOf(y) !== i);
  if (dup)
    findings.push({
      severity: "warning",
      file: EDU_FILE,
      message: `Both the usage rollup and the weekly report end in ${dup}; the weekly report is shown for that year.`,
    });

  const end = last as ValidationReport | null;
  const base = end ?? buildFileSource({});
  return {
    ...base,
    findings,
    usable: usable && sources.length > 0,
    source: sources[sources.length - 1],
    sources: usable ? sources : [],
    parts,
  };
}

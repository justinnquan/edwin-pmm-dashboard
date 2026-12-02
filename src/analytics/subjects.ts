/* ===========================================================================
   /analytics — SUBJECTS: WHAT SHOULD THE NEXT SEND FEATURE? (v0.6.0)
   - Power BI "Subject Usage" (per region): teacher interactions by subject
     and grade, newest export. Interactions, not teachers: one teacher can
     count many times.
   - Ministry report (Ontario only): tab 3 courses on offer and tab 4
     teachers opening each course, week by week.

   Pure functions with the data as an argument, like impact.ts.
=========================================================================== */
import type { Region, SubjectRow } from "../data/schema";
import { REGIONS, weeklySource, type ImpactData } from "./impact";
import { int } from "./format";

/** Subjects shown on their own; the rest are folded into "Other". */
export const SUBJECTS_SHOWN = 4;
/** Courses in the week-by-week small multiples. */
export const COURSE_PANELS = 6;
/** Ministry snapshots each small multiple shows. */
const COURSE_WEEKS = 5;

const lastOf = <T,>(a: readonly T[] | undefined | null): T | undefined => (a && a.length ? a[a.length - 1] : undefined);

/** Regions with a Subject Usage file, for the region switch. */
export function regionsWithSubjects(d: ImpactData | null = weeklySource()): Region[] {
  const base = d?.base ?? d;
  return REGIONS.filter((r) => !!(r === "ontario" ? base?.powerbi : base?.powerbiRegions?.[r])?.subjects.length);
}

export interface SubjectShare { name: string; value: number; share: number; other: boolean }
export interface GradeBar { grade: string; total: number; parts: { name: string; value: number }[] }
export interface Idea { title: string; body: string }
export interface SupplyRow { level: string; courses: number | null; teachers: number | null }
export interface CourseWeekBar { date: string; value: number; isSend: boolean }
export interface CoursePanel { course: string; bars: CourseWeekBar[] }

export interface SubjectsView {
  region: Region;
  asOf: string;
  total: number;
  shares: SubjectShare[];
  grades: GradeBar[];
  /** Interactions with no single grade ("Multi"), left out of the grade chart. */
  multiGrade: number;
  ideas: Idea[];
  /** Ontario only (Ministry tabs 3 and 4). Null when not loaded or not Ontario. */
  supply: SupplyRow[] | null;
  supplyAsOf: string | null;
  courses: CoursePanel[] | null;
}

const isGrade = (g: string) => /^\d{1,2}$/.test(g.trim());
const OTHER = "Other";

/** Group rows into the shown subjects plus "Other". */
function grouping(rows: SubjectRow[]): { order: string[]; groupOf: (s: string) => string; totals: Map<string, number> } {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.subject, (by.get(r.subject) ?? 0) + r.interactions);
  // A subject the export itself calls "Other" always joins the Other group.
  const ranked = [...by.entries()].filter(([s]) => s.toLowerCase() !== "other").sort((a, b) => b[1] - a[1]);
  const shown = ranked.slice(0, SUBJECTS_SHOWN).map(([s]) => s);
  const set = new Set(shown);
  const groupOf = (s: string) => (set.has(s) ? s : OTHER);
  const totals = new Map<string, number>();
  for (const [s, v] of by) totals.set(groupOf(s), (totals.get(groupOf(s)) ?? 0) + v);
  const order = totals.has(OTHER) ? [...shown, OTHER] : shown;
  return { order, groupOf, totals };
}

export function subjectsView(region: Region, data: ImpactData | null = weeklySource()): SubjectsView | null {
  const base = data?.base ?? data;
  const pb = region === "ontario" ? base?.powerbi : base?.powerbiRegions?.[region];
  const snap = lastOf(pb?.subjects);
  if (!snap || !snap.rows.length) return null;
  const rows = snap.rows.filter((r) => r.interactions > 0);
  const { order, groupOf, totals } = grouping(rows);
  const total = rows.reduce((s, r) => s + r.interactions, 0);
  const shares: SubjectShare[] = order.map((name) => ({
    name,
    value: totals.get(name) ?? 0,
    share: total ? (totals.get(name) ?? 0) / total : 0,
    other: name === OTHER,
  }));

  const gradeNames = [...new Set(rows.map((r) => r.grade.trim()).filter(isGrade))].sort((a, b) => Number(a) - Number(b));
  const grades: GradeBar[] = gradeNames.map((g) => {
    const parts = order.map((name) => ({
      name,
      value: rows.filter((r) => r.grade.trim() === g && groupOf(r.subject) === name).reduce((s, r) => s + r.interactions, 0),
    }));
    return { grade: g, total: parts.reduce((s, p) => s + p.value, 0), parts };
  });
  const multiGrade = rows.filter((r) => !isGrade(r.grade)).reduce((s, r) => s + r.interactions, 0);

  const supply = region === "ontario" ? supplyVsUse(base) : null;
  const ideas = subjectIdeas(shares, grades, supply);

  return {
    region,
    asOf: snap.asOf,
    total,
    shares,
    grades,
    multiGrade,
    ideas,
    supply: supply?.rows ?? null,
    supplyAsOf: supply?.asOf ?? null,
    courses: region === "ontario" ? courseWeeks(base) : null,
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const gradeLabel = (g: string) => `Grade ${g}`;

/** Three plain observations a send could act on, from the figures above. */
export function subjectIdeas(shares: SubjectShare[], grades: GradeBar[], supply: { rows: SupplyRow[] } | null): Idea[] {
  const ideas: Idea[] = [];
  const named = shares.filter((s) => !s.other);
  const top = named[0];
  const graded = grades.reduce((s, g) => s + g.total, 0);

  if (top) {
    const leads = grades.filter((g) => g.total > 0 && g.parts.reduce((a, p) => (p.value > a.value ? p : a)).name === top.name);
    const elem = grades.filter((g) => Number(g.grade) <= 8 && g.total > 0);
    const leadsAllElem = elem.length > 0 && elem.every((g) => leads.includes(g));
    ideas.push({
      title: `${top.name} is ${pct(top.share)} of all use`,
      body: leadsAllElem
        ? `${top.name} leads in every elementary grade, which makes it the strongest hook for teachers who haven't started.`
        : `${top.name} leads in ${leads.length} of ${grades.filter((g) => g.total > 0).length} grades.`,
    });
  }

  if (graded > 0) {
    const sec = grades.filter((g) => Number(g.grade) >= 9).reduce((s, g) => s + g.total, 0);
    const secShare = sec / graded;
    const levels = supply?.rows ?? [];
    const el = levels.find((l) => /elementary/i.test(l.level) && /^en/i.test(l.level)) ?? levels.find((l) => /elementary/i.test(l.level));
    const se = levels.find((l) => /secondary/i.test(l.level) && /^en/i.test(l.level)) ?? levels.find((l) => /secondary/i.test(l.level));
    // Only said when secondary use is low and secondary has the more courses.
    const moreSecCourses = secShare < 0.35 && el?.courses != null && se?.courses != null && se.courses > el.courses;
    ideas.push({
      title: `Grades 9 to 12 are ${pct(secShare)} of use`,
      body:
        moreSecCourses
          ? `Secondary has ${int(se!.courses)} courses to elementary's ${int(el!.courses)}, so low secondary use isn't a lack of content. Secondary teachers need a reason to open it.`
          : `${int(sec)} of ${int(graded)} interactions with a single grade are in Grades 9 to 12.`,
    });
  }

  const second = named[1];
  if (second) {
    let peak: GradeBar | null = null;
    let peakV = 0;
    for (const g of grades) {
      const v = g.parts.find((p) => p.name === second.name)?.value ?? 0;
      if (v > peakV) (peak = g), (peakV = v);
    }
    if (peak)
      ideas.push({
        title: `${second.name} peaks in ${gradeLabel(peak.grade)}`,
        body: `${second.name} is the second-largest subject, and ${gradeLabel(peak.grade)} uses it most (${int(peakV)} interactions). A subject to feature in a send to ${gradeLabel(peak.grade)} teachers.`,
      });
  }
  return ideas;
}

/** Ministry tab 3 courses on offer vs tab 4 teachers using them, per level. */
export function supplyVsUse(d: ImpactData | null = weeklySource()): { rows: SupplyRow[]; asOf: string | null } | null {
  const r = (d?.base ?? d)?.boards;
  if (!r || (!r.courses?.length && !r.resources.length)) return null;
  // The newest snapshot with a figure. A week the report hasn't filled
  // yet shows as blank or 0, so a 0 course count is read as not filled.
  const newest = (values: (number | null)[], zeroIsBlank: boolean): { v: number | null; i: number } => {
    for (let i = values.length - 1; i >= 0; i--) {
      const v = values[i];
      if (v != null && !(zeroIsBlank && v === 0)) return { v, i };
    }
    return { v: null, i: -1 };
  };
  const levels = [...new Set([...(r.courses ?? []).filter((c) => c.total).map((c) => c.level), ...r.resources.filter((x) => x.total).map((x) => x.level)])];
  let at = -1;
  const rows = levels.map((level) => {
    const c = (r.courses ?? []).find((x) => x.total && x.level === level);
    const t = r.resources.find((x) => x.total && x.level === level);
    const cv = c ? newest(c.values, true) : { v: null, i: -1 };
    const tv = t ? newest(t.values, false) : { v: null, i: -1 };
    at = Math.max(at, tv.i);
    return { level, courses: cv.v, teachers: tv.v };
  });
  return { rows: rows.filter((x) => x.courses != null || x.teachers != null), asOf: at >= 0 ? r.dates[at] : null };
}

/** New teachers opening each course per Ministry week (tab 4 differences),
    for the courses with the most teachers, with send weeks marked. */
export function courseWeeks(d: ImpactData | null = weeklySource(), n = COURSE_PANELS): CoursePanel[] | null {
  const base = d?.base ?? d;
  const r = base?.boards;
  if (!r || r.dates.length < 2) return null;
  const sends = (base?.sends ?? []).filter((s) => s.featuredCourse && s.date);
  const latest = (v: (number | null)[]) => {
    for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return v[i]!;
    return 0;
  };
  return r.resources
    .filter((x) => !x.total && x.values.some((v) => v != null))
    .sort((a, b) => latest(b.values) - latest(a.values))
    .slice(0, n)
    .map((x) => {
      const key = `${x.level} · ${x.course}`;
      const bars: CourseWeekBar[] = [];
      for (let i = 1; i < r.dates.length; i++) {
        const a = x.values[i - 1], b = x.values[i];
        if (a == null || b == null) continue;
        // The same rule as the Campaigns course check: a send counts toward
        // the first snapshot dated on or after it.
        const isSend = sends.some((s) => s.featuredCourse === key && s.date! > r.dates[i - 1] && s.date! <= r.dates[i]);
        bars.push({ date: r.dates[i], value: Math.max(0, b - a), isSend });
      }
      return { course: key, bars: bars.slice(-COURSE_WEEKS) };
    })
    .filter((p) => p.bars.length > 0);
}

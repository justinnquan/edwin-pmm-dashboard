/* ===========================================================================
   /data/file — KEEP THE REST FROM LIVE
   Publishing replaces the whole stored payload; it never appends. So a weekly
   update is this week's files merged onto what Live holds:

   - single exports (the 25/26 rollup, the campaign sheet, the Ministry
     report, the newest Power BI Active Users): this week's if loaded, else
     Live's. The Ministry report and Active Users each carry the whole year,
     so the newer one replaces the older.
   - snapshots (Power BI boards and subjects, CST, the drip): appended, one
     per export date; a re-load of the same date replaces that one.
   - sends and hand entries: when this week's input has them, they are the
     whole list — Data Import starts from Live's and edits that copy, so a
     removal sticks. When it has none (the Advanced routes), Live's are kept.
     `unionSends` / `mergeManual` exist for building that starting copy.

   `fitForPublish` then trims the oldest snapshots so the payload stays under
   the 4 MB the Live endpoint accepts. CST history is the one that grows.
=========================================================================== */
import type { CalendarEvent, ManualWeek, SendRecord } from "../schema";
import type { InputFiles } from "./load";
import { OTHER_REGIONS, type ManualInputs, type PbiFiles, type Stamped } from "./weekly";
import type { OtherRegion } from "../schema";

/** Snapshots by export date; `fresh` replaces a same-date one in `base`. */
export function unionStamped(base: readonly Stamped[] = [], fresh: readonly Stamped[] = []): Stamped[] {
  const m = new Map<string, Stamped>();
  for (const s of base) m.set(s.asOf, s);
  for (const s of fresh) m.set(s.asOf, s);
  return [...m.values()].sort((a, b) => a.asOf.localeCompare(b.asOf));
}

const newer = (a?: Stamped, b?: Stamped): Stamped | undefined => (!a ? b : !b ? a : b.asOf > a.asOf ? b : a);

export function mergeManual(base: ManualInputs = {}, fresh: ManualInputs = {}): ManualInputs | undefined {
  const weeks = new Map<string, ManualWeek>();
  for (const w of [...(base.weeks ?? []), ...(fresh.weeks ?? [])]) weeks.set(w.week, w);
  const cal = new Map<string, CalendarEvent>();
  for (const e of [...(base.calendar ?? []), ...(fresh.calendar ?? [])]) cal.set(`${e.date}|${e.name.toLowerCase()}`, e);
  const listAudience = { ...(base.listAudience ?? {}), ...(fresh.listAudience ?? {}) };
  const out: ManualInputs = {};
  if (weeks.size) out.weeks = [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
  if (cal.size) out.calendar = [...cal.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (Object.keys(listAudience).length) out.listAudience = listAudience;
  return Object.keys(out).length ? out : undefined;
}

export function unionSends(base: readonly SendRecord[] = [], fresh: readonly SendRecord[] = []): SendRecord[] | undefined {
  const m = new Map<string, SendRecord>();
  for (const s of base) m.set(s.id, s);
  for (const s of fresh) m.set(s.id, s);
  return m.size ? [...m.values()] : undefined;
}

/** One region's Power BI: the newer Active Users, snapshots appended. */
function mergePbi(pb: PbiFiles = {}, pf: PbiFiles = {}): PbiFiles | undefined {
  const active = newer(pb.active, pf.active);
  const boards = unionStamped(pb.boards, pf.boards);
  const subjects = unionStamped(pb.subjects, pf.subjects);
  return active || boards.length || subjects.length
    ? { active, boards: nonEmpty(boards), subjects: nonEmpty(subjects) }
    : undefined;
}

/** `fresh` (this week's loads and edits) onto `base` (what Live holds). */
export function mergeInputs(fresh: InputFiles, base: InputFiles | null): InputFiles {
  if (!base) return { ...fresh, schema: 2 };
  const regions: Partial<Record<OtherRegion, PbiFiles>> = {};
  for (const r of OTHER_REGIONS) {
    const m = mergePbi(base.powerbiRegions?.[r], fresh.powerbiRegions?.[r]);
    if (m) regions[r] = m;
  }
  const usageFresh = !!fresh.dailyFacts;
  const campFresh = !!fresh.campaigns;
  return {
    schema: 2,
    label: fresh.label ?? base.label,
    dailyFacts: fresh.dailyFacts ?? base.dailyFacts,
    campaigns: fresh.campaigns ?? base.campaigns,
    reach: fresh.reach ?? base.reach,
    releases: fresh.releases ?? base.releases,
    edu: fresh.edu ?? base.edu,
    parsed: {
      facts: usageFresh ? fresh.parsed?.facts : base.parsed?.facts,
      campaigns: campFresh ? fresh.parsed?.campaigns : base.parsed?.campaigns,
      reach: fresh.reach ? fresh.parsed?.reach : base.parsed?.reach,
      releases: fresh.releases ? fresh.parsed?.releases : base.parsed?.releases,
    },
    powerbi: mergePbi(base.powerbi, fresh.powerbi),
    powerbiRegions: Object.keys(regions).length ? regions : undefined,
    cst: nonEmpty(unionStamped(base.cst, fresh.cst)),
    sends: fresh.sends ?? base.sends,
    drip: nonEmpty(unionStamped(base.drip, fresh.drip)),
    manual: fresh.manual ?? base.manual,
  };
}

const nonEmpty = <T,>(a: T[]): T[] | undefined => (a.length ? a : undefined);

/** Most CST exports kept. A history-shaped file repeats every earlier day, so
    keeping sixty is generous. */
export const CST_KEEP = 60;
/** Board and subject snapshots kept: a school year of weeks. */
export const SNAPSHOT_KEEP = 52;
/** Stay well under the endpoint's 4,000,000-byte limit. */
export const PUBLISH_BUDGET = 3_500_000;

/** Trim the oldest snapshots until the payload fits. Returns what was
    dropped, so Data Import can say so. */
export function fitForPublish(input: InputFiles): { input: InputFiles; dropped: string[] } {
  const dropped: string[] = [];
  const out: InputFiles = { ...input, powerbi: input.powerbi ? { ...input.powerbi } : undefined };
  const cap = (list: Stamped[] | undefined, keep: number, what: string) => {
    if (!list || list.length <= keep) return list;
    dropped.push(`${list.length - keep} oldest ${what}`);
    return list.slice(list.length - keep);
  };
  out.cst = cap(out.cst, CST_KEEP, "CST exports");
  if (out.powerbi) {
    out.powerbi.boards = cap(out.powerbi.boards, SNAPSHOT_KEEP, "Power BI board snapshots");
    out.powerbi.subjects = cap(out.powerbi.subjects, SNAPSHOT_KEEP, "Power BI subject snapshots");
  }
  if (out.powerbiRegions) {
    const regions: Partial<Record<OtherRegion, PbiFiles>> = {};
    for (const r of OTHER_REGIONS) {
      const p = out.powerbiRegions[r];
      if (!p) continue;
      regions[r] = {
        ...p,
        boards: cap(p.boards, SNAPSHOT_KEEP, `Power BI ${r} board snapshots`),
        subjects: cap(p.subjects, SNAPSHOT_KEEP, `Power BI ${r} subject snapshots`),
      };
    }
    out.powerbiRegions = regions;
  }
  let n = 0;
  while (JSON.stringify(out).length > PUBLISH_BUDGET && (out.cst?.length ?? 0) > 1) {
    out.cst = out.cst!.slice(1);
    n++;
  }
  if (n) dropped.push(`${n} more of the oldest CST exports, to fit the 4 MB publish limit`);
  return { input: out, dropped };
}

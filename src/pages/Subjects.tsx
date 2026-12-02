/* ===========================================================================
   /pages — SUBJECTS (v0.6.0)
   What should the next send feature? Power BI subject and grade
   interactions for a region, and (Ontario) the Ministry report's courses on
   offer against teachers using them, week by week. Every figure comes from
   analytics/subjects.ts.
=========================================================================== */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { T, num } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { int } from "../analytics/format";
import { REGION_LABEL, weeklySource } from "../analytics/impact";
import { MINISTRY, PBI } from "../analytics/importChecks";
import { regionsWithSubjects, subjectsView, type CoursePanel, type GradeBar, type SubjectShare, type SupplyRow } from "../analytics/subjects";
import { RegionSwitch, useRegion } from "../components/RegionSwitch";
import { Legend, NoWeeklyData, Section, SourceChip } from "../components/impactParts";

/** Subject colours in rank order; "Other" is always grey. */
const PALETTE = [
  { bg: T.up, fg: "#FFFFFF" },
  { bg: T.vizMid, fg: "#FFFFFF" },
  { bg: T.vizLight, fg: T.ink },
  { bg: T.amber, fg: T.ink },
];
const OTHER_COLOR = { bg: "#CFCFCF", fg: T.ink };
const colorOf = (shares: SubjectShare[], name: string) => {
  const s = shares.find((x) => x.name === name);
  if (!s || s.other) return OTHER_COLOR;
  return PALETTE[shares.filter((x) => !x.other).indexOf(s)] ?? OTHER_COLOR;
};
const k = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));
const short = (iso: string) => fmtShort(iso).replace(/, \d{4}$/, "");

export default function Subjects() {
  const data = weeklySource();
  const available = useMemo(() => regionsWithSubjects(data), [data]);
  const [region, setRegion] = useRegion(available);
  const v = useMemo(() => subjectsView(region, data), [region, data]);
  if (!data || !available.length || !v) return <NoWeeklyData page="The Subjects page" />;
  const ontario = region === "ontario";

  return (
    <div className="flex flex-col gap-6">
      {/* The region switch on its own line and the chips always on the line below, so neither moves when a region shows fewer chips. */}
      <div className="flex flex-col gap-3 items-start">
        <RegionSwitch value={region} available={available} onChange={setRegion} />
        <div className="flex flex-wrap gap-2 items-center">
          <span className="rounded-md" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft, padding: "6px 10px", background: T.subtle }}>
            Subject Usage: {fmtShort(v.asOf)}
          </span>
          {ontario && (
            <span className="rounded-md" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft, padding: "6px 10px", background: T.subtle }}>
              Ministry report: {v.supplyAsOf ? fmtShort(v.supplyAsOf) : "not loaded"}
            </span>
          )}
        </div>
      </div>

      <Section
        title="Where teachers spend their time"
        sub={`Interactions this school year, ${REGION_LABEL[region]}. One teacher can count many times.`}
        right={
          <>
            <SourceChip source={PBI} />
            <span style={{ fontFamily: T.fontUI, fontSize: 13, color: T.soft, alignSelf: "center" }}>{int(v.total)} interactions</span>
          </>
        }
      >
        <div className="flex overflow-hidden" style={{ height: 56, borderRadius: 6 }} role="img" aria-label={`Share of interactions by subject: ${v.shares.map((s) => `${s.name} ${Math.round(s.share * 100)}%`).join(", ")}`}>
          {v.shares.map((s) => {
            const c = colorOf(v.shares, s.name);
            return (
              <div key={s.name} className="flex items-center" title={`${s.name}: ${int(s.value)}`} style={{ width: `${s.share * 100}%`, background: c.bg, paddingLeft: s.share > 0.04 ? 12 : 0, overflow: "hidden" }}>
                {s.share > 0.04 && <span style={{ ...num, fontSize: 15, fontWeight: 700, color: c.fg, whiteSpace: "nowrap" }}>{Math.round(s.share * 100)}%</span>}
              </div>
            );
          })}
        </div>
        <Legend items={v.shares.map((s) => ({ label: s.other ? "Other subjects" : s.name, color: colorOf(v.shares, s.name).bg }))} />
      </Section>

      <Section
        title="By grade"
        sub={`Interactions in each grade, stacked by subject.${v.multiGrade ? ` ${int(v.multiGrade)} interactions with no single grade are left out.` : ""}`}
        right={<SourceChip source={PBI} />}
      >
        <GradeChart grades={v.grades} shares={v.shares} />
      </Section>

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <Section title="What this suggests for campaigns">
          {v.ideas.map((i) => (
            <div key={i.title} className="flex flex-col gap-1 rounded-lg" style={{ padding: "14px 16px", background: T.bg, border: `1px solid ${T.border}` }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{i.title}</span>
              <span style={{ fontSize: 15, color: T.soft, lineHeight: 1.45 }}>{i.body}</span>
            </div>
          ))}
        </Section>
        <Section
          title="Content on offer vs teachers using it"
          sub={ontario ? "Courses available at each level, against teachers who have opened a course there this school year." : undefined}
          right={<SourceChip source={MINISTRY} />}
        >
          {!ontario ? (
            <p style={{ margin: 0, fontSize: 15, color: T.soft }}>The Ministry report covers Ontario only, so this is shown on Ontario.</p>
          ) : !v.supply?.length ? (
            <p style={{ margin: 0, fontSize: 15, color: T.soft }}>
              Needs the Ministry report's tabs 3 and 4. Load them on <Link to="/data">Data Import</Link>.
            </p>
          ) : (
            <Supply rows={v.supply} />
          )}
        </Section>
      </div>

      <Section
        title="New teachers opening each course, week by week"
        sub="How a send that features a course is checked. Amber weeks had a send that featured the course."
        right={<SourceChip source={MINISTRY} />}
      >
        {!ontario ? (
          <p style={{ margin: 0, fontSize: 15, color: T.soft }}>The Ministry report covers Ontario only, so this is shown on Ontario.</p>
        ) : !v.courses?.length ? (
          <p style={{ margin: 0, fontSize: 15, color: T.soft }}>Needs at least two weeks of the Ministry report's tab 4.</p>
        ) : (
          <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))" }}>
            {v.courses.map((c) => (
              <CourseMini key={c.course} panel={c} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function GradeChart({ grades, shares }: { grades: GradeBar[]; shares: SubjectShare[] }) {
  if (!grades.length) return <p style={{ margin: 0, color: T.soft }}>The Subject Usage file has no single-grade rows.</p>;
  const H = 280;
  const max = grades.reduce((a, g) => Math.max(a, g.total), 0) || 1;
  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ minWidth: grades.length * 44 }}>
        <div className="flex items-end gap-2.5" style={{ height: H + 20, borderBottom: `1px solid ${T.faint}` }} role="img" aria-label="Stacked bars of interactions by grade and subject">
          {grades.map((g) => (
            <div key={g.grade} className="flex flex-col justify-end" style={{ flex: "1 1 0", height: H + 20 }} title={`Grade ${g.grade}: ${int(g.total)}`}>
              <span className="text-center" style={{ ...num, fontSize: 11, fontWeight: 600, color: T.ink, paddingBottom: 3 }}>
                {k(g.total)}
              </span>
              {[...g.parts].reverse().map((p) => (
                <div key={p.name} style={{ height: (p.value / max) * H, background: colorOf(shares, p.name).bg }} />
              ))}
            </div>
          ))}
        </div>
        <div className="flex gap-2.5 mt-1.5">
          {grades.map((g) => (
            <span key={g.grade} className="text-center" style={{ flex: "1 1 0", fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
              Gr {g.grade}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Supply({ rows }: { rows: SupplyRow[] }) {
  const cMax = rows.reduce((a, r) => Math.max(a, r.courses ?? 0), 0) || 1;
  const tMax = rows.reduce((a, r) => Math.max(a, r.teachers ?? 0), 0) || 1;
  const bar = (label: string, value: number | null, max: number, color: string) => (
    <div className="grid items-center gap-2.5" style={{ gridTemplateColumns: "140px minmax(0, 1fr) 80px" }}>
      <span style={{ fontSize: 14, color: T.soft }}>{label}</span>
      <div style={{ height: 16, background: T.track, borderRadius: 3 }}>
        <div style={{ height: 16, background: color, borderRadius: 3, width: `${((value ?? 0) / max) * 100}%` }} />
      </div>
      <span className="text-right" style={{ ...num, fontSize: 13, fontWeight: 600, color: T.ink }}>
        {value == null ? "—" : int(value)}
      </span>
    </div>
  );
  return (
    <>
      {rows.map((r) => (
        <div key={r.level} className="flex flex-col gap-1.5">
          <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{r.level}</span>
          {bar("Courses available", r.courses, cMax, T.faint)}
          {bar("Teachers using it", r.teachers, tMax, T.up)}
        </div>
      ))}
      <p style={{ margin: 0, fontSize: 13, color: T.muted }}>Each bar is scaled to the largest level, so compare courses with courses and teachers with teachers.</p>
    </>
  );
}

function CourseMini({ panel }: { panel: CoursePanel }) {
  const H = 92;
  const max = panel.bars.reduce((a, b) => Math.max(a, b.value), 0) * 1.15 || 1;
  return (
    <div className="flex flex-col gap-2">
      <span style={{ fontSize: 15, fontWeight: 600, color: T.ink }}>{panel.course}</span>
      <div className="flex items-end gap-1.5" style={{ height: H + 18, borderBottom: `1px solid ${T.faint}` }} role="img" aria-label={`${panel.course}: new teachers per week, ${panel.bars.map((b) => `${short(b.date)} ${b.value}${b.isSend ? " (send)" : ""}`).join(", ")}`}>
        {panel.bars.map((b) => (
          <div key={b.date} className="flex flex-col justify-end" style={{ flex: "1 1 0", height: H + 18 }}>
            <span className="text-center" style={{ ...num, fontSize: 10, color: T.ink, paddingBottom: 2 }}>
              {int(b.value)}
            </span>
            <div style={{ height: (b.value / max) * H, background: b.isSend ? T.amber : T.vizLight, borderRadius: "2px 2px 0 0" }} />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {panel.bars.map((b) => (
          <span key={b.date} className="text-center" style={{ flex: "1 1 0", fontFamily: T.fontUI, fontSize: 10, color: T.muted }}>
            {short(b.date)}
          </span>
        ))}
      </div>
    </div>
  );
}

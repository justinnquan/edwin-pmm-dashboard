/* ===========================================================================
   /pages — OVERVIEW (v0.6.0, leadership)
   Edwin in 2026/27, teachers only, and when marketing sent something:
   the funnel from classroom teachers to weekly use, teachers active each
   week (came back vs first time) with what else happened, recent sends
   against expected, and the boards with the most room to grow.

   Everything shown comes from analytics/impact.ts. No 50% line anywhere:
   the monthly-active target is CST's, not marketing's.
=========================================================================== */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { T, num } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { int } from "../analytics/format";
import {
  dataAsOf,
  funnel,
  overviewWeeks,
  recentSends,
  regionData,
  regionsWithData,
  REGION_LABEL,
  roomToGrow,
  weeklySource,
} from "../analytics/impact";
import { returnsView, type ReturnGroup, type ReturnsView } from "../analytics/returns";
import type { Region } from "../data/schema";
import { CST, PBI, MINISTRY, SENDS } from "../analytics/importChecks";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HowWeJudgeButton } from "../components/HowWeJudge";
import { RegionSwitch, useRegion } from "../components/RegionSwitch";
import { DivergingBar, Legend, NoWeeklyData, Section, SourceChip, TOOL_CHIP } from "../components/impactParts";

const pctOf = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const k = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

/** A round axis top a little above the largest value. */
function niceMax(v: number): number {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v * 1.05) return m * p;
  return 10 * p;
}

export default function Overview() {
  const base = weeklySource();
  const available = useMemo(() => regionsWithData(base), [base]);
  const [region, setRegion] = useRegion(available);
  const d = regionData(base, region);
  const m = useMemo(
    () =>
      d?.powerbi
        ? { asOf: dataAsOf(d), funnel: funnel(d), weeks: overviewWeeks(d), sends: recentSends(d), room: roomToGrow(5, d), returns: returnsView(region, d) }
        : null,
    [d, region]
  );
  if (!base || !d || !m) return <NoWeeklyData page="The Overview" />;
  const f = m.funnel;
  // The Ministry report and CST tracker are Ontario's; Alberta has neither.
  const asOf = region === "alberta" ? m.asOf.filter((a) => a.label !== "Ministry report" && a.label !== "Return rate tracker") : m.asOf;

  return (
    <div className="flex flex-col gap-6">
      {/* The region switch on its own line and the chips always on the line below, so neither moves when a region shows fewer chips. */}
      <div className="flex flex-col gap-3 items-start">
        <RegionSwitch value={region} available={available} onChange={setRegion} />
        <div className="flex flex-wrap gap-2 items-center">
          {asOf.map((a) => (
            <span key={a.label} className="rounded-md" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft, padding: "6px 10px", background: T.subtle }}>
              {a.label}: {a.date ? fmtShort(a.date) : "not loaded"}
            </span>
          ))}
        </div>
      </div>

      <Funnel f={f} region={region} />
      <WeeklyChart weeks={m.weeks} region={region} />
      {/* Ken's tracker covers Ontario's boards only, so Alberta has no panel. */}
      {region !== "alberta" && <ReturnsPanel v={m.returns} region={region} />}

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <Section
          title={
            <>
              Recent sends <HowWeJudgeButton />
            </>
          }
          sub="Teachers active the week of the send, against the three ordinary school weeks before it (holiday weeks skipped)."
          right={
            <Link to="/campaigns" style={{ fontFamily: T.fontUI, fontSize: 14, fontWeight: 600, padding: "10px 0" }}>
              All campaigns →
            </Link>
          }
        >
          {m.sends.length === 0 ? (
            <p style={{ margin: 0, fontSize: 15, color: T.soft }}>
              No {REGION_LABEL[region]} sends in the last six weeks of data. Sends, and the region each went to, are added on{" "}
              <Link to="/data">Data Import</Link>.
            </p>
          ) : (
            <RecentSends rows={m.sends} />
          )}
        </Section>

        <Section
          title="Biggest room to grow"
          sub="Boards with the most classroom teachers who haven't logged in yet."
          right={<SourceChip source={PBI} />}
        >
          {m.room.length === 0 ? (
            <p style={{ margin: 0, fontSize: 15, color: T.soft }}>
              {region === "ontario"
                ? "Needs a Power BI board file."
                : "Classroom-teacher figures by board exist for Ontario only, so this is shown on Ontario."}
            </p>
          ) : (
            <>
              {m.room.map((b) => {
                const max = m.room.reduce((a, r) => Math.max(a, r.classroom), 0);
                return (
                  <div key={b.name} className="flex flex-col gap-1">
                    <div className="flex justify-between gap-3">
                      <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{b.name}</span>
                      <span style={{ ...num, fontSize: 13, color: T.soft }}>{int(b.gap)} not yet</span>
                    </div>
                    <div className="flex overflow-hidden" style={{ height: 14, borderRadius: 3, width: `${(b.classroom / max) * 100}%` }}>
                      <div style={{ background: T.up, width: `${Math.min(100, (b.loggedIn / b.classroom) * 100)}%` }} />
                      <div style={{ background: T.vizPale, flexGrow: 1 }} />
                    </div>
                  </div>
                );
              })}
              <Legend
                items={[
                  { label: "Logged in", color: T.up },
                  { label: "Classroom teachers not yet logged in", color: T.vizPale },
                ]}
              />
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

function Funnel({ f, region }: { f: ReturnType<typeof funnel>; region: Region }) {
  const base = f.classroom ?? f.loggedIn ?? f.activeYtd ?? 1;
  const ontario = region === "ontario";
  const rows = [
    // Classroom-teacher counts exist for Ontario's boards only.
    ...(ontario
      ? [{ label: "Classroom teachers", value: f.classroom, rate: `Grade 1–8 classrooms plus secondary FTE${f.licensed ? ` · ${int(f.licensed)} licences` : ""}`, color: T.vizPale }]
      : []),
    {
      label: "Logged in",
      value: f.loggedIn,
      rate: ontario ? `${pctOf(f.loggedInOfClassroom)} of classroom teachers` : f.licensed ? `of ${int(f.licensed)} licensed teachers` : "",
      color: T.vizLight,
    },
    { label: "Active this school year", value: f.activeYtd, rate: `${pctOf(f.ytdOfLoggedIn)} of logged in`, color: T.vizMid },
    { label: "Active last week", value: f.activeWeek, rate: `${pctOf(f.weekOfLoggedIn)} of logged in${f.week ? ` · week of ${fmtShort(f.week)}` : ""}`, color: T.up },
  ];
  return (
    <Section title={ontario ? "From classroom to habit" : `From logged in to habit · ${REGION_LABEL[region]}`} right={<SourceChip source={PBI} />}>
      <div className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <div key={r.label} className="grid items-center gap-x-5 gap-y-1" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(180px, 260px)" }}>
            <div className="relative" style={{ height: 48, background: T.track, borderRadius: 6 }}>
              <div style={{ height: 48, borderRadius: 6, background: r.color, width: r.value == null ? 0 : `${Math.min(100, (r.value / base) * 100)}%`, minWidth: 6 }} />
              <span className="absolute flex items-center" style={{ left: 14, top: 0, height: 48, ...num, fontSize: 20, fontWeight: 700, color: T.ink }}>
                {r.value == null ? "—" : int(r.value)}
              </span>
            </div>
            <div className="flex flex-col">
              <span style={{ fontSize: 17, fontWeight: 600, color: T.ink }}>{r.label}</span>
              <span style={{ fontSize: 15, color: T.soft }}>{r.value == null ? "Not loaded" : r.rate}</span>
            </div>
          </div>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 15, color: T.soft }}>
        {ontario
          ? "Logged-in teachers include some without their own class, so a few boards pass 100% of classroom teachers."
          : region === "canada"
            ? "Logged in: Ontario's board file plus Power BI's accounts in every other province. Classroom-teacher counts exist for Ontario only, so the funnel starts at logged in."
            : "Logged in: Power BI's Alberta board file. Classroom-teacher counts exist for Ontario only, so the funnel starts at logged in."}
        {f.boardsAsOf && ` Board figures as of ${fmtShort(f.boardsAsOf)}.`}
        {ontario && f.leftOut.length > 0 && ` Left out (no classroom figure): ${f.leftOut.join(", ")}.`}
        {!f.boardsAsOf && !ontario && ` No ${REGION_LABEL[region]} board file loaded yet, so there's no logged-in count.`}
      </p>
    </Section>
  );
}

function WeeklyChart({ weeks, region }: { weeks: ReturnType<typeof overviewWeeks>; region: Region }) {
  const max = niceMax(weeks.reduce((a, w) => Math.max(a, w.wau ?? 0), 0));
  const H = 280;
  const ticks = [1, 2 / 3, 1 / 3, 0].map((x) => x * max);
  const partial = weeks.find((w) => !w.complete);
  return (
    <Section
      title={`Teachers using Edwin each week · ${REGION_LABEL[region]}`}
      sub={`Dark blue: teachers who came back. Light blue: teachers using it for the first time this school year. Above each week: what else happened${
        region === "alberta" ? " (board switch-ons come from Ontario's Ministry report, so none are marked for Alberta)" : ""
      }.`}
      right={
        <>
          <SourceChip source={PBI} />
          <SourceChip source={SENDS} />
          {region !== "alberta" && <SourceChip source={MINISTRY} />}
        </>
      }
    >
      {weeks.length === 0 ? (
        <p style={{ margin: 0, color: T.soft }}>No Power BI weeks yet.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <div
            className="flex items-end gap-2"
            style={{ minWidth: Math.max(560, weeks.length * 48) }}
            role="img"
            aria-label={`Stacked bars of teachers active each week from ${fmtShort(weeks[0].week)}, split into returning and first-time teachers, with sends, board switch-ons and holidays marked`}
          >
            <div className="flex flex-col justify-between text-right" style={{ width: 40, height: H, ...num, fontSize: 11, color: T.muted, marginBottom: 22 }}>
              {ticks.map((t) => (
                <span key={t}>{k(t)}</span>
              ))}
            </div>
            {weeks.map((w) => {
              const first = w.newActive ?? 0;
              const back = w.wau == null ? 0 : w.cameBack ?? w.wau;
              return (
                <div key={w.week} className="flex flex-col gap-1.5 min-w-0" style={{ flex: "1 1 0" }}>
                  <div className="flex flex-col justify-end gap-[3px]" style={{ height: 64 }}>
                    {w.sends.map((s) => (
                      <EventChip key={s.name} label={s.name} title={`${s.tool} send: ${s.name}`} bg={TOOL_CHIP[s.tool].bg} fg={TOOL_CHIP[s.tool].fg} />
                    ))}
                    {w.switchOns.length > 0 && (
                      <EventChip
                        label={w.switchOns.length === 1 ? "Board on" : `${w.switchOns.length} boards on`}
                        title={`Switched on: ${w.switchOns.join(", ")}`}
                        bg={T.amber}
                        fg={T.ink}
                      />
                    )}
                    {w.daysOff.map((h) => (
                      <EventChip key={h} label={h} title={h} bg="#E6E6E6" fg={T.soft} />
                    ))}
                  </div>
                  <div
                    className="flex flex-col justify-end"
                    title={`Week of ${fmtShort(w.week)}${w.complete ? "" : " (in progress)"}: ${int(w.wau)} active, ${w.newActive == null ? "—" : int(w.newActive)} for the first time`}
                    style={{
                      height: H,
                      borderBottom: `1px solid ${T.faint}`,
                      backgroundImage: `linear-gradient(${T.subtle} 1px, transparent 1px)`,
                      backgroundSize: `100% ${H / 3}px`,
                    }}
                  >
                    <span className="text-center" style={{ ...num, fontSize: 11, fontWeight: 600, color: w.complete ? T.ink : T.muted, paddingBottom: 3 }}>
                      {w.wau == null ? "" : k(w.wau)}
                    </span>
                    <div
                      style={{
                        height: (first / max) * H,
                        background: w.complete ? T.vizLight : T.vizGhost,
                        borderRadius: "3px 3px 0 0",
                        backgroundImage: w.complete ? undefined : `repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,.7) 4px 7px)`,
                      }}
                    />
                    <div
                      style={{
                        height: (Math.max(0, back) / max) * H,
                        background: w.complete ? T.up : T.vizMuted,
                        backgroundImage: w.complete ? undefined : `repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,.5) 4px 7px)`,
                      }}
                    />
                  </div>
                  <span className="text-center whitespace-nowrap" style={{ fontFamily: T.fontUI, fontSize: 11, color: T.muted }}>
                    {fmtShort(w.week).replace(/, \d{4}$/, "")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Legend
        items={[
          { label: "Came back", color: T.up },
          { label: "First time", color: T.vizLight },
          { label: "Campaign", color: T.cautionBg, chip: "Send", fg: T.caution },
          { label: "Board switched on", color: T.amber, chip: "Board" },
          { label: "Holiday or PA day", color: "#E6E6E6", chip: "Holiday", fg: T.soft },
          ...(partial ? [{ label: `${fmtShort(partial.week).replace(/, \d{4}$/, "")}: week in progress`, color: T.vizGhost }] : []),
        ]}
      />
    </Section>
  );
}

/** The four return windows, lightest (1 day) to darkest (20 days). */
const RETURN_LINES = [
  { key: "d1", label: "1 day", color: T.vizLight },
  { key: "d5", label: "5 days", color: T.vizMid },
  { key: "d10", label: "10 days", color: T.up },
  { key: "d20", label: "20 days", color: T.navy },
] as const;
const shortDate = (s: string) => fmtShort(s).replace(/, \d{4}$/, "");

function ReturnsPanel({ v, region }: { v: ReturnsView | null; region: Region }) {
  const title = `Teachers coming back · Ontario boards${region === "canada" ? " (the tracker covers Ontario only)" : ""}`;
  if (!v)
    return (
      <Section title={title} right={<SourceChip source={CST} />}>
        <p style={{ margin: 0, fontSize: 15, color: T.soft }}>
          Load Ken's return-rate tracker download (<code>ontario-return-rate-history.csv</code>) on <Link to="/data">Data Import</Link>.
        </p>
      </Section>
    );
  const pts = (x: number | null, y: number | null) => (x == null || y == null ? null : (x - y) * 100);
  return (
    <Section
      title={title}
      sub={`Ken's tracker, ${v.boards} boards, as of ${fmtShort(v.asOf)}. Each board's rate by the tracker's rule, weighted by classroom teachers.`}
      right={<SourceChip source={CST} />}
    >
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        {v.tiles.map((t) => {
          const ch = pts(t.rate, t.prev);
          return (
            <div key={t.key} className="flex flex-col gap-0.5 rounded-lg" style={{ padding: "12px 14px", background: T.bg, border: `1px solid ${T.border}` }}>
              <span style={{ fontFamily: T.fontUI, fontSize: 12, fontWeight: 700, color: T.soft, textTransform: "uppercase", letterSpacing: "0.04em" }}>{t.label}</span>
              <span style={{ ...num, fontSize: 28, fontWeight: 700, color: T.ink }}>{pctOf(t.rate)}</span>
              <span style={{ fontSize: 13, color: T.soft, lineHeight: 1.35 }}>{t.hint}</span>
              <span style={{ ...num, fontSize: 13, fontWeight: 600, color: ch == null || Math.abs(ch) < 0.05 ? T.muted : ch > 0 ? T.up : T.down }}>
                {ch == null
                  ? "No reading a week earlier"
                  : Math.abs(ch) < 0.05
                    ? `No change since ${shortDate(v.prevDate!)}`
                    : `${ch > 0 ? "+" : "−"}${Math.abs(ch).toFixed(1)} pts since ${shortDate(v.prevDate!)}`}
              </span>
            </div>
          );
        })}
      </div>

      <div>
        <div style={{ fontSize: 16, fontWeight: 600, color: T.ink, marginBottom: 6 }}>Return rates, tracker day by tracker day</div>
        {v.series.length < 2 ? (
          <p style={{ margin: 0, fontSize: 15, color: T.soft }}>The trend needs at least two tracker days.</p>
        ) : (
          <div style={{ height: 260 }} role="img" aria-label={`Lines of the 1, 5, 10 and 20-day return rates from ${fmtShort(v.series[0].date)} to ${fmtShort(v.asOf)}${v.sends.length ? `, with ${v.sends.length} send${v.sends.length === 1 ? "" : "s"} marked` : ""}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={v.series} margin={{ top: 18, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={T.subtle} vertical={false} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: T.muted }} tickLine={false} axisLine={{ stroke: T.faint }} minTickGap={16} />
                <YAxis domain={[0, 1]} tickFormatter={(x: number) => `${Math.round(x * 100)}%`} tick={{ fontSize: 11, fill: T.muted }} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  formatter={(x: number, name: string) => [pctOf(x), RETURN_LINES.find((l) => l.key === name)?.label ?? name]}
                  labelFormatter={(x: string) => fmtShort(x)}
                  contentStyle={{ fontFamily: T.fontUI, fontSize: 12 }}
                />
                {v.sends.map((s, i) => (
                  <ReferenceLine key={`${s.date}:${i}`} x={s.date} stroke={T.caution} strokeDasharray="4 3" label={{ value: "Send", position: "top", fontSize: 10, fill: T.caution }} />
                ))}
                {RETURN_LINES.map((l) => (
                  <Line key={l.key} dataKey={l.key} stroke={l.color} strokeWidth={l.key === "d20" ? 2.5 : 2} dot={false} isAnimationActive={false} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <Legend
          items={[
            ...RETURN_LINES.map((l) => ({ label: `Back within ${l.label}`, color: l.color })),
            ...(v.sends.length ? [{ label: v.sends.length <= 3 ? v.sends.map((s) => s.name).join(", ") : `${v.sends.length} sends that reached Ontario boards`, color: T.cautionBg, chip: "Send", fg: T.caution }] : []),
          ]}
        />
      </div>

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))" }}>
        <GroupTable title="By tier" rows={v.byTier} />
        <GroupTable title="By success lead" rows={v.byLead} />
      </div>

      <p style={{ margin: 0, fontSize: 14, color: T.soft, lineHeight: 1.5 }}>
        A board's rate: teachers seen in the window ÷ teachers seen since Aug 1, that base capped at the board's classroom teachers and the
        rate at 100%. The same rule as a send's "The days after" check. Board by board on <Link to="/boards">Boards</Link>.
        {!v.stickiness && " DAU/MAU and WAU/MAU aren't in the tracker's download, so they aren't shown."}
      </p>
    </Section>
  );
}

function GroupTable({ title, rows }: { title: string; rows: ReturnGroup[] }) {
  const cell = { padding: "8px 8px", textAlign: "right" as const };
  return (
    <div>
      <div style={{ fontSize: 16, fontWeight: 600, color: T.ink, marginBottom: 6 }}>{title}</div>
      <table className="phia-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 15 }}>
        <thead>
          <tr style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
            <th style={{ ...cell, textAlign: "left" }}>{title.replace("By ", "").replace(/^./, (c) => c.toUpperCase())}</th>
            <th style={cell}>Boards</th>
            <th style={cell}>Classroom teachers</th>
            <th style={cell}>1 day</th>
            <th style={cell}>20 days</th>
            <th style={cell}>Since Aug 1</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} style={{ borderTop: `1px solid ${T.subtle}`, ...num, fontFamily: T.font }}>
              <td style={{ ...cell, textAlign: "left", fontWeight: 600, color: T.ink }}>{r.name}</td>
              <td style={cell}>{r.boards}</td>
              <td style={cell}>{int(r.classrooms)}</td>
              <td style={cell}>{pctOf(r.d1)}</td>
              <td style={{ ...cell, fontWeight: 600, color: T.ink }}>{pctOf(r.d20)}</td>
              <td style={cell}>{pctOf(r.reach)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EventChip({ label, title, bg, fg }: { label: string; title: string; bg: string; fg: string }) {
  return (
    <span
      title={title}
      className="text-center"
      style={{ fontFamily: T.fontUI, fontSize: 10, fontWeight: 700, padding: "2px 4px", borderRadius: 3, background: bg, color: fg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
    >
      {label}
    </span>
  );
}

function RecentSends({ rows }: { rows: ReturnType<typeof recentSends> }) {
  const scale = rows.reduce((a, r) => Math.max(a, Math.abs(r.verdict.exp?.liftTeachers ?? 0)), 0) || 1;
  return (
    <div className="flex flex-col">
      {rows.map((r) => {
        const v = r.verdict;
        const lift = v.exp?.ok ? v.exp.liftTeachers : null;
        const judged = v.kind === "above" || v.kind === "below" || v.kind === "flat";
        const text = lift != null && v.kind !== "not-teachers" ? `${lift >= 0 ? "+" : "−"}${int(Math.abs(lift))}` : v.label;
        return (
          <Link
            key={r.send.id}
            to={`/campaigns/${encodeURIComponent(r.send.id)}`}
            className="grid items-center gap-4 py-2.5"
            style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(160px, 220px)", borderTop: `1px solid ${T.subtle}`, textDecoration: "none", color: "inherit" }}
          >
            <div className="flex flex-col min-w-0">
              <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{r.send.name}</span>
              <span style={{ fontSize: 14, color: T.muted }}>
                {r.send.date ? fmtShort(r.send.date) : "No date"} · {r.send.tool}
                {!judged && (
                  <>
                    {" · "}
                    <span style={{ color: T.caution, fontWeight: 600 }}>{v.kind === "not-teachers" ? v.label : v.flags.join(", ") || v.label}</span>
                  </>
                )}
              </span>
            </div>
            <DivergingBar value={judged ? lift : null} scale={scale} text={judged ? text : v.kind === "not-teachers" ? "Email only" : "Can't tell"} muted={!judged} />
          </Link>
        );
      })}
    </div>
  );
}

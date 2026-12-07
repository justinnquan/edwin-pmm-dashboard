/* ===========================================================================
   /pages — CAMPAIGNS (v0.6.0)
   Did this send move anything? Pick a send; see its verdict, the five
   checks, the weeks around it against expected, the days after, its boards
   against the rest, its featured course, and the email itself. Then every
   send this year, and how to read it all.

   Every figure comes from analytics/impact.ts. The drip is always on, so it
   is never a send here: it shows only as a thin band under the weekly chart.
=========================================================================== */
import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bar, CartesianGrid, Cell, ComposedChart, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { T, num, eyebrow } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { int } from "../analytics/format";
import {
  DENOM_LABEL,
  allSends,
  regionOf,
  REGION_LABEL,
  sendDetail,
  sendWeeks,
  weeklySource,
  type AroundWeek,
  type SendDetail,
  type SendRow,
} from "../analytics/impact";
import { AUDIENCE_LABEL } from "../analytics/importView";
import { CST, MINISTRY, PBI, SENDS } from "../analytics/importChecks";
import { Card } from "../components/primitives";
import { HowWeJudgeButton } from "../components/HowWeJudge";
import { DivergingBar, NoWeeklyData, Section, SourceChip, VERDICT_STYLE, VerdictTag, resultStyle } from "../components/impactParts";

const short = (iso: string) => fmtShort(iso).replace(/, \d{4}$/, "");
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${int(Math.abs(v))}`;

export default function Campaigns() {
  const { id } = useParams();
  const navigate = useNavigate();
  const d = weeklySource();
  const rows = useMemo(() => (d ? allSends(d) : []), [d]);
  const pickId = id ? decodeURIComponent(id) : rows[0]?.send.id;
  const detail = useMemo(() => (d && pickId ? sendDetail(pickId, d) : null), [d, pickId]);
  const around = useMemo(
    () => (d && detail ? sendWeeks(detail.send, d) : []),
    [d, detail]
  );
  if (!d) return <NoWeeklyData page="Campaigns" />;

  return (
    <div className="flex flex-col gap-6">
      {rows.length === 0 ? (
        <Card className="p-6">
          <div className="text-lg font-bold" style={{ color: T.ink }}>
            No sends yet
          </div>
          <p className="mt-1 text-base" style={{ color: T.soft, lineHeight: 1.6, maxWidth: 620, margin: "4px 0 0" }}>
            Load Pardot and Yesware exports, or add a send by hand, on <Link to="/data">Data Import</Link>. Each send then gets a verdict
            here: did more teachers use Edwin that week than the weeks before suggested?
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-2.5">
            <span style={eyebrow}>Pick a send</span>
            <div className="flex flex-wrap gap-2" role="list">
              {rows.map((r) => {
                const on = r.send.id === pickId;
                return (
                  <button
                    key={r.send.id}
                    role="listitem"
                    type="button"
                    aria-pressed={on}
                    onClick={() => navigate(`/campaigns/${encodeURIComponent(r.send.id)}`)}
                    style={{
                      font: "inherit",
                      fontSize: 15,
                      fontWeight: 600,
                      minHeight: 44,
                      padding: "8px 16px",
                      borderRadius: 999,
                      cursor: "pointer",
                      border: `1px solid ${on ? T.blue : T.faint}`,
                      background: on ? T.blue : T.surface,
                      color: on ? T.surface : T.ink,
                    }}
                  >
                    {r.send.name} · {REGION_LABEL[regionOf(r.send)]} · {r.send.date ? short(r.send.date) : "no date"}
                  </button>
                );
              })}
            </div>
          </div>
          {detail ? (
            <SendPanel detail={detail} around={around} />
          ) : (
            <Card className="p-6" style={{ color: T.soft }}>
              That send isn't in the data. Pick one above.
            </Card>
          )}
        </>
      )}

      <EverySend rows={rows} />

      <section className="rounded-lg flex flex-col gap-2" style={{ background: T.subtle, padding: "20px 24px" }}>
        <h2 className="flex items-center gap-2" style={{ margin: 0, fontSize: 18, color: T.ink }}>
          How to read this <HowWeJudgeButton />
        </h2>
        <p style={{ margin: 0, fontSize: 15, color: T.soft, lineHeight: 1.5 }}>
          "Expected" is the share of logged-in teachers active in the three ordinary school weeks before the send, with holiday,
          PA-day and break weeks skipped. A week well above it is a good sign, but not proof: usage moves on its own, and other
          things happen in the same week. "Can't tell" means a board was switched on, a day off fell in the send week, too few
          ordinary weeks came before it, or the week isn't finished. Each send is judged in its region (Ontario, Alberta or
          Canada) on that region's Power BI files; the board, course and return-rate checks use Ontario data, so they don't run
          for an Alberta send. Holding back a random 10% of a send, or matching clicks to
          logins, would turn this into a measured result.
        </p>
      </section>
    </div>
  );
}

function SendPanel({ detail, around }: { detail: SendDetail; around: AroundWeek[] }) {
  const { send, verdict, checks } = detail;
  const vs = VERDICT_STYLE[verdict.kind];
  const meta = [
    send.date ? fmtShort(send.date) : "No date",
    send.tool,
    REGION_LABEL[regionOf(send)],
    send.audience ? (send.audience === "chosen-boards" && send.boards?.length ? `${send.boards.length} chosen boards` : AUDIENCE_LABEL[send.audience]) : "Audience not set",
    send.featuredCourse ? `featured ${send.featuredCourse}` : null,
    send.from === "hand" ? "By hand" : null,
  ].filter(Boolean);
  const exp = verdict.exp;
  return (
    <Card className="p-5 sm:p-6 flex flex-col gap-5">
      <div className="flex flex-wrap justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h2 style={{ margin: 0, fontSize: 24, color: T.ink }}>{send.name}</h2>
          <span style={{ fontSize: 15, color: T.soft }}>{meta.join(" · ")}</span>
          {send.subject && send.subject !== send.name && <span style={{ fontSize: 14, color: T.muted }}>Subject: {send.subject}</span>}
        </div>
        <div className="flex gap-1.5 items-start">
          <SourceChip source={SENDS} />
          <SourceChip source={PBI} />
        </div>
      </div>

      <div className="flex flex-wrap gap-3.5 items-start rounded-lg" style={{ padding: "14px 18px", background: vs.bg }}>
        <span className="flex items-center gap-2">
          <VerdictTag kind={verdict.kind} label={verdict.label} />
          <HowWeJudgeButton />
        </span>
        <div className="flex flex-col gap-1 min-w-0" style={{ flex: "1 1 320px" }}>
          <span style={{ fontSize: 16, lineHeight: 1.45, color: T.ink }}>{verdict.sentence}</span>
          {exp?.ok && exp.source && (
            <span style={{ fontSize: 13, color: T.soft }}>
              Compared with the weeks of {exp.weeks.map(short).join(", ")} · {DENOM_LABEL[exp.source]}.
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        {checks.map((c) => {
          const s = resultStyle(c.ran, c.result);
          return (
            <div key={c.key} className="flex flex-col gap-1.5 rounded-lg" style={{ border: `1px solid ${T.border}`, borderTop: `4px solid ${s.bar}`, padding: "12px 14px" }}>
              <span style={{ fontSize: 14, color: T.soft }}>{c.question}</span>
              <span style={{ fontFamily: T.fontUI, fontSize: 17, fontWeight: 700, color: s.fg }}>{s.status}</span>
              <span style={{ fontSize: 14, color: T.soft, lineHeight: 1.35 }}>{c.detail}</span>
              <span className="self-start">
                <SourceChip source={c.source} small />
              </span>
            </div>
          );
        })}
      </div>

      {around.length > 0 && (
        <div className="grid gap-7" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" }}>
          <WeekChart
            title="Teachers active"
            sub="Everyone who used Edwin that week. Dashed: expected, for weeks with three ordinary weeks before them."
            rows={around}
            actual="wau"
            expected="expectedWau"
            lift={exp?.ok ? exp.liftTeachers : null}
          />
          <WeekChart
            title="First-time teachers"
            sub="Teachers using Edwin for the first time this school year."
            rows={around}
            actual="newActive"
            expected="expectedNew"
            lift={exp?.ok && exp.actualNew != null && exp.expectedNew != null ? exp.actualNew - exp.expectedNew : null}
          />
        </div>
      )}
      {around.some((w) => w.drip != null) && <DripBand rows={around} />}

      <div className="grid gap-7 pt-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", borderTop: `1px solid ${T.subtle}` }}>
        <Panel title="The days after" source={CST} sub="Share of teachers back each school day, five school days either side of the send.">
          {detail.daily ? <DailyBars detail={detail} /> : <Why text={detail.why.daily} />}
        </Panel>
        <Panel title="Boards it went to vs the rest" source={MINISTRY} sub="Growth in active teachers, as a share of logged-in teachers, between the Ministry snapshots either side of the send.">
          {detail.boards ? <BoardsBars detail={detail} /> : <Why text={detail.why.boards} />}
        </Panel>
        <Panel
          title="The featured course"
          source={MINISTRY}
          sub={detail.course ? `Teachers opening ${detail.course.course} for the first time, each Ministry week. Dashed: expected.` : send.featuredCourse ?? "No course featured."}
        >
          {detail.course ? <CourseBars detail={detail} /> : <Why text={detail.why.course} />}
        </Panel>
      </div>

      <EmailFunnel detail={detail} />
    </Card>
  );
}

function Panel({ title, source, sub, children }: { title: string; source: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 pt-4">
      <div className="flex justify-between gap-2 items-baseline">
        <span style={{ fontSize: 17, fontWeight: 600, color: T.ink }}>{title}</span>
        <SourceChip source={source} small />
      </div>
      <span style={{ fontSize: 14, color: T.soft, marginTop: -4 }}>{sub}</span>
      {children}
    </div>
  );
}

function Why({ text }: { text?: string }) {
  return (
    <div className="rounded-lg" style={{ padding: 16, background: T.track, fontSize: 15, color: T.soft, lineHeight: 1.4 }}>
      {text ?? "Not checked."}
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function WeekTip({ active, payload, actualLabel }: any) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="rounded-lg p-3 text-xs" style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.shadowMd, minWidth: 200 }}>
      <div className="font-bold mb-1.5" style={{ color: T.ink }}>
        Week of {fmtShort(r.week)}
        {r.isSend ? " · send week" : ""}
        {r.complete ? "" : " · so far"}
      </div>
      <div className="flex justify-between gap-4" style={num}>
        <span style={{ color: T.soft }}>{actualLabel}</span>
        <b>{int(r.actual)}</b>
      </div>
      <div className="flex justify-between gap-4" style={num}>
        <span style={{ color: T.soft }}>Expected</span>
        <b>{r.expected == null ? "—" : int(r.expected)}</b>
      </div>
      {r.daysOff.length > 0 && <div style={{ color: T.muted, marginTop: 4 }}>{r.daysOff.join(", ")}: not used for expected</div>}
    </div>
  );
}

/** A dashed level across a bar: where the week was expected to land. */
function ExpectedMark({ cx, cy, payload }: any) {
  if (cx == null || cy == null || payload?.expected == null) return <g />;
  return (
    <g>
      <line x1={cx - 22} x2={cx + 22} y1={cy} y2={cy} stroke={T.ink} strokeWidth={2} strokeDasharray="5 3" />
      {payload.isSend && (
        <text x={cx + 24} y={cy + 3} fontSize={10} fontWeight={700} fill={T.ink} fontFamily={T.fontUI}>
          expected
        </text>
      )}
    </g>
  );
}

function WeekChart({
  title,
  sub,
  rows,
  actual,
  expected,
  lift,
}: {
  title: string;
  sub: string;
  rows: AroundWeek[];
  actual: "wau" | "newActive";
  expected: "expectedWau" | "expectedNew";
  lift: number | null;
}) {
  const data = rows.map((r) => ({ ...r, label: r.isSend ? "Send week" : short(r.week) + (r.complete ? "" : " (so far)"), actual: r[actual], expected: r[expected] }));
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex justify-between items-baseline gap-3">
        <span style={{ fontSize: 17, fontWeight: 600, color: T.ink }}>{title}</span>
        {lift != null && (
          <span style={{ ...num, fontSize: 22, fontWeight: 700, color: lift >= 0 ? T.up : T.down }}>{signed(lift)} vs expected</span>
        )}
      </div>
      <span style={{ fontSize: 14, color: T.soft, marginTop: -6 }}>{sub}</span>
      <div style={{ height: 240 }} role="img" aria-label={`${title} in the weeks around the send, against each week's expected level`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={T.subtle} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: T.muted, fontFamily: T.fontUI }} tickLine={false} axisLine={{ stroke: T.faint }} interval={0} />
            <YAxis tick={{ fontSize: 11, fill: T.muted, fontFamily: T.fontUI }} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
            <Tooltip content={<WeekTip actualLabel={title} />} cursor={{ fill: T.subtle }} />
            <Bar dataKey="actual" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((r) => (
                <Cell key={r.week} fill={r.isSend ? T.blue : r.complete ? T.vizMuted : T.vizGhost} />
              ))}
            </Bar>
            <Scatter dataKey="expected" shape={ExpectedMark} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function DripBand({ rows }: { rows: AroundWeek[] }) {
  const max = rows.reduce((a, r) => Math.max(a, r.drip ?? 0), 0) || 1;
  return (
    <div className="flex flex-col gap-1.5">
      <span style={{ fontSize: 13, color: T.soft }}>
        Onboarding drip emails delivered each week (always on, so never given a verdict of its own). Weeks without two drip exports either side are blank.
      </span>
      <div className="flex gap-2.5 items-end" style={{ height: 28, paddingLeft: 44 }}>
        {rows.map((r) => (
          <div key={r.week} className="flex-1" title={r.drip == null ? "No drip figure" : `${int(r.drip)} drip emails delivered`} style={{ height: r.drip == null ? 2 : Math.max(2, (r.drip / max) * 28), background: r.drip == null ? T.border : T.amber, opacity: 0.7, borderRadius: 2 }} />
        ))}
      </div>
    </div>
  );
}

function DailyBars({ detail }: { detail: SendDetail }) {
  const dly = detail.daily!;
  const max = dly.bars.reduce((a, b) => Math.max(a, b.rate), 0) * 1.15 || 1;
  return (
    <>
      <div className="flex gap-1.5 items-end" style={{ height: 150, borderBottom: `1px solid ${T.faint}` }} role="img" aria-label="Return rate each school day before and after the send">
        {dly.bars.map((b, i) => (
          <div key={b.date} className="flex-1 flex flex-col justify-end" style={{ height: 150, borderLeft: b.after && !dly.bars[i - 1]?.after ? `2px dashed ${T.ink}` : "none" }}>
            <span className="text-center" style={{ ...num, fontSize: 10, paddingBottom: 2 }}>{(b.rate * 100).toFixed(0)}%</span>
            <div style={{ height: (b.rate / max) * 130, background: b.after ? "#3FA06A" : T.vizMuted, borderRadius: "2px 2px 0 0" }} title={`${fmtShort(b.date)}: ${(b.rate * 100).toFixed(1)}%`} />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {dly.bars.map((b) => (
          <span key={b.date} className="flex-1 text-center" style={{ fontFamily: T.fontUI, fontSize: 10, color: T.muted }}>
            {short(b.date)}
          </span>
        ))}
      </div>
      <span style={{ fontSize: 13, color: T.muted }}>
        {dly.boards === "targeted" ? "The chosen boards only. " : "Every board, weighted by classroom teachers. "}As CST reports it (1-day return rate).
      </span>
    </>
  );
}

function BoardsBars({ detail }: { detail: SendDetail }) {
  const b = detail.boards!;
  const max = Math.max(Math.abs(b.targeted.growth), Math.abs(b.rest.growth)) || 1;
  const pts = (x: number) => `${x >= 0 ? "+" : "−"}${(Math.abs(x) * 100).toFixed(1)}%`;
  const rows = [
    { label: `${b.targeted.n} board${b.targeted.n === 1 ? "" : "s"} it went to`, v: b.targeted.growth, c: T.up },
    { label: "All other boards", v: b.rest.growth, c: T.vizMuted },
  ];
  return (
    <div className="flex flex-col gap-3 pt-1.5">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col gap-1">
          <div className="flex justify-between" style={{ fontSize: 15 }}>
            <span>{r.label}</span>
            <span style={{ fontFamily: T.fontUI, fontWeight: 700 }}>{pts(r.v)}</span>
          </div>
          <div style={{ height: 22, background: T.track, borderRadius: 3 }}>
            <div style={{ height: 22, borderRadius: 3, background: r.c, width: `${(Math.max(0, r.v) / max) * 100}%` }} />
          </div>
        </div>
      ))}
      <span style={{ fontSize: 14, color: T.soft }}>
        Ministry snapshots of {fmtShort(b.from)} and {fmtShort(b.to)}.
        {b.excluded.length > 0 && ` Switched on in between, so left out: ${b.excluded.join(", ")}.`}
        {b.unmatched.length > 0 && ` Not in the Ministry report: ${b.unmatched.join(", ")}.`}
      </span>
    </div>
  );
}

function CourseBars({ detail }: { detail: SendDetail }) {
  const c = detail.course!;
  const max = Math.max(c.expected, ...c.bars.map((b) => b.value)) * 1.15 || 1;
  return (
    <>
      <div className="flex gap-2 items-end" style={{ height: 150, borderBottom: `1px solid ${T.faint}` }} role="img" aria-label="Teachers opening the featured course for the first time each week">
        {c.bars.map((b) => (
          <div key={b.date} className="flex-1 flex flex-col justify-end relative" style={{ height: 150 }}>
            <span className="text-center" style={{ ...num, fontSize: 11, fontWeight: 600, paddingBottom: 2 }}>{int(b.value)}</span>
            <div style={{ height: (Math.max(0, b.value) / max) * 130, background: b.isSend ? T.blue : T.vizMuted, borderRadius: "2px 2px 0 0" }} />
            {b.isSend && <div className="absolute" style={{ left: -4, right: -4, bottom: (c.expected / max) * 130, borderTop: `2px dashed ${T.ink}` }} />}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        {c.bars.map((b) => (
          <span key={b.date} className="flex-1 text-center" style={{ fontFamily: T.fontUI, fontSize: 10, color: T.muted, fontWeight: b.isSend ? 700 : 400 }}>
            {b.isSend ? "After send" : short(b.date)}
          </span>
        ))}
      </div>
    </>
  );
}

function EmailFunnel({ detail }: { detail: SendDetail }) {
  const e = detail.email;
  const yes = detail.send.tool === "Yesware";
  const pct1 = (x: number | null) => (x == null ? "—" : `${(x * 100).toFixed(1)}%`);
  const groups = detail.send.extra["Groups combined"];
  const rows = [
    { label: "Delivered", v: e.delivered == null ? "—" : int(e.delivered), w: e.delivered ? 1 : 0 },
    { label: "Opened", v: e.openRate == null ? "—" : `${Math.round(e.openRate * 100)}%`, w: e.openRate ?? 0 },
    e.clickBasis === "registrations"
      ? { label: "CTR (registered)", v: `${int(e.registrations)} · ${pct1(e.clickRate)}`, w: e.clickRate ?? 0 }
      : yes && !e.clicksTracked
      ? { label: "Clicked", v: "Not tracked", w: 0 }
      : { label: "Clicked", v: pct1(e.clickRate), w: e.clickRate ?? 0 },
    ...(e.ctor != null ? [{ label: "Click-to-open", v: pct1(e.ctor), w: e.ctor }] : []),
    ...(yes ? [{ label: "Replied", v: pct1(e.replyRate), w: e.replyRate ?? 0 }] : []),
    ...(e.registrations != null && e.clickBasis !== "registrations"
      ? [{ label: "Registered", v: `${int(e.registrations)} · ${pct1(e.regRate)}`, w: e.regRate ?? 0 }]
      : []),
  ];
  return (
    <div className="flex flex-col gap-2 pt-1">
      <span style={{ fontSize: 17, fontWeight: 600, color: T.ink }}>The email itself</span>
      {rows.map((r) => (
        <div key={r.label} className="grid items-center gap-3" style={{ gridTemplateColumns: "110px minmax(0, 1fr) 120px" }}>
          <span style={{ fontSize: 15, color: T.soft }}>{r.label}</span>
          <div style={{ height: 16, background: T.track, borderRadius: 3 }}>
            <div style={{ height: 16, background: T.amber, borderRadius: 3, width: `${Math.min(1, r.w) * 100}%` }} />
          </div>
          <span className="text-right" style={{ ...num, fontSize: 13, fontWeight: 600 }}>{r.v}</span>
        </div>
      ))}
      <span style={{ fontSize: 13, color: T.muted, lineHeight: 1.5 }}>
        {e.peerOpenRate != null ? `Earlier ${detail.send.tool} sends opened at ${Math.round(e.peerOpenRate * 100)}% (median of ${e.peers}). ` : ""}
        {detail.send.tool === "Pardot"
          ? "Opened is unique opens ÷ delivered. Clicked is total clicks ÷ delivered (total CTR); click-to-open is total clicks ÷ total opens. "
          : ""}
        {groups ? `Sent to the teacher list in parts (${groups}); the figures are the parts added together. ` : ""}
        {yes ? "Yesware gives rates; counts are rate × delivered. " : ""}
        {e.clickBasis === "registrations"
          ? "CTR is registrations for the session the email pointed to ÷ delivered (Yesware often doesn't track clicks)."
          : ""}
        {e.registrations != null && e.clickBasis !== "registrations" ? "Registered is sign-ups for the session the email pointed to." : ""}
      </span>
    </div>
  );
}

function EverySend({ rows }: { rows: SendRow[] }) {
  const scale = rows.reduce((a, r) => Math.max(a, Math.abs(r.verdict.exp?.liftTeachers ?? 0)), 0) || 1;
  return (
    <Section title="Every send this year" sub="Blue: more teachers than the weeks before suggested. Orange: fewer. Grey: no verdict, with the reason.">
      {rows.length === 0 ? (
        <p style={{ margin: 0, color: T.soft }}>No sends yet.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="phia-table w-full" style={{ minWidth: 1040 }}>
            <thead>
              <tr>
                <th>Send</th>
                <th>Sent to</th>
                <th style={{ textAlign: "right" }}>Delivered</th>
                <th style={{ textAlign: "right" }}>Opened</th>
                <th style={{ textAlign: "right" }} title="Pardot: total clicks ÷ delivered. Yesware: registrations ÷ delivered.">CTR</th>
                <th style={{ textAlign: "right" }} title="Total clicks ÷ total opens">Click-to-open</th>
                <th style={{ textAlign: "right" }} title="Sign-ups for the session the email pointed to">Registered</th>
                <th style={{ width: 220 }}>Teachers active vs expected</th>
                <th>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const v = r.verdict;
                const judged = v.kind === "above" || v.kind === "below" || v.kind === "flat";
                const lift = judged ? v.exp?.liftTeachers ?? null : null;
                return (
                  <tr key={r.send.id}>
                    <td>
                      <Link to={`/campaigns/${encodeURIComponent(r.send.id)}`} style={{ fontWeight: 600 }}>
                        {r.send.name}
                      </Link>
                      <div style={{ fontSize: 13, color: T.muted }}>
                        {r.send.date ? fmtShort(r.send.date) : "No date"} · {r.send.tool} · {REGION_LABEL[regionOf(r.send)]}
                        {r.send.from === "hand" ? " · By hand" : ""}
                      </div>
                    </td>
                    <td style={{ fontSize: 14 }}>{r.send.audience ? AUDIENCE_LABEL[r.send.audience] : "—"}</td>
                    <td style={{ ...num, textAlign: "right" }}>{int(r.send.delivered)}</td>
                    <td style={{ ...num, textAlign: "right" }}>{r.openRate == null ? "—" : `${Math.round(r.openRate * 100)}%`}</td>
                    <td style={{ ...num, textAlign: "right" }}>
                      {r.clickRate != null ? `${(r.clickRate * 100).toFixed(1)}%` : r.send.tool === "Yesware" ? <span style={{ color: T.muted }}>Not tracked</span> : "—"}
                    </td>
                    <td style={{ ...num, textAlign: "right" }}>{r.ctor == null ? "—" : `${(r.ctor * 100).toFixed(1)}%`}</td>
                    <td style={{ ...num, textAlign: "right" }}>
                      {r.registrations == null ? "—" : int(r.registrations)}
                      {r.regRate != null && <div style={{ fontSize: 12, color: T.muted }}>{`${(r.regRate * 100).toFixed(1)}%`}</div>}
                    </td>
                    <td>
                      <DivergingBar value={lift} scale={scale} text={lift == null ? "—" : signed(lift)} muted={!judged} height={14} />
                    </td>
                    <td>
                      <VerdictTag kind={v.kind} label={v.label} />
                      {!judged && v.kind !== "not-teachers" && v.flags.length > 0 && (
                        <div style={{ fontSize: 13, color: T.caution, fontWeight: 600, marginTop: 2 }}>{v.flags.join(", ")}</div>
                      )}
                      {v.shared.length > 0 && <div style={{ fontSize: 13, color: T.muted, marginTop: 2 }}>Shared with {v.shared.join(", ")}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

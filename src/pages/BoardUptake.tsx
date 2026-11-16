/* ===========================================================================
   /pages — BOARD UPTAKE
   The province's weekly report, board by board: how far uptake has got,
   where it moved in the selected dates, and which weeks were boards being
   switched on rather than teachers choosing Edwin.

   Every figure in the report is a running total for the school year, so the
   weekly view is a difference between snapshots and there is no weekly
   activity anywhere on this page. A PMM operating view, never a leadership
   headline: it is shown in the Product Marketing view only.
=========================================================================== */
import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { T, num, eyebrow } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { int } from "../analytics/format";
import {
  anomalies,
  boardLines,
  boardReport,
  onboardEvents,
  provinceChange,
  provinceWeeks,
  resourceLines,
  snapshotRange,
  weekRows,
  type BoardLine,
} from "../analytics/boards";
import { useFilters } from "../state/filterStore";
import { Card, Chip, Select, fieldStyle } from "../components/primitives";
import { EmptyState } from "../components/states";
import { InfoTip } from "../components/InfoTip";

const share = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const signed = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : ""}${int(v)}`);

type SortKey = "name" | "loggedIn" | "active" | "activeOfLoggedIn" | "loggedInChange" | "activeChange";

const COLUMNS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: "name", label: "Board" },
  { key: "loggedIn", label: "Teachers logged in", right: true },
  { key: "active", label: "Active teachers", right: true },
  { key: "activeOfLoggedIn", label: "Active of logged in", right: true },
  { key: "loggedInChange", label: "Logged in, change", right: true },
  { key: "activeChange", label: "Active, change", right: true },
];

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <div style={eyebrow}>{label}</div>
      <div className="mt-1 text-2xl font-bold" style={{ ...num, color: T.ink }}>
        {value}
      </div>
      {sub && (
        <div className="text-xs" style={{ color: T.muted }}>
          {sub}
        </div>
      )}
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function WeekTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  const line = (name: string, v: number | null, color: string) => (
    <div className="flex justify-between gap-4" style={num}>
      <span style={{ color: T.soft }}>{name}</span>
      <b style={{ color }}>{v == null ? "—" : int(v)}</b>
    </div>
  );
  return (
    <div
      className="rounded-lg p-3 text-xs"
      style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.shadowMd, minWidth: 230 }}
    >
      <div className="font-bold mb-2" style={{ color: T.ink }}>
        Week ending {fmtShort(label)}
      </div>
      {line("New logins", r.newLoggedIn, T.logins)}
      {r.fromOnboarding > 0 && line("· from boards switched on", r.fromOnboarding, T.caution)}
      {line("Newly active", r.newActive, T.blue)}
      {r.boards && (
        <div className="mt-2 pt-2" style={{ borderTop: `1px solid ${T.border}`, color: T.caution }}>
          Switched on: {r.boards}
        </div>
      )}
    </div>
  );
}

export default function BoardUptake() {
  const { view, from, to, schoolYear } = useFilters();
  const report = boardReport();
  const [system, setSystem] = useState("All");
  const [language, setLanguage] = useState("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "loggedIn", desc: true });

  const model = useMemo(() => {
    if (!report) return null;
    const range = snapshotRange(report, from, to);
    if (!range) return { range: null } as const;
    const events = onboardEvents(report);
    return {
      range,
      now: provinceWeeks(report)[range.end],
      change: provinceChange(report, range.base, range.end),
      chart: weekRows(report, range.base, range.end),
      events: events.filter((e) => e.date > report.dates[range.base] && e.date <= report.dates[range.end]),
      lines: boardLines(report, range.base, range.end),
      resources: resourceLines(report, range.base, range.end),
      notes: anomalies(report),
    };
  }, [report, from, to]);

  if (view !== "Product Marketing") {
    return (
      <EmptyState title="Board uptake is a Product Marketing view">
        Board-level figures are an operating view, not a leadership headline. Switch to the Product
        Marketing view at the top to see them.
      </EmptyState>
    );
  }
  if (!report || !model) {
    return (
      <EmptyState title="No board data in this source">
        Board uptake comes from the province's weekly report (Edwin Weekly Data Update for EDU), from
        2026/27. Load it on Data Import, or choose 2026/27 on Live once it is published.
      </EmptyState>
    );
  }
  if (!model.range) {
    return (
      <EmptyState title={`No report week in these dates`}>
        The weekly report for {schoolYear} starts {fmtShort(report.dates[0])}. Widen the dates to include it.
      </EmptyState>
    );
  }

  const { now, range } = model;
  const baseDate = report.dates[range.base];
  const endDate = report.dates[range.end];
  const sameWeek = range.base === range.end;
  // Bar widths only: a picture of the shares above, not a reported figure.

  const systems = ["All", ...new Set(model.lines.map((l) => l.system).filter(Boolean))];
  const languages = ["All", ...new Set(model.lines.map((l) => l.language).filter(Boolean))];
  const rows = model.lines
    .filter((l) => system === "All" || l.system === system)
    .filter((l) => language === "All" || l.language === language)
    .filter((l) => !q || l.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      const k = sort.key;
      const av = a[k] as BoardLine[SortKey];
      const bv = b[k] as BoardLine[SortKey];
      const cmp =
        typeof av === "string" || typeof bv === "string"
          ? String(av).localeCompare(String(bv))
          : (av ?? -Infinity) - (bv ?? -Infinity);
      return sort.desc ? -cmp : cmp;
    });

  const funnel: [string, number | null, string, number | null][] = [
    ["Licensed teachers", now.licensed, T.navy, null],
    ["Logged in this school year", now.loggedIn, T.logins, now.loggedInShare],
    ["Active this school year", now.active, T.blue, now.activeShare],
  ];
  const top = Math.max(1, now.licensed ?? 0);

  const levels = [...new Set(model.resources.map((r) => r.level))];

  return (
    <div className="flex flex-col gap-6">
      {/* Province */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
              Province · as of {fmtShort(endDate)}
            </h2>
            <p className="mt-1 text-sm" style={{ color: T.muted }}>
              Running totals for the school year, from the User Adoption tab.
            </p>
          </div>
          <Chip tone="muted">PMM only</Chip>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          {funnel.map(([label, v, color, s]) => (
            <div key={label} className="flex items-center gap-3">
              <span className="text-sm shrink-0" style={{ width: 200, color: T.ink }}>
                {label}
              </span>
              <div className="flex-1 rounded-full overflow-hidden" style={{ height: 22, background: T.subtle }}>
                <div
                  className="h-full rounded-full flex items-center justify-end pr-2.5"
                  style={{ width: `${Math.max(4, ((v ?? 0) / top) * 100)}%`, background: color }}
                >
                  <span className="text-xs font-bold" style={{ color: T.surface, ...num }}>
                    {int(v)}
                  </span>
                </div>
              </div>
              <span className="text-xs shrink-0 text-right" style={{ width: 70, color: T.muted, ...num }}>
                {s == null ? "" : share(s)}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))" }}>
          <Stat
            label="Logged in, change"
            value={signed(model.change.loggedIn)}
            sub={sameWeek ? "Choose dates spanning two report weeks" : `Since ${fmtShort(baseDate)}`}
          />
          <Stat
            label="Active, change"
            value={signed(model.change.active)}
            sub={sameWeek ? undefined : `Since ${fmtShort(baseDate)}`}
          />
          <Stat
            label="Boards switched on"
            value={String(model.events.length)}
            sub={model.events.length ? model.events.map((e) => e.board).join(", ") : "None in these dates"}
          />
        </div>
      </Card>

      {/* Weekly movement */}
      <Card className="p-6">
        <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
          Each week
        </h2>
        <p className="mt-1 text-sm" style={{ color: T.muted }}>
          Teachers logging in, and teachers active, for the first time this school year — the difference
          between one week's running total and the last. The amber part of a bar is boards being switched
          on that week.
        </p>
        <div className="mt-4" style={{ width: "100%", height: 260 }}>
          <ResponsiveContainer>
            <ComposedChart data={model.chart} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
              <CartesianGrid stroke={T.border} vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(d: string) => fmtShort(d)}
                tick={{ fontSize: 11, fill: T.muted }}
                axisLine={{ stroke: T.border }}
                tickLine={false}
              />
              <YAxis tick={{ fontSize: 11, fill: T.muted }} axisLine={false} tickLine={false} width={44} />
              <Tooltip content={<WeekTooltip />} />
              <Bar dataKey="other" stackId="l" fill={T.logins} isAnimationActive={false} name="New logins" />
              <Bar
                dataKey="fromOnboarding"
                stackId="l"
                fill={T.caution}
                isAnimationActive={false}
                name="From boards switched on"
              />
              <Line
                type="monotone"
                dataKey="newActive"
                stroke={T.blue}
                strokeWidth={2.5}
                dot={{ r: 3 }}
                isAnimationActive={false}
                connectNulls={false}
                name="Newly active"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm" style={{ color: T.soft }}>
          {[
            ["New logins", T.logins],
            ["From boards switched on", T.caution],
            ["Newly active", T.blue],
          ].map(([l, c]) => (
            <span key={l} className="flex items-center gap-2">
              <span style={{ width: 12, height: 12, borderRadius: 2, background: c, display: "inline-block" }} />
              {l}
            </span>
          ))}
        </div>
        {model.chart.length > 0 && model.chart[0].newLoggedIn == null && (
          <p className="mt-2 text-xs" style={{ color: T.muted }}>
            The report's first week ({fmtShort(report.dates[0])}) has no bar: its counts were already under
            way, so there is no earlier week to take them from.
          </p>
        )}
      </Card>

      {/* Boards */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
            Boards
          </h2>
          <InfoTip
            label="Boards"
            info={{
              definition: "Each board's teachers who have logged in, and who have been active, so far this school year.",
              calculation: `Latest report week on or before the end of the selected dates (${fmtShort(endDate)}), and the change since ${fmtShort(baseDate)}. Active of logged in = active teachers ÷ teachers who logged in.`,
              limitation:
                "There is no per-board share of licensed teachers: the board tab's teacher accounts total far more than the province's licensed teachers, so they cannot be the denominator.",
            }}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Select label="System" value={system} options={systems} onChange={setSystem} />
          <Select label="Language" value={language} options={languages} onChange={setLanguage} />
          <label className="flex flex-col gap-1">
            <span style={eyebrow}>Find</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Board name"
              className="px-2 text-sm"
              style={{ ...fieldStyle, height: 34, minWidth: 180 }}
            />
          </label>
          <span className="text-xs pb-2" style={{ color: T.muted }}>
            {rows.length} of {model.lines.length} boards
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="phia-table w-full">
            <thead>
              <tr style={{ color: T.muted }}>
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    className={`pb-2 px-3 font-bold ${c.right ? "text-right" : "text-left"}`}
                    style={{ cursor: "pointer", whiteSpace: "nowrap" }}
                    aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}
                    onClick={() =>
                      setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== "name" }))
                    }
                  >
                    {c.label}
                    {sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} style={{ color: r.notStarted ? T.muted : T.ink }}>
                  <td className="py-2 px-3 text-sm">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-xs flex flex-wrap items-center gap-1.5" style={{ color: T.muted }}>
                      {r.classification}
                      {r.onboardedInRange && <Chip tone="warn">Switched on in these dates</Chip>}
                      {r.notStarted && <Chip tone="muted">No logins yet</Chip>}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-sm text-right" style={num}>
                    {int(r.loggedIn)}
                  </td>
                  <td className="py-2 px-3 text-sm text-right" style={num}>
                    {int(r.active)}
                  </td>
                  <td className="py-2 px-3 text-sm text-right" style={num}>
                    {share(r.activeOfLoggedIn)}
                  </td>
                  <td className="py-2 px-3 text-sm text-right" style={num}>
                    {signed(r.loggedInChange)}
                  </td>
                  <td className="py-2 px-3 text-sm text-right" style={num}>
                    {signed(r.activeChange)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs" style={{ color: T.muted, lineHeight: 1.6 }}>
          A board switched on in these dates gains most of its logins from arriving, so its change is not
          comparable with a board that was already on.
        </p>
      </Card>

      {/* Resources */}
      {model.resources.length > 0 && (
        <Card className="p-6">
          <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
            Resource use by course
          </h2>
          <p className="mt-1 text-sm" style={{ color: T.muted }}>
            Teachers who have opened a resource for each course so far this school year. One teacher
            can count under several courses, so the courses do not add up to the level's total.
          </p>
          <div className="mt-4 grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
            {levels.map((level) => (
              <table key={level} className="phia-table w-full">
                <thead>
                  <tr style={{ color: T.muted }}>
                    <th className="pb-2 text-left font-bold">{level}</th>
                    <th className="pb-2 px-3 text-right font-bold">Teachers</th>
                    <th className="pb-2 pl-3 text-right font-bold">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {model.resources
                    .filter((r) => r.level === level)
                    .map((r) => (
                      <tr key={r.course} style={{ color: r.value == null ? T.muted : T.ink }}>
                        <td className="py-1.5 text-sm" style={{ fontWeight: r.total ? 700 : 400 }}>
                          {r.course}
                        </td>
                        {r.value == null ? (
                          <td colSpan={2} className="py-1.5 text-xs text-right" style={{ color: T.muted }}>
                            {r.note ?? "Not reported"}
                          </td>
                        ) : (
                          <>
                            <td className="py-1.5 px-3 text-sm text-right" style={{ ...num, fontWeight: r.total ? 700 : 400 }}>
                              {int(r.value)}
                            </td>
                            <td className="py-1.5 pl-3 text-sm text-right" style={num}>
                              {signed(r.change)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            ))}
          </div>
        </Card>
      )}

      {/* Data notes */}
      {model.notes.length > 0 && (
        <Card className="p-6" style={{ background: T.bg }}>
          <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
            About these figures
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {model.notes.map((n, i) => (
              <li
                key={i}
                className="text-sm"
                style={{
                  color: T.soft,
                  lineHeight: 1.55,
                  borderLeft: `3px solid ${n.severity === "warning" ? T.caution : T.border}`,
                  paddingLeft: 10,
                }}
              >
                {n.date && <b style={{ color: T.ink }}>{fmtShort(n.date)} · </b>}
                {n.message}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs" style={{ color: T.muted }}>
            Shown as reported. Figures that cannot be right are flagged here rather than corrected.
          </p>
        </Card>
      )}
    </div>
  );
}

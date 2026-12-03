/* ===========================================================================
   /pages — BOARDS (v0.6.0)
   Where should the next send aim? The newest Power BI board file of a
   region, measured against classroom teachers (Ontario) or licensed
   teachers, with CST's return rate joined in. Every figure comes from
   analytics/reach.ts.
=========================================================================== */
import { useMemo, useState } from "react";
import { T, num } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { int } from "../analytics/format";
import { REGION_LABEL, weeklySource } from "../analytics/impact";
import { PBI, CST } from "../analytics/importChecks";
import { boardsView, canUseClassroom, regionsWithBoards, sortBoardRows, TOP_BOARDS, type BoardRowView, type BoardSortKey, type HistBin, type ReachBase } from "../analytics/reach";
import { RegionSwitch, useRegion } from "../components/RegionSwitch";
import { Legend, NoWeeklyData, Section, SourceChip } from "../components/impactParts";
import { Card } from "../components/primitives";

const BASE_KEY = "edwin-pmm.boards-base.v1";
const pctOf = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

const HIST_COLOR: Record<HistBin["tone"], string> = {
  low: T.downBar,
  midLow: T.amber,
  midHigh: T.vizLight,
  high: T.vizMid,
  over: T.up,
};

function readBase(): ReachBase {
  try {
    return localStorage.getItem(BASE_KEY) === "licensed" ? "licensed" : "classroom";
  } catch {
    return "classroom";
  }
}

export default function Boards() {
  const data = weeklySource();
  const available = useMemo(() => regionsWithBoards(data), [data]);
  const [region, setRegion] = useRegion(available);
  const [wanted, setWanted] = useState<ReachBase>(readBase);
  const v = useMemo(() => boardsView(region, wanted, data), [region, wanted, data]);
  if (!data || !available.length || !v) return <NoWeeklyData page="The Boards page" />;
  const pickBase = (b: ReachBase) => {
    setWanted(b);
    try {
      localStorage.setItem(BASE_KEY, b);
    } catch {
      /* remembered for this visit only */
    }
  };
  const classroomOk = canUseClassroom(region);

  return (
    <div className="flex flex-col gap-6">
      {/* The region switch on its own line and the chips always on the line below, so neither moves when a region shows fewer chips. */}
      <div className="flex flex-col gap-3 items-start">
        <RegionSwitch value={region} available={available} onChange={setRegion} />
        <div className="flex flex-wrap gap-3 items-center">
          <span style={{ fontFamily: T.fontUI, fontSize: 13, color: T.soft }}>Compare logged-in teachers with</span>
          <div role="tablist" aria-label="Compare against" className="flex rounded-md p-0.5" style={{ background: T.subtle, border: `1px solid ${T.border}` }}>
            {(
              [
                ["licensed", "Licensed teachers"],
                ["classroom", "Classroom teachers"],
              ] as const
            ).map(([b, label]) => {
              const on = v.base === b;
              const disabled = b === "classroom" && !classroomOk;
              return (
                <button
                  key={b}
                  role="tab"
                  aria-selected={on}
                  disabled={disabled}
                  title={disabled ? "Classroom-teacher counts exist for Ontario's boards only" : undefined}
                  onClick={() => pickBase(b)}
                  className="rounded-md px-3 py-1.5 text-sm font-bold"
                  style={{
                    minHeight: 36,
                    background: on ? T.surface : "transparent",
                    color: disabled ? T.faint : on ? T.blue : T.muted,
                    boxShadow: on ? T.shadowXs : "none",
                    cursor: disabled ? "not-allowed" : "pointer",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <span className="rounded-md" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft, padding: "6px 10px", background: T.subtle }}>
            Board file: {v.asOf ? fmtShort(v.asOf) : "not loaded"}
          </span>
        </div>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))" }}>
        {v.tiles.map((t) => (
          <Card key={t.label} className="p-5 flex flex-col gap-1.5">
            <span style={{ ...num, fontSize: 30, fontWeight: 700, color: T.ink }}>{t.value}</span>
            <span style={{ fontSize: 15, color: T.soft, lineHeight: 1.35 }}>{t.label}</span>
          </Card>
        ))}
      </div>

      <Section
        title="Where the teachers who haven't started are"
        sub={
          v.base === "licensed"
            ? `Licensed teachers who have never logged in, for the ${TOP_BOARDS} ${region === "ontario" ? "boards" : "boards or accounts"} with the most.`
            : `Classroom teachers minus logged-in teachers, for the ${TOP_BOARDS} boards furthest short. Licences can outnumber classroom teachers, so some boards show none.`
        }
        right={<SourceChip source={PBI} />}
      >
        <GapBars rows={v.top} />
        <Legend
          items={[
            { label: "Logged in", color: T.up },
            { label: "Not yet logged in (number on the right)", color: T.vizPale },
          ]}
        />
      </Section>

      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))" }}>
        <Section
          title="How far along each board is"
          sub={`Number of ${region === "ontario" ? "boards" : "boards and accounts"} by the share of their ${v.base === "classroom" ? "classroom" : "licensed"} teachers who have logged in.`}
        >
          <Histogram bins={v.hist} />
        </Section>
        <Section title="Worth knowing">
          {v.notes.map((n) => (
            <div key={n.title} className="flex flex-col gap-1 rounded-lg" style={{ padding: "14px 16px", background: T.bg, border: `1px solid ${T.border}` }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: T.ink }}>{n.title}</span>
              <span style={{ fontSize: 15, color: T.soft, lineHeight: 1.45 }}>{n.body}</span>
            </div>
          ))}
          {v.cstUnmatched.length > 0 && (
            <p style={{ margin: 0, fontSize: 14, color: T.muted }}>
              Not matched to a Power BI board: {v.cstUnmatched.join(", ")}.
            </p>
          )}
        </Section>
      </div>

      <BoardTable rows={v.rows} region={region} base={v.base} showCst={region !== "alberta"} stickiness={v.stickiness} />
    </div>
  );
}

function GapBars({ rows }: { rows: BoardRowView[] }) {
  if (!rows.length) return <p style={{ margin: 0, color: T.soft }}>Every board has logged in at least as many teachers as this base.</p>;
  const max = rows.reduce((a, r) => Math.max(a, r.base ?? 0, r.loggedIn ?? 0), 0) || 1;
  return (
    <div className="flex flex-col gap-2" role="img" aria-label={`Horizontal bars for the ${rows.length} boards with the most teachers not yet logged in`}>
      {rows.map((r) => {
        const whole = Math.max(r.base ?? 0, r.loggedIn ?? 0);
        return (
          <div key={r.name} className="grid items-center gap-3" style={{ gridTemplateColumns: "minmax(120px, 220px) minmax(0, 1fr) 90px" }}>
            <span title={r.name} style={{ fontSize: 15, fontWeight: 600, color: T.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {r.name}
            </span>
            <div className="flex overflow-hidden" style={{ height: 20, borderRadius: 3, width: `${(whole / max) * 100}%`, minWidth: 4 }}>
              <div style={{ background: T.up, width: `${whole ? Math.min(100, ((r.loggedIn ?? 0) / whole) * 100) : 0}%` }} />
              <div style={{ background: T.vizPale, flexGrow: 1 }} />
            </div>
            <span className="text-right" style={{ ...num, fontSize: 13, fontWeight: 600, color: T.ink }}>
              {int(r.gap)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Histogram({ bins }: { bins: HistBin[] }) {
  const H = 200;
  const max = bins.reduce((a, b) => Math.max(a, b.n), 0) || 1;
  return (
    <div>
      <div className="flex items-end gap-3" style={{ height: H + 22, borderBottom: `1px solid ${T.faint}` }} role="img" aria-label={`Histogram: ${bins.map((b) => `${b.label} ${b.n}`).join(", ")}`}>
        {bins.map((b) => (
          <div key={b.label} className="flex flex-col justify-end" style={{ flex: "1 1 0", height: H + 22 }}>
            <span className="text-center" style={{ ...num, fontSize: 13, fontWeight: 700, color: T.ink, paddingBottom: 4 }}>
              {b.n}
            </span>
            <div style={{ height: (b.n / max) * H, background: HIST_COLOR[b.tone], borderRadius: "3px 3px 0 0" }} />
          </div>
        ))}
      </div>
      <div className="flex gap-3 mt-1.5">
        {bins.map((b) => (
          <span key={b.label} className="text-center" style={{ flex: "1 1 0", fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Ken's tracker columns, in his order. Rates are fractions; DAU/MAU and WAU/MAU are ratios. */
const CST_RATES = ["back1", "back5", "back10", "back20", "reach"] as const;
const CST_RATIOS = ["dauMau", "wauMau"] as const;

function BoardTable({ rows, region, base, showCst, stickiness }: { rows: BoardRowView[]; region: string; base: ReachBase; showCst: boolean; stickiness: boolean }) {
  const [sort, setSort] = useState<{ key: BoardSortKey; desc: boolean }>({ key: "gap", desc: true });
  const sorted = useMemo(() => sortBoardRows(rows, sort.key, sort.desc), [rows, sort]);
  const ontario = region === "ontario";
  const cols: { key: BoardSortKey; label: string; align: "left" | "right"; width?: number }[] = [
    { key: "name", label: ontario ? "Board" : "Board or account", align: "left" },
    { key: "licensed", label: "Licensed", align: "right" },
    ...(ontario || region === "canada" ? [{ key: "classroom" as const, label: "Classroom teachers", align: "right" as const }] : []),
    { key: "loggedIn", label: "Logged in", align: "right" },
    { key: "share", label: `Logged in, share of ${base === "classroom" ? "classroom" : "licensed"}`, align: "left", width: 200 },
    { key: "gap", label: "Not yet", align: "right" },
  ];
  const cst: typeof cols = showCst
    ? [
        { key: "tier", label: "Tier", align: "left" },
        { key: "lead", label: "Success lead", align: "left" },
        { key: "back1", label: "1 day", align: "right" },
        { key: "back5", label: "5 days", align: "right" },
        { key: "back10", label: "10 days", align: "right" },
        { key: "back20", label: "20 days", align: "right" },
        { key: "reach", label: "Since Aug 1", align: "right" },
        ...(stickiness
          ? [
              { key: "dauMau" as const, label: "DAU/MAU", align: "right" as const },
              { key: "wauMau" as const, label: "WAU/MAU", align: "right" as const },
            ]
          : []),
      ]
    : [];
  const text = (key: BoardSortKey) => key === "name" || key === "lead" || key === "tier";
  const click = (key: BoardSortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: !text(key) }));
  const th = (c: (typeof cols)[number]) => (
    <th
      key={c.key}
      aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}
      style={{ textAlign: c.align, padding: "10px 8px", width: c.width, position: "sticky", top: 0, background: T.subtle, whiteSpace: "nowrap" }}
    >
      <button
        type="button"
        onClick={() => click(c.key)}
        style={{ font: "inherit", color: T.soft, fontWeight: 700, background: "none", border: "none", padding: 0, cursor: "pointer" }}
      >
        {c.label}
        {sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
  return (
    <Section
      title={ontario ? "All boards" : `All boards and accounts · ${REGION_LABEL[region as keyof typeof REGION_LABEL]}`}
      right={
        <>
          <SourceChip source={PBI} />
          {showCst && <SourceChip source={CST} />}
        </>
      }
    >
      <span style={{ fontFamily: T.fontUI, fontSize: 13, color: T.soft }}>
        {rows.length} rows. Click a column to sort; rows with no figure for it go last.
      </span>
      <div style={{ overflow: "auto", maxHeight: 520 }}>
        <table className="phia-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 15, minWidth: showCst ? (stickiness ? 1560 : 1400) : 820 }}>
          <thead>
            <tr style={{ fontFamily: T.fontUI, fontSize: 10, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}>
              <th colSpan={cols.length} style={{ textAlign: "center", padding: "6px 8px", background: T.pbiBg, color: T.pbiFg }}>
                Power BI · teachers
              </th>
              {showCst && (
                <th colSpan={cst.length} style={{ textAlign: "center", padding: "6px 8px", background: T.goodBg, color: T.cstFg }}>
                  Return rate tracker (CST) · Ontario boards
                </th>
              )}
            </tr>
            <tr style={{ fontFamily: T.fontUI, fontSize: 12 }}>{[...cols, ...cst].map(th)}</tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <tr key={`${r.name}:${i}`}style={{ borderBottom: `1px solid ${T.subtle}`, ...num, fontFamily: T.font }}>
                <td style={{ padding: "9px 8px", fontWeight: 600, color: T.ink }}>{r.name}</td>
                <td style={{ padding: "9px 8px", textAlign: "right" }}>{int(r.licensed)}</td>
                {(ontario || region === "canada") && <td style={{ padding: "9px 8px", textAlign: "right" }}>{r.classroom == null ? "—" : int(r.classroom)}</td>}
                <td style={{ padding: "9px 8px", textAlign: "right" }}>{int(r.loggedIn)}</td>
                <td style={{ padding: "9px 8px" }}>
                  <div className="flex items-center gap-2">
                    <div style={{ flex: "1 1 auto", height: 10, background: T.subtle, borderRadius: 2 }}>
                      <div style={{ height: 10, background: T.up, borderRadius: 2, width: `${Math.min(100, (r.share ?? 0) * 100)}%` }} />
                    </div>
                    <span style={{ fontFamily: T.fontUI, fontSize: 12, width: 44, textAlign: "right" }}>{pctOf(r.share)}</span>
                  </div>
                </td>
                <td style={{ padding: "9px 8px", textAlign: "right", fontWeight: 600, color: T.ink }}>{r.gap == null ? "—" : int(r.gap)}</td>
                {showCst && (
                  <>
                    <td style={{ padding: "9px 8px", color: T.soft }}>{r.tier ?? (r.ontario ? "—" : "")}</td>
                    <td style={{ padding: "9px 8px", color: T.soft, whiteSpace: "nowrap" }}>{r.lead ?? (r.ontario ? "—" : "")}</td>
                    {CST_RATES.map((key) => (
                      <td key={key} style={{ padding: "9px 8px", textAlign: "right", fontWeight: key === "back20" ? 600 : undefined, color: key === "back20" ? T.ink : undefined }}>
                        {r.ontario ? pctOf(r[key]) : ""}
                      </td>
                    ))}
                    {stickiness &&
                      CST_RATIOS.map((key) => (
                        <td key={key} style={{ padding: "9px 8px", textAlign: "right" }}>
                          {r.ontario ? (r[key] == null ? "—" : r[key]!.toFixed(2)) : ""}
                        </td>
                      ))}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

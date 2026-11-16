/* ===========================================================================
   /pages — SEGMENTS (§06, PMM operating view)
   Segment comparison table across a chosen dimension (min-N gated) · "where is
   the opportunity" ranking · account/board operating view (data-gated, PMM-only,
   never a leadership headline).
=========================================================================== */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { src } from "../data/source";
import { MIN_N } from "../analytics/constants";
import { pct, pctAbs, int } from "../analytics/format";
import { cellFilter } from "../analytics/kpis";
import { Unavailable } from "../components/states";
import {
  DIMENSIONS,
  segmentRows,
  opportunityRanking,
  suppressedCount,
  MONTHLY_TARGET,
  type Dimension,
  type SegmentRow,
} from "../analytics/segments";
import { useFilters } from "../state/filterStore";
import { T, num, eyebrow } from "../theme/tokens";
import { Card, Chip } from "../components/primitives";

/** "rate" is a level (16.0%), "change" is a movement (+16.0%). Rendering a
    level with the signed formatter reads as an increase that never happened. */
type Kind = "rate" | "change" | "int";
const num2 = (v: number | null, kind: Kind): string =>
  v == null ? "—" : kind === "change" ? pct(v) : kind === "rate" ? pctAbs(v) : int(v);

/* A dash always carries its reason, so a suppressed cell never reads as a zero. */
const ASSOC_REASON: Record<NonNullable<SegmentRow["assocReason"]>, string> = {
  "no-campaigns": "No campaigns sent in the 30 days up to the end of the selected dates for this segment.",
  "none-cleared":
    "Campaigns ran, but none cleared their materiality, sample-size and activity-volume gates here.",
};

function Cellv({ row, k, kind }: { row: SegmentRow; k: keyof SegmentRow; kind: Kind }) {
  if (row.gated)
    return (
      <span
        style={{ color: T.muted }}
        title={`Fewer than ${MIN_N} provisioned teachers in this segment — too small to report reliably.`}
      >
        —
      </span>
    );
  const v = row[k] as number | null;
  if (v == null) {
    const why =
      k === "assoc" && row.assocReason
        ? ASSOC_REASON[row.assocReason]
        : "Not enough data in the current window to compute this.";
    return (
      <span style={{ color: T.muted }} title={why}>
        —
      </span>
    );
  }
  const color = k === "assoc" ? (v >= 0 ? T.good : T.warn) : T.ink;
  return <span style={{ ...num, color }}>{num2(v, kind)}</span>;
}

export default function Segments() {
  const { view, province, grade, subject, win } = useFilters();
  const isPMM = view === "Product Marketing";
  const baseIds = useMemo(() => cellFilter({ province, grade, subject }), [province, grade, subject]);
  const [dim, setDim] = useState<Dimension>("grade");

  const rows = useMemo(() => segmentRows(dim, baseIds, win), [dim, baseIds, win]);
  const suppressed = suppressedCount(rows);
  const opportunities = useMemo(() => opportunityRanking(baseIds), [baseIds]);
  const maxOpp = opportunities.length ? opportunities[0].size : 1;

  // Board figures arrive with the province's weekly report, from 2026/27,
  // and have a page of their own.
  const hasBoardData = !!src().boards;

  // With one cell every dimension tab shows the same row, and that row is the
  // platform total wearing a segment label. Saying so is more useful than
  // three identical tables, and stops the gate message blaming a sample-size
  // minimum for what is actually a missing breakdown.
  const d = src().dimensions;
  if (d.province.length <= 1 && d.grade.length <= 1 && d.subject.length <= 1) {
    return (
      <Card className="p-6">
        <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
          Segment comparison
        </h2>
        <div className="mt-3">
          <Unavailable
            title="This source has no segmentation"
            detail="Every figure in it is platform-wide, so there is nothing to compare province against province or grade against grade. A daily export split by province, grade and subject restores this page, the opportunity ranking, and campaign targeting — the campaign audiences are already recorded and will apply the moment the usage side is broken down."
          />
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Comparison table */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
            Segment comparison
          </h2>
          <div className="flex rounded-md p-0.5" style={{ background: T.subtle, border: `1px solid ${T.border}` }}>
            {DIMENSIONS.map((d) => (
              <button
                key={d.key}
                onClick={() => setDim(d.key)}
                className="rounded px-3 py-1.5 text-sm font-bold"
                style={{
                  background: dim === d.key ? T.surface : "transparent",
                  color: dim === d.key ? T.blue : T.muted,
                  boxShadow: dim === d.key ? T.shadowXs : "none",
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 mb-3 text-sm" style={{ color: T.muted }}>
          Weekly active, active rate, adoption, retention, and campaign-associated change per segment.
          Cells below {MIN_N} provisioned teachers are gated to an insufficient-data state.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table className="phia-table w-full" style={{ minWidth: 720 }}>
            <thead>
              <tr className="text-xs uppercase" style={eyebrow}>
                <th className="pb-2 text-left font-bold">Segment</th>
                <th className="pb-2 px-3 text-right font-bold">Provisioned</th>
                <th className="pb-2 px-3 text-right font-bold">WAU</th>
                <th className="pb-2 px-3 text-right font-bold">Active rate</th>
                <th className="pb-2 px-3 text-right font-bold">Adoption</th>
                <th className="pb-2 px-3 text-right font-bold">Retention</th>
                <th className="pb-2 pl-3 text-right font-bold">Assoc. change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} style={{ borderTop: `1px solid ${T.border}` }}>
                  <td className="py-3 pr-3">
                    <div className="text-sm font-semibold flex items-center gap-2" style={{ color: T.ink }}>
                      {r.key}
                      {r.gated && <Chip tone="muted">Insufficient data</Chip>}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-sm text-right" style={num}>
                    {int(r.seats)}
                  </td>
                  <td className="py-3 px-3 text-sm text-right">
                    <Cellv row={r} k="wau" kind="int" />
                  </td>
                  <td className="py-3 px-3 text-sm text-right">
                    <Cellv row={r} k="activeRate" kind="rate" />
                  </td>
                  <td className="py-3 px-3 text-sm text-right">
                    <Cellv row={r} k="adoptionRate" kind="rate" />
                  </td>
                  <td className="py-3 px-3 text-sm text-right">
                    <Cellv row={r} k="retention" kind="rate" />
                  </td>
                  <td className="py-3 pl-3 text-sm text-right">
                    <Cellv row={r} k="assoc" kind="change" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {suppressed > 0 && (
          <div className="mt-3 text-xs" style={{ color: T.muted }}>
            {suppressed} segment{suppressed === 1 ? "" : "s"} gated below the {MIN_N}-teacher minimum.
            Hover any dash to see why that figure is suppressed.
          </div>
        )}
      </Card>

      {/* Opportunity ranking */}
      <Card className="p-6">
        <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
          Where is the opportunity
        </h2>
        <p className="mt-1 mb-4 text-sm" style={{ color: T.muted }}>
          Province × grade cells ranked by teachers below the {pctAbs(MONTHLY_TARGET)} monthly-active
          target — the largest gaps, sized by population. Min-N gated.
        </p>
        {opportunities.length === 0 ? (
          <div className="py-4 text-sm" style={{ color: T.muted }}>
            No segment sits below target in the current filter.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {opportunities.map((o) => (
              <div key={o.key} className="flex items-center gap-3">
                <span className="text-sm shrink-0" style={{ width: 220, color: T.ink }}>
                  {o.key}
                </span>
                <div className="flex-1 rounded-full overflow-hidden" style={{ height: 22, background: T.subtle }}>
                  <div
                    className="h-full rounded-full flex items-center justify-end pr-2.5"
                    style={{ width: `${Math.max(4, (o.size / maxOpp) * 100)}%`, background: T.warn }}
                  >
                    <span className="text-xs font-bold" style={{ color: T.surface, ...num }}>
                      ~{int(o.size)}
                    </span>
                  </div>
                </div>
                <span className="text-xs shrink-0 text-right" style={{ width: 180, color: T.muted, ...num }}>
                  {pctAbs(o.activeRate)} active · {pctAbs(o.gapToTarget)} gap
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 text-xs" style={{ color: T.muted }}>
          Bar length ≈ number of teachers below target (gap × provisioned).
        </div>
      </Card>

      {/* Account / board operating view — data-gated, PMM only */}
      {isPMM && (
        <Card className="p-6" style={{ background: T.bg }}>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
              Account / board operating view
            </h2>
            <Chip tone="muted">PMM only</Chip>
          </div>
          {hasBoardData ? (
            <div className="mt-2 text-sm" style={{ color: T.soft, lineHeight: 1.6, maxWidth: 640 }}>
              This year's weekly report breaks uptake down by school board.{" "}
              <Link to="/boards" style={{ color: T.blue, fontWeight: 700 }}>
                Open Board Uptake
              </Link>
              .
            </div>
          ) : (
            <div className="mt-2 text-sm" style={{ color: T.soft, lineHeight: 1.6, maxWidth: 640 }}>
              Board-level data is not in this source. It comes with the province's weekly report from
              2026/27 — choose that year to see it. Account/board attribution depends on
              a reliable account dimension, which is partial today and in flux during the
              Salesforce-to-Admin-Console provisioning migration. This view unlocks once board coverage
              is verified — and remains a PMM operating view, never a leadership headline.
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

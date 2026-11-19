/* ===========================================================================
   /components — SHARED PIECES FOR OVERVIEW AND CAMPAIGNS (v0.6.0)
   Presentation only: source chips, verdict colours, the diverging bar and
   the empty state. Every number shown is computed in analytics/impact.ts.
=========================================================================== */
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { T, num } from "../theme/tokens";
import type { CheckResult, VerdictKind } from "../analytics/impact";
import { CST, MINISTRY, PBI, SENDS } from "../analytics/importChecks";
import type { SendTool } from "../data/schema";
import { Card } from "./primitives";
import { useDataSource } from "../state/dataStore";

const CHIP: Record<string, { fg: string; bg: string }> = {
  [PBI]: { fg: T.pbiFg, bg: T.pbiBg },
  [MINISTRY]: { fg: T.navy, bg: T.blue100 },
  [CST]: { fg: T.cstFg, bg: T.goodBg },
  [SENDS]: { fg: T.caution, bg: T.cautionBg },
};

export function SourceChip({ source, small }: { source: string; small?: boolean }) {
  const c = CHIP[source] ?? { fg: T.soft, bg: T.subtle };
  return (
    <span
      className="inline-block rounded-full font-semibold whitespace-nowrap"
      style={{ color: c.fg, background: c.bg, fontFamily: T.fontUI, fontSize: small ? 10 : 11, padding: small ? "2px 7px" : "3px 8px" }}
    >
      {source}
    </span>
  );
}

export const VERDICT_STYLE: Record<VerdictKind, { bg: string; tagBg: string; tagFg: string; fg: string }> = {
  above: { bg: T.blue100, tagBg: T.up, tagFg: T.surface, fg: T.up },
  below: { bg: T.downBg, tagBg: T.down, tagFg: T.surface, fg: T.down },
  flat: { bg: T.track, tagBg: "#E6E6E6", tagFg: T.ink, fg: T.soft },
  "cant-tell": { bg: T.cautionBg, tagBg: T.amber, tagFg: T.ink, fg: T.caution },
  "not-teachers": { bg: T.track, tagBg: "#E6E6E6", tagFg: T.ink, fg: T.muted },
};

export function VerdictTag({ kind, label }: { kind: VerdictKind; label: string }) {
  const s = VERDICT_STYLE[kind];
  return (
    <span
      className="inline-block rounded font-bold whitespace-nowrap"
      style={{ background: s.tagBg, color: s.tagFg, fontFamily: T.fontUI, fontSize: 12, padding: "4px 10px" }}
    >
      {label}
    </span>
  );
}

export const RESULT_STYLE: Record<"up" | "down" | "flat" | "na", { status: string; fg: string; bar: string }> = {
  up: { status: "Up", fg: T.up, bar: T.up },
  down: { status: "Down", fg: T.down, bar: T.downBar },
  flat: { status: "No change", fg: T.soft, bar: T.faint },
  na: { status: "Not checked", fg: T.muted, bar: "#E6E6E6" },
};
export const resultStyle = (ran: boolean, r: CheckResult) => RESULT_STYLE[ran && r ? r : "na"];

export const TOOL_CHIP: Record<SendTool, { fg: string; bg: string }> = {
  Pardot: { fg: T.caution, bg: T.cautionBg },
  Yesware: { fg: T.pbiFg, bg: T.pbiBg },
  "In-app": { fg: T.navy, bg: T.blue100 },
  Webinar: { fg: T.cstFg, bg: T.goodBg },
  Other: { fg: T.soft, bg: T.subtle },
};

/** A bar either side of a centre line: positive right in blue, negative
    left in orange. `scale` is the value a full half-width stands for. */
export function DivergingBar({
  value,
  scale,
  text,
  muted,
  height = 18,
}: {
  value: number | null;
  scale: number;
  text: string;
  muted?: boolean;
  height?: number;
}) {
  const w = value == null || !scale ? 0 : Math.min(100, (Math.abs(value) / scale) * 100);
  const pos = value != null && value >= 0;
  const fill = muted ? T.faint : pos ? T.up : T.downBar;
  const fg = muted || value == null ? T.muted : pos ? T.up : T.down;
  return (
    <div className="grid items-center relative" style={{ gridTemplateColumns: "1fr 1fr", height: height + 6 }}>
      <div className="absolute" style={{ left: "50%", top: -2, bottom: -2, borderLeft: `1px solid ${T.faint}` }} />
      <div className="flex justify-end items-center gap-1.5">
        {!pos && value != null && (
          <span style={{ ...num, fontSize: 12, fontWeight: 700, color: fg, whiteSpace: "nowrap" }}>{text}</span>
        )}
        <div style={{ height, width: pos ? 0 : `${w}%`, background: fill, borderRadius: "3px 0 0 3px" }} />
      </div>
      <div className="flex items-center gap-1.5">
        <div style={{ height, width: pos ? `${w}%` : 0, background: fill, borderRadius: "0 3px 3px 0" }} />
        {(pos || value == null) && (
          <span style={{ ...num, fontSize: 12, fontWeight: 700, color: fg, whiteSpace: "nowrap", paddingLeft: value == null ? 6 : 0 }}>{text}</span>
        )}
      </div>
    </div>
  );
}

export function Section({ title, sub, right, children, style }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  return (
    <Card className="p-5 sm:p-6 flex flex-col gap-4" style={style}>
      <div className="flex flex-wrap justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2" style={{ margin: 0, fontSize: 20, fontWeight: 700, color: T.ink }}>
            {title}
          </h2>
          {sub && (
            <p className="mt-1" style={{ margin: 0, fontSize: 15, color: T.soft }}>
              {sub}
            </p>
          )}
        </div>
        {right && <div className="flex flex-wrap gap-1.5 items-start">{right}</div>}
      </div>
      {children}
    </Card>
  );
}

export function Legend({ items }: { items: { label: string; color: string; chip?: string; fg?: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          {i.chip ? (
            <span className="rounded font-bold" style={{ padding: "1px 6px", background: i.color, color: i.fg ?? T.ink }}>
              {i.chip}
            </span>
          ) : (
            <span style={{ width: 12, height: 12, background: i.color, borderRadius: 2, display: "inline-block" }} />
          )}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Shown on Sample, and on Live or Preview before any weekly file is in. */
export function NoWeeklyData({ page }: { page: string }) {
  const mode = useDataSource((s) => s.mode);
  return (
    <Card className="p-6">
      <div className="text-lg font-bold" style={{ color: T.ink }}>
        {mode === "sample" ? "Switch to Live to see this" : "No weekly data yet"}
      </div>
      <p className="mt-1 text-base" style={{ color: T.soft, lineHeight: 1.6, maxWidth: 620, margin: "4px 0 0" }}>
        {page} reads the weekly Power BI, Ministry and campaign files.{" "}
        {mode === "sample" ? (
          "Sample data doesn't include them. Switch to Live to see them."
        ) : (
          <>
            Load this week's files on <Link to="/data">Data Import</Link> and publish, or preview them there.
          </>
        )}
      </p>
    </Card>
  );
}

/* ===========================================================================
   /components — DATA STATUS
   The dashboard always shows Live, or an unpublished Preview from /data in
   this tab. Sits in the sidebar footer, and in the mobile nav where the
   sidebar is hidden. During a Preview it says so and offers the way back.
=========================================================================== */
import { T } from "../theme/tokens";
import { fmtShort } from "../lib/dates";
import { useDataSource } from "../state/dataStore";

export function DataStatus({ compact = false }: { compact?: boolean }) {
  const { mode, live, toLive } = useDataSource();

  if (mode === "preview") {
    return (
      <div className={compact ? "flex items-center gap-2 shrink-0" : "flex flex-col gap-2"}>
        <span className="text-xs font-semibold whitespace-nowrap" style={{ color: T.caution, fontFamily: T.fontUI }}>
          Previewing unpublished import
        </span>
        <button
          onClick={() => void toLive()}
          className={`rounded-md ${compact ? "px-2.5 py-0.5" : "px-3 py-1"} text-xs font-bold whitespace-nowrap`}
          style={{ background: T.blue, color: T.surface, fontFamily: T.fontUI }}
        >
          Back to Live
        </button>
      </div>
    );
  }

  const published = live.status === "ready" && live.publishedAt ? ` · ${fmtShort(live.publishedAt.slice(0, 10))}` : "";
  return (
    <span className={`text-xs font-bold whitespace-nowrap ${compact ? "shrink-0" : ""}`} style={{ color: T.soft, fontFamily: T.fontUI }}>
      Live{published}
    </span>
  );
}

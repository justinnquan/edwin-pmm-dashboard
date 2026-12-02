/* ===========================================================================
   /components — REGION SWITCH (Overview)
   Ontario, Alberta or Canada: which Power BI export the Overview reads.
   Campaigns go to one of the three (Justin, 1 Dec 2026). A region with no
   files loaded is shown but can't be picked, and says why. The choice is
   remembered per browser, a convenience only.
=========================================================================== */
import { useState } from "react";
import { T } from "../theme/tokens";
import type { Region } from "../data/schema";
import { REGIONS, REGION_LABEL } from "../analytics/impact";

const KEY = "edwin-pmm.region.v1";

function read(): Region {
  try {
    const v = localStorage.getItem(KEY);
    return v === "alberta" || v === "canada" ? v : "ontario";
  } catch {
    return "ontario";
  }
}

/** The remembered region, falling back to Ontario when that one has no data. */
export function useRegion(available: Region[]): [Region, (r: Region) => void] {
  const [region, set] = useState<Region>(read);
  const pick = (r: Region) => {
    set(r);
    try {
      localStorage.setItem(KEY, r);
    } catch {
      /* remembered for this visit only */
    }
  };
  const shown = available.includes(region) ? region : available[0] ?? "ontario";
  return [shown, pick];
}

export function RegionSwitch({ value, available, onChange }: { value: Region; available: Region[]; onChange: (r: Region) => void }) {
  return (
    <div className="flex rounded-md p-0.5" role="tablist" aria-label="Region" style={{ background: T.subtle, border: `1px solid ${T.border}` }}>
      {REGIONS.map((r) => {
        const on = value === r;
        const has = available.includes(r);
        return (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={!has}
            title={has ? undefined : `No ${REGION_LABEL[r]} Power BI files loaded yet`}
            onClick={() => !on && onChange(r)}
            className="rounded px-3.5 py-1.5 text-sm font-bold"
            style={{
              background: on ? T.blue : "transparent",
              color: on ? T.surface : has ? T.soft : T.faint,
              boxShadow: on ? T.shadowXs : "none",
              fontFamily: T.fontUI,
              cursor: has ? "pointer" : "not-allowed",
              minHeight: 36,
            }}
          >
            {REGION_LABEL[r]}
          </button>
        );
      })}
    </div>
  );
}

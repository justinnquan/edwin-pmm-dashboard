/* ===========================================================================
   /data/file — SHARED CSV HELPERS for the v0.6.0 parsers
   Always PapaParse, never split(","): Power BI quotes values with commas in
   them ("English: First Nations, Métis, and Inuit Studies"), and Pardot
   quotes numbers with thousands separators ("12,345").
=========================================================================== */
import Papa from "papaparse";

export type Grid = string[][];

/** Every row as trimmed cells, BOM stripped, blank rows kept (layouts that
    are not tables use them as separators). */
export const gridOf = (text: string): Grid =>
  Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: false }).data.map((r) =>
    (r ?? []).map((c) => (c ?? "").trim())
  );

/** `"12,345"` → 12345, `"5.17%"` → 5.17. Blank, "n/a" and words → null. */
export function num(v: string | undefined): number | null {
  const s = (v ?? "").replace(/[,\s%]/g, "");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** A rate as a fraction: "45%" → 0.45, "0.45" → 0.45, "45" → 0.45. */
export function rate(v: string | undefined): number | null {
  const raw = (v ?? "").trim();
  const n = num(raw);
  if (n == null) return null;
  if (raw.includes("%") || n > 1) return n / 100;
  return n;
}

/** First line of text, BOM stripped. */
export const firstLine = (text: string): string => text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";

/** Header cells, lower-cased and trimmed, of the first row. */
export const headerOf = (text: string): string[] => (gridOf(firstLine(text))[0] ?? []).map((h) => h.toLowerCase());

/** A stable short hash for ids (FNV-1a), so the same export always gets the
    same id and an edit to it survives a re-import. */
export function hashId(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

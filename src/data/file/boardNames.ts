/* ===========================================================================
   /data/file — BOARD NAMES ACROSS SOURCES
   Power BI writes "Thunder Bay Catholic District School Board", the Ministry
   report and CST's tracker may write "Thunder Bay CDSB". Joining them needs
   one key per board.

   The key keeps the Catholic / public distinction on purpose. Stripping
   "catholic" and "cdsb" outright (as first proposed) would make "Toronto
   Catholic District School Board" and "Toronto District School Board" the
   same board. So the system words are stripped and a separate flag records
   whether the board is Catholic. French boards ("Conseil scolaire …") keep
   their names whole apart from case and punctuation.

   Anything the rules still miss goes in ALIASES, keyed by the normalised
   form of the stray spelling. Unmatched names are reported as findings on
   Data Import, never dropped silently.
=========================================================================== */

const CATHOLIC = /\b(catholic|cdsb|csb|cdsb\.?)\b/;

/** Stray spellings → the canonical name's key. Add to this when Data Import
    reports an unmatched board. */
export const ALIASES: Record<string, string> = {
  // "Peterborough Victoria Northumberland and Clarington CDSB" is often
  // shortened to PVNC.
  "pvnc|c": "peterborough victoria northumberland and clarington|c",
};

/** The join key for a board name. */
export function boardKey(name: string): string {
  let s = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[.'’,()]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (s.startsWith("conseil scolaire")) return s;
  const catholic = CATHOLIC.test(s) || /\bcatholic\b/.test(s);
  s = s
    .replace(/\bdistrict school board\b/g, " ")
    .replace(/\bschool board\b/g, " ")
    .replace(/\b(cdsb|dsb|csb|sb|catholic|public|board)\b/g, " ")
    .replace(/^(the|of)\b/g, " ")
    .replace(/\bof\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const key = `${s}|${catholic ? "c" : "p"}`;
  return ALIASES[key] ?? key;
}

/** Match each of `names` to one of `canonical` by key. Returns the mapping
    (name → canonical name) and the names left over. */
export function matchBoards(
  names: readonly string[],
  canonical: readonly string[]
): { map: Map<string, string>; unmatched: string[] } {
  const byKey = new Map<string, string>();
  for (const c of canonical) byKey.set(boardKey(c), c);
  const map = new Map<string, string>();
  const unmatched: string[] = [];
  for (const n of names) {
    const hit = byKey.get(boardKey(n));
    if (hit) map.set(n, hit);
    else unmatched.push(n);
  }
  return { map, unmatched };
}

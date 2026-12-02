/* ===========================================================================
   /data/file — CST'S RETURN-RATE TRACKER (Ken's)
   The tracker is a claude.ai artifact that cannot be fetched by the
   dashboard (a plain GET returns the page shell; the numbers load inside a
   sandboxed frame). So Data Import has an "Open tracker" button and takes
   the CSVs downloaded from it.

   The tracker's download (confirmed on the Dec 1 2026 pull) is three files:

     ontario-return-rate-history.csv   date, board, lead, tier, classrooms,
                                       accounts, ever, d1, d5, d10, d20, aug1
                                       — one row per board per school day.
                                       THE ONE TO LOAD.
     ontario-return-rate-boards.csv    the same columns without `date`: the
                                       history's newest day again. Recognised
                                       and set aside (`detectCstLatestCounts`),
                                       because its day isn't in the file and
                                       loading it would count that day twice.
     ontario-return-rate-windows.csv   the first day of each window. Not
                                       needed; recognised and set aside.

   In that layout d1–d20 and aug1 are COUNTS of teachers, not rates. They go
   to `n1`–`nAug1`; the rates are worked out in /analytics by the tracker's
   rule. The profile (Thriving, Cooling…) is not in the download and is not
   recomputed (Justin, 1 Dec 2026: leave it off).

   An older alias-matched layout with rates as percentages (Profile, 1D…,
   Since Aug 1, DAU/MAU) is still read into `d1`–`sinceAug1`.
=========================================================================== */
import type { CstBoardDay } from "../schema";
import { gridOf, headerOf, num, rate } from "./grid";
import { reportDate } from "./edu";

type Field = keyof Omit<CstBoardDay, "date"> | "date";

const ALIASES: [Field, RegExp][] = [
  ["board", /^(board|board name|school board|district)$/],
  ["date", /^(date|export date|day|as of|snapshot|export day)$/],
  ["profile", /^(profile|cst profile)$/],
  ["lead", /^(lead|success lead|csm)$/],
  ["tier", /^tier$/],
  ["classrooms", /^(classrooms|total classroom teachers|classroom teachers)$/],
  ["users", /^(users|teachers|teachers seen)$/],
  ["accounts", /^accounts$/],
  ["ever", /^ever$/],
  ["d1", /^(1d|1 day|last 1 day|d1)$/],
  ["d5", /^(5d|5 days|last 5 days|d5)$/],
  ["d10", /^(10d|10 days|last 10 days|d10)$/],
  ["d20", /^(20d|20 days|last 20 days|d20)$/],
  ["sinceAug1", /^(since aug 1|since august 1|reach|since aug1|aug1)$/],
  ["dauMau", /^(dau\/mau|dau mau|dau_mau)$/],
  ["wauMau", /^(wau\/mau|wau mau|wau_mau)$/],
];

/** In the count layout the window columns are counts; map them there. */
const COUNT_FIELD: Partial<Record<Field, keyof CstBoardDay>> = {
  d1: "n1",
  d5: "n5",
  d10: "n10",
  d20: "n20",
  sinceAug1: "nAug1",
};

const fieldOf = (header: string): Field | null => ALIASES.find(([, re]) => re.test(header.trim().toLowerCase()))?.[0] ?? null;

/** The tracker's own download: counts, recognised by its `ever` / `aug1` /
    `accounts` columns (the rate layout has none of them). */
const isCountLayout = (h: string[]): boolean => h.includes("ever") || h.includes("aug1") || h.includes("accounts");

/** True when the first row looks like the tracker's history (or the older
    rate layout): a board column and at least two return windows. The count
    layout without a date column is NOT this — see `detectCstLatestCounts`. */
export function detectCst(text: string): boolean {
  const h = headerOf(text);
  const f = h.map(fieldOf);
  const windows = f.filter((x) => x === "d1" || x === "d5" || x === "d10" || x === "d20" || x === "sinceAug1").length;
  if (!f.includes("board") || windows < 2) return false;
  return !(isCountLayout(h) && !f.includes("date"));
}

/** ontario-return-rate-boards.csv: the history's newest day, undated. */
export function detectCstLatestCounts(text: string): boolean {
  const h = headerOf(text);
  const f = h.map(fieldOf);
  return f.includes("board") && !f.includes("date") && isCountLayout(h) && f.includes("d1");
}

/** ontario-return-rate-windows.csv: window start dates. */
export function detectCstWindows(text: string): boolean {
  const h = headerOf(text);
  return h.includes("s1") && h.includes("prev1") && h.includes("updated");
}

export interface CstParse {
  rows: CstBoardDay[];
  /** True when the file carries a date column (the daily history shape). */
  history: boolean;
  /** True for the tracker's count layout. */
  counts: boolean;
  unrecognised: string[];
}

export function parseCst(text: string, exportedOn: string): CstParse {
  const g = gridOf(text).filter((r) => r.some((c) => c !== ""));
  const head = g[0] ?? [];
  const fields = head.map(fieldOf);
  const counts = isCountLayout(head.map((h) => h.trim().toLowerCase()));
  const unrecognised = head.filter((h, j) => h && !fields[j]);
  const history = fields.includes("date");
  const rows: CstBoardDay[] = [];
  for (const r of g.slice(1)) {
    const row: CstBoardDay = { board: "", date: exportedOn };
    fields.forEach((f, j) => {
      const v = r[j] ?? "";
      if (!f || v === "") return;
      switch (f) {
        case "board":
        case "profile":
        case "lead":
        case "tier":
          row[f] = v;
          break;
        case "date":
          row.date = reportDate(v) ?? exportedOn;
          break;
        case "classrooms":
        case "users":
        case "accounts":
        case "ever":
          row[f] = num(v);
          break;
        default: {
          const c = counts ? COUNT_FIELD[f] : undefined;
          if (c) (row as unknown as Record<string, number | null>)[c] = num(v);
          else row[f] = rate(v);
        }
      }
    });
    if (row.board) rows.push(row);
  }
  return { rows, history, counts, unrecognised };
}

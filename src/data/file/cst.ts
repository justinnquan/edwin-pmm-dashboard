/* ===========================================================================
   /data/file — CST'S RETURN-RATE TRACKER (Ken's)
   The tracker is a claude.ai artifact that cannot be fetched by the
   dashboard (a plain GET returns the page shell; the numbers load inside a
   sandboxed frame). So Data Import has an "Open tracker" button and takes
   the CSV downloaded from it.

   The download's exact columns are NOT confirmed yet — the tracker's data
   could not be read through the artifact. This parser therefore matches
   headers by alias against what the tracker's board table shows:
   Profile, Board, Lead, Classrooms, Users, 1D, 5D, 10D, 20D, Since Aug 1,
   DAU/MAU, WAU/MAU, Tier, plus a date column for the daily history shape.
   Columns it doesn't recognise are reported, not guessed at. Confirm against
   the first real file and tighten the aliases.

   Two shapes are accepted: latest-per-board (no date column — stamped with
   the export date) and the daily history (a date column, one row per board
   per export day). Rates are kept exactly as CST reports them.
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
  ["d1", /^(1d|1 day|last 1 day|d1)$/],
  ["d5", /^(5d|5 days|last 5 days|d5)$/],
  ["d10", /^(10d|10 days|last 10 days|d10)$/],
  ["d20", /^(20d|20 days|last 20 days|d20)$/],
  ["sinceAug1", /^(since aug 1|since august 1|reach|since aug1)$/],
  ["dauMau", /^(dau\/mau|dau mau|dau_mau)$/],
  ["wauMau", /^(wau\/mau|wau mau|wau_mau)$/],
];

const fieldOf = (header: string): Field | null => ALIASES.find(([, re]) => re.test(header.trim().toLowerCase()))?.[0] ?? null;

/** True when the first row looks like the tracker's: a board column and at
    least two of its return-rate windows. */
export function detectCst(text: string): boolean {
  const f = headerOf(text).map(fieldOf);
  const windows = f.filter((x) => x === "d1" || x === "d5" || x === "d10" || x === "d20" || x === "sinceAug1").length;
  return f.includes("board") && windows >= 2;
}

export interface CstParse {
  rows: CstBoardDay[];
  /** True when the file carries a date column (the daily history shape). */
  history: boolean;
  unrecognised: string[];
}

export function parseCst(text: string, exportedOn: string): CstParse {
  const g = gridOf(text).filter((r) => r.some((c) => c !== ""));
  const head = g[0] ?? [];
  const fields = head.map(fieldOf);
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
          row[f] = num(v);
          break;
        default:
          row[f] = rate(v);
      }
    });
    if (row.board) rows.push(row);
  }
  return { rows, history, unrecognised };
}

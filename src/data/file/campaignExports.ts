/* ===========================================================================
   /data/file — THE RAW CAMPAIGN EXPORTS (2026/27)
   Six layouts, recognised by content, never by file name:

     pardot-email       one send: a key/value report ("Started At,…",
                        "Total Delivered,…"), not a table
     pardot-emails      several Pardot email summaries stacked in one file,
                        each headed by the email's coded name
                        ("261101 - MKT - Nurt - Teacher - ON - …"). The code
                        gives the send date, the audience and the region. A
                        send split across "Group 1/2/3" (the master teacher
                        list cut in three to protect send rates) is added
                        back into one send.
     pardot-automation  a drip: Name, Sent, Delivered, …, CTR — running
                        totals per email, no dates
     pardot-program     an engagement-program report ("Program Summary" block,
                        then a step table). Recognised so Data Import can
                        refuse it by name: Justin confirmed (19 Nov) the
                        onboarding drip's source is the automation report,
                        not this. The parser is kept but unused.
     yesware-step       one sequence step, stacked value-then-label lines,
                        no date and no audience
     yesware-sheet      several Yesware campaigns stacked in one sheet (an
                        .xlsx, or that sheet saved as CSV): a title ending
                        "MM/DD/YYYY Campaign", then value-then-label lines,
                        rates as fractions, plus "Registrations from email"

   A one-off send becomes a SendRecord. A drip is not a send: each export is
   a snapshot stamped with its export date, and the weekly volume is the
   difference between consecutive snapshots (see analytics).

   The 2025/26 cleaned campaign sheet keeps its own parser in ./edwin.ts.
=========================================================================== */
import Papa from "papaparse";
import type { Audience, DripEmail, Region, SendRecord } from "../schema";
import { readWorkbook } from "./xlsx";
import { gridOf, hashId, headerOf, num } from "./grid";
import { parseLooseDate } from "./edwin";

export type CampaignLayout = "pardot-email" | "pardot-emails" | "pardot-automation" | "pardot-program" | "yesware-step" | "yesware-sheet";

const lines = (text: string) => text.replace(/^﻿/, "").split(/\r?\n/);

/** "261101 - MKT - …": a Pardot email's coded name, starting with its send date. */
const PARDOT_CODE = /^\d{6} - .+ - /;
/** "… 10/16/2026 Campaign": a Yesware campaign's title in the stacked sheet. */
const YESWARE_TITLE = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+Campaign\s*$/i;

export function detectCampaignExport(text: string): CampaignLayout | null {
  const ls = lines(text);
  if (ls.some((l) => /^Started At,/.test(l)) && ls.some((l) => /^Total Delivered,/.test(l))) return "pardot-email";
  if (ls.some((l) => /^Total Delivered,/.test(l)) && gridOf(text).some((r) => PARDOT_CODE.test((r[0] ?? "").trim()))) return "pardot-emails";
  if (firstCells(text).some((l) => YESWARE_TITLE.test(l)) && firstCells(text).includes("Delivered")) return "yesware-sheet";
  const h = headerOf(text);
  const AUTO = ["name", "sent", "delivered", "hard bounces", "soft bounces", "html opens", "total clicks", "ctr"];
  if (AUTO.every((c) => h.includes(c))) return "pardot-automation";
  if (h[0] === "program summary" && ls.some((l) => /"?Step Type"?,"?Step Name"?/.test(l))) return "pardot-program";
  const t = ls.map((l) => l.trim());
  const after = (label: string) => {
    const i = t.indexOf(label);
    return i > 0 && num(t[i - 1]) != null;
  };
  if (after("Reply Rate") && after("Open Rate") && after("Delivered")) return "yesware-step";
  return null;
}

/* --- Pardot email report --------------------------------------------------- */

/** Lists whose name marks them as internal seed lists, never an audience. */
const INTERNAL = /internal/i;

/** Pardot "Sent To" list → audience. Remembered on Data Import as the user
    answers it; these are the ones already known. */
export const KNOWN_LISTS: Record<string, Audience> = {
  "master edwin active teacher list 26/27": "logged-in",
};

export function audienceForLists(lists: readonly string[], remembered: Record<string, Audience> = {}): Audience | undefined {
  const map: Record<string, Audience> = { ...KNOWN_LISTS };
  for (const [k, v] of Object.entries(remembered)) map[k.toLowerCase()] = v;
  const found = lists.map((l) => map[l.toLowerCase()]).filter(Boolean);
  // One audience across every list, or none: a send to two different
  // audiences can't be checked as either.
  return found.length && found.every((a) => a === found[0]) && found.length === lists.length ? found[0] : undefined;
}

export function parsePardotEmail(text: string, remembered: Record<string, Audience> = {}): SendRecord | null {
  const g = gridOf(text);
  const extra: Record<string, string> = {};
  for (const r of g) {
    const [k, v] = r;
    if (k && v !== undefined && v !== "" && !(k in extra)) extra[k] = v;
  }
  if (!extra["Started At"] && !extra["Total Delivered"]) return null;
  // The first line is the email's name with a trailing comma.
  const name = (g[0]?.[0] ?? "").trim() || extra.Subject || "Pardot send";
  const date = extra["Started At"] ? parseLooseDate(extra["Started At"].slice(0, 10)) ?? undefined : undefined;
  const lists = (extra["Sent To"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && !INTERNAL.test(s));
  return {
    id: "pardot:" + hashId(`${name}|${extra["Started At"] ?? ""}`),
    name: shortName(name),
    subject: extra.Subject,
    tool: "Pardot",
    date,
    audience: audienceForLists(lists, remembered),
    lists,
    delivered: num(extra["Total Delivered"]),
    opened: num(extra["Unique HTML Opens"]),
    clicked: num(extra["Unique Clicks"]),
    opensTotal: num(extra["Total HTML Opens"]),
    clicksTotal: num(extra["Total Clicks"]),
    extra: { ...extra, Name: name },
    from: "file",
    layout: "pardot-email",
  };
}

/** "261101 - MKT - Nurt - Teacher - ON - November Academy Newsletter" →
    "November Academy Newsletter". The full name is kept in `extra.Name`. */
function shortName(n: string): string {
  const coded = codedName(n);
  if (coded) return coded.name;
  const parts = n.split(" - ").map((s) => s.trim()).filter(Boolean);
  return parts.length > 2 ? parts[parts.length - 1] : n;
}

/* --- Pardot email summaries, stacked ---------------------------------------- */

const REGION_CODE: Record<string, Region> = { on: "ontario", ont: "ontario", ab: "alberta", alb: "alberta", can: "canada", ca: "canada", nat: "canada" };

interface CodedName {
  /** ISO date from the YYMMDD code. */
  date?: string;
  /** The audience segment: "Teacher", … */
  segment: string;
  region?: Region;
  /** The email's own name, language suffix and group dropped. */
  name: string;
  /** 1, 2 or 3 for a "Group N" part of a split send. */
  group?: number;
}

/** Reads "YYMMDD - MKT - <program> - <segment> - <region> - <name>[ - EN]".
    Null when the name isn't coded that way. */
export function codedName(full: string): CodedName | null {
  const parts = full.split(" - ").map((s) => s.trim());
  const m = /^(\d{2})(\d{2})(\d{2})$/.exec(parts[0] ?? "");
  if (!m || parts.length < 6) return null;
  const [y, mo, d] = [2000 + Number(m[1]), Number(m[2]), Number(m[3])];
  const ok = mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
  const rest = parts.slice(5);
  if (rest.length > 1 && /^(EN|FR)$/i.test(rest[rest.length - 1])) rest.pop();
  let name = rest.join(" - ");
  const g = /\s*[-–]?\s*Group\s*(\d+)\s*$/i.exec(name);
  if (g) name = name.slice(0, g.index).trim();
  return {
    date: ok ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined,
    segment: parts[3],
    region: REGION_CODE[parts[4].toLowerCase()],
    name,
    group: g ? Number(g[1]) : undefined,
  };
}

/** Pardot segment → audience. Justin (7 Dec 2026): every "Teacher" send goes
    to the master teacher list (or a third of it), which is logged-in teachers. */
const SEGMENT_AUDIENCE: Record<string, Audience> = { teacher: "logged-in", teachers: "logged-in" };

/** Groups of one split send go out within days of each other; a later send
    with the same name (a re-send) is its own send. */
const GROUP_SPAN_DAYS = 7;

interface PardotBlock {
  title: string;
  kv: Record<string, string>;
}

function pardotBlocks(text: string): PardotBlock[] {
  const out: PardotBlock[] = [];
  for (const r of gridOf(text)) {
    const k = (r[0] ?? "").trim();
    if (PARDOT_CODE.test(k) && !(r[1] ?? "").trim()) out.push({ title: k, kv: {} });
    else if (out.length && k && r[1] !== undefined && r[1] !== "") {
      const kv = out[out.length - 1].kv;
      if (!(k in kv)) kv[k] = r[1].trim();
    }
  }
  return out.filter((b) => "Total Delivered" in b.kv);
}

const COUNTS = [
  "Total Sent", "Total Queued", "Total Delivered", "Total Failed", "Total HTML Opens", "Unique HTML Opens",
  "Total Clicks", "Unique Clicks", "Total Opt Outs", "Total Spam Complaints",
  "Prospects on Recipient Lists", "Suppressed Prospects", "Unmailable Prospects", "Duplicate Prospects",
] as const;

const bounces = (v: string | undefined): [number, number] | null => {
  const m = /([\d,]+)\s*Soft\s*and\s*([\d,]+)\s*hard/i.exec(v ?? "");
  return m ? [num(m[1])!, num(m[2])!] : null;
};
const fmtCount = (n: number) => n.toLocaleString("en-US");
const fmtPct = (n: number | null, d: number | null) => (n == null || !d ? "" : `${((n / d) * 100).toFixed(2)}%`);
const dayGap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** One SendRecord per send: blocks of a split send are added together and
    every rate is worked out again from the summed counts. */
export function parsePardotEmails(text: string): SendRecord[] {
  const blocks = pardotBlocks(text).map((b) => ({ ...b, code: codedName(b.title) }));
  // Cluster by region + segment + name; a gap of more than a week starts a new send.
  const clusters: (typeof blocks)[] = [];
  const open = new Map<string, (typeof blocks)>();
  const sorted = [...blocks].sort((a, b) => (a.code?.date ?? "").localeCompare(b.code?.date ?? ""));
  for (const b of sorted) {
    const key = b.code ? `${b.code.region ?? ""}|${b.code.segment.toLowerCase()}|${b.code.name.toLowerCase()}` : b.title;
    const cur = open.get(key);
    const first = cur?.[0].code?.date;
    if (cur && b.code?.group != null && first && b.code.date && dayGap(first, b.code.date) <= GROUP_SPAN_DAYS) cur.push(b);
    else {
      const c = [b];
      clusters.push(c);
      open.set(key, c);
    }
  }
  return clusters.map((c) => {
    const code = c[0].code;
    const sum = (k: string): number | null => {
      let t = 0;
      for (const b of c) {
        const v = num(b.kv[k]);
        if (v == null) return null;
        t += v;
      }
      return t;
    };
    let extra: Record<string, string>;
    if (c.length === 1) extra = { ...c[0].kv };
    else {
      const s = Object.fromEntries(COUNTS.map((k) => [k, sum(k)])) as Record<(typeof COUNTS)[number], number | null>;
      const b = c.map((x) => bounces(x.kv["Total Bounced"]));
      const delivered = s["Total Delivered"];
      extra = {};
      const put = (k: string, v: string) => {
        if (v !== "") extra[k] = v;
      };
      const count = (k: (typeof COUNTS)[number]) => put(k, s[k] == null ? "" : fmtCount(s[k]!));
      count("Total Sent");
      count("Total Queued");
      if (b.every(Boolean)) put("Total Bounced", `${fmtCount(b.reduce((a, x) => a + x![0], 0))} Soft and ${fmtCount(b.reduce((a, x) => a + x![1], 0))} hard`);
      count("Total Delivered");
      count("Total Failed");
      put("Delivery Rate", fmtPct(delivered, s["Total Sent"]));
      count("Total HTML Opens");
      count("Unique HTML Opens");
      put("HTML Open Rate", fmtPct(s["Unique HTML Opens"], delivered));
      count("Total Clicks");
      put("Total Click Through Rate", fmtPct(s["Total Clicks"], delivered));
      count("Unique Clicks");
      put("Unique Click Through Rate", fmtPct(s["Unique Clicks"], delivered));
      put("Click to Open Ratio", fmtPct(s["Unique Clicks"], s["Unique HTML Opens"]));
      count("Total Opt Outs");
      put("Opt Out Rate", fmtPct(s["Total Opt Outs"], delivered));
      count("Total Spam Complaints");
      put("Spam Complaint Rate", fmtPct(s["Total Spam Complaints"], delivered));
      for (const k of ["Prospects on Recipient Lists", "Suppressed Prospects", "Unmailable Prospects", "Duplicate Prospects"] as const) count(k);
      put("Groups combined", c.map((x) => `Group ${x.code?.group ?? "?"}${x.code?.date ? ` (${x.code.date})` : ""}`).join(", "));
    }
    const total = (k: string) => (c.length === 1 ? num(c[0].kv[k]) : sum(k));
    const name = code?.name || c[0].title;
    return {
      id: "pardot:" + hashId(`${code?.region ?? ""}|${name.toLowerCase()}|${code?.date ?? c[0].title}`),
      name,
      tool: "Pardot" as const,
      date: code?.date,
      audience: code ? SEGMENT_AUDIENCE[code.segment.toLowerCase()] : undefined,
      region: code?.region,
      delivered: total("Total Delivered"),
      opened: total("Unique HTML Opens"),
      clicked: total("Unique Clicks"),
      opensTotal: total("Total HTML Opens"),
      clicksTotal: total("Total Clicks"),
      extra: { ...extra, Name: c.map((x) => x.title).join(" + ") },
      from: "file" as const,
      layout: "pardot-email" as const,
    };
  });
}

/* --- Yesware sequence step ------------------------------------------------- */

export function parseYeswareStep(text: string): SendRecord | null {
  const t = lines(text).map((l) => l.trim());
  const bodyAt = t.indexOf("Email Body");
  const head = (bodyAt >= 0 ? t.slice(0, bodyAt) : t).filter((l) => l !== "");
  const valueOf = (label: string) => {
    const i = head.indexOf(label);
    return i > 0 ? head[i - 1] : undefined;
  };
  if (valueOf("Delivered") === undefined) return null;
  const extra: Record<string, string> = {};
  for (const label of ["Reply Rate", "Open Rate", "Click Rate", "Replied", "Scheduled", "Delivered", "Skipped"]) {
    const v = valueOf(label);
    if (v !== undefined) extra[label] = v;
  }
  const sequence = head[0] ?? "Yesware sequence";
  const step = head[1] ?? "";
  const si = head.indexOf("Subject");
  const subject = si >= 0 ? head[si + 1] : undefined;
  if (step) extra.Step = step;
  const delivered = num(extra.Delivered);
  const openRate = num(extra["Open Rate"]);
  const clickRate = num(extra["Click Rate"]);
  return {
    id: "yesware:" + hashId(`${sequence}|${step}`),
    name: sequence,
    subject: subject ?? step,
    tool: "Yesware",
    delivered,
    opened: delivered != null && openRate != null ? Math.round((openRate / 100) * delivered) : null,
    clicked: delivered != null && clickRate != null ? Math.round((clickRate / 100) * delivered) : null,
    replied: num(extra.Replied),
    extra,
    from: "file",
    layout: "yesware-step",
  };
}

/* --- Yesware campaigns, stacked in one sheet --------------------------------- */

/** The first non-empty cell of each non-empty row. */
function firstCells(text: string): string[] {
  return gridOf(text)
    .map((r) => (r.find((c) => (c ?? "").trim() !== "") ?? "").trim())
    .filter(Boolean);
}

const YESWARE_LABELS = ["Reply Rate", "Open Rate", "Click Rate", "Replied", "Scheduled", "Delivered", "Skipped"];
const isRegistrations = (l: string) => /registr/i.test(l);

/** Justin (7 Dec 2026): the Yesware campaigns go to Ontario principals. Both
    can be changed per send on Data Import. */
const YESWARE_AUDIENCE: Audience = "principals";
const YESWARE_REGION: Region = "ontario";

export function parseYeswareSheet(text: string): SendRecord[] {
  const t = firstCells(text);
  const out: SendRecord[] = [];
  for (let i = 0; i < t.length; i++) {
    const m = YESWARE_TITLE.exec(t[i]);
    if (!m) continue;
    let end = i + 1;
    while (end < t.length && !YESWARE_TITLE.test(t[end])) end++;
    const body = t.slice(i + 1, end);
    // Value-then-label: each label's value is the line before it.
    const raw: Record<string, number | null> = {};
    let registrations: number | null = null;
    body.forEach((l, j) => {
      if (j === 0) return;
      if (YESWARE_LABELS.includes(l)) raw[l] = num(body[j - 1]);
      else if (isRegistrations(l)) registrations = num(body[j - 1]);
    });
    const delivered = raw.Delivered ?? null;
    if (delivered == null) continue;
    // The sheet gives rates as fractions (0.77); an export that gives
    // percentages (77) is read as such.
    const rates = [raw["Reply Rate"], raw["Open Rate"], raw["Click Rate"]].filter((v): v is number => v != null);
    const toPct = rates.every((v) => v <= 1) ? 100 : 1;
    const pct = (k: string) => (raw[k] == null ? null : raw[k]! * toPct);
    const open = pct("Open Rate");
    const click = pct("Click Rate");
    const reply = pct("Reply Rate");
    // Yesware doesn't always track clicks; it then reports 0%. A real 0% is
    // indistinguishable, so 0% reads as "not tracked" and registrations stand in.
    const clicksTracked = click != null && click > 0;
    const date = `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    const name = t[i].slice(0, m.index).trim().replace(/[-–:,]\s*$/, "").trim() || "Yesware campaign";
    const fmt = (v: number | null) => (v == null ? "" : `${Number(v.toFixed(2))}%`);
    const extra: Record<string, string> = {};
    if (reply != null) extra["Reply Rate"] = fmt(reply);
    if (open != null) extra["Open Rate"] = fmt(open);
    if (click != null) extra["Click Rate"] = clicksTracked ? fmt(click) : "0% (clicks not tracked)";
    for (const k of ["Replied", "Scheduled", "Delivered", "Skipped"]) if (raw[k] != null) extra[k] = String(raw[k]);
    if (registrations != null) extra["Registrations from email"] = String(registrations);
    out.push({
      id: "yesware:" + hashId(`${name.toLowerCase()}|${date}`),
      name,
      tool: "Yesware",
      date,
      audience: YESWARE_AUDIENCE,
      region: YESWARE_REGION,
      delivered,
      opened: open != null ? Math.round((open / 100) * delivered) : null,
      clicked: clicksTracked ? Math.round((click! / 100) * delivered) : null,
      replied: raw.Replied ?? null,
      registrations,
      extra,
      from: "file",
      layout: "yesware-step",
    });
  }
  return out;
}

/** An .xlsx that isn't the Ministry workbook: each sheet as CSV text, for
    the same detection as a text file (Yesware's campaign sheet). */
export async function workbookSheetsAsText(buf: ArrayBuffer): Promise<string[]> {
  const sheets = await readWorkbook(buf);
  // Rows are sparse (an empty row is a hole), so Array.from, not map.
  return sheets.map((s) => Papa.unparse(Array.from(s.rows, (r) => Array.from(r ?? [], (c) => c ?? ""))));
}

/** Every send in a campaign export that holds one-off sends, by layout. */
export function parseSends(text: string, remembered: Record<string, Audience> = {}): SendRecord[] {
  switch (detectCampaignExport(text)) {
    case "pardot-email": {
      const s = parsePardotEmail(text, remembered);
      return s ? [s] : [];
    }
    case "pardot-emails":
      return parsePardotEmails(text);
    case "yesware-step": {
      const s = parseYeswareStep(text);
      return s ? [s] : [];
    }
    case "yesware-sheet":
      return parseYeswareSheet(text);
    default:
      return [];
  }
}

/* --- Drips ----------------------------------------------------------------- */

const STAGE = /Stage\s*(\d+)\s*Email\s*(\d+)/i;

function emailOf(name: string): Pick<DripEmail, "key" | "stage" | "email"> | null {
  const m = STAGE.exec(name);
  if (m) return { key: `Stage ${m[1]} Email ${m[2]}`, stage: `Stage ${m[1]}`, email: `Email ${m[2]}` };
  if (/^completion/i.test(name.trim())) return { key: "Completion", stage: "Completion", email: "Email" };
  return null;
}

const dripName = (name: string) => (name.split(" - ").slice(1).join(" - ").trim() || "Drip");

export interface DripParse {
  drip: string;
  layout: "pardot-automation" | "pardot-program";
  emails: DripEmail[];
}

export function parseDrip(text: string): DripParse | null {
  const layout = detectCampaignExport(text);
  if (layout === "pardot-automation") {
    const g = gridOf(text).filter((r) => r.some((c) => c));
    const h = g[0].map((c) => c.toLowerCase());
    const at = (r: string[], name: string) => num(r[h.indexOf(name)]);
    const emails: DripEmail[] = [];
    for (const r of g.slice(1)) {
      const id = emailOf(r[0] ?? "");
      if (!id) continue;
      emails.push({
        ...id,
        name: r[0],
        sent: at(r, "sent"),
        delivered: at(r, "delivered"),
        opens: at(r, "html opens"),
        clicks: at(r, "total clicks"),
      });
    }
    return emails.length ? { drip: dripName(emails[0].name), layout, emails: merge(emails) } : null;
  }
  if (layout === "pardot-program") {
    const g = gridOf(text);
    const hi = g.findIndex((r) => r[0]?.toLowerCase() === "step type");
    if (hi < 0) return null;
    const h = g[hi].map((c) => c.toLowerCase());
    const col = (name: string) => h.indexOf(name);
    const emails: DripEmail[] = [];
    for (const r of g.slice(hi + 1)) {
      const asset = r[col("asset name")] ?? "";
      const id = emailOf(asset);
      if (!id) continue;
      emails.push({
        ...id,
        name: asset,
        sent: num(r[col("sent")]),
        delivered: num(r[col("delivered")]),
        opens: num(r[col("unique opens")]),
        clicks: num(r[col("unique clicks")]),
      });
    }
    return emails.length ? { drip: dripName(emails[0].name), layout, emails: merge(emails) } : null;
  }
  return null;
}

/** An engagement program can send the same email from more than one step;
    its counts add up. Stage order is kept. */
function merge(emails: DripEmail[]): DripEmail[] {
  const byKey = new Map<string, DripEmail>();
  const add = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : a + b);
  for (const e of emails) {
    const was = byKey.get(e.key);
    if (!was) byKey.set(e.key, { ...e });
    else
      byKey.set(e.key, {
        ...was,
        sent: add(was.sent, e.sent),
        delivered: add(was.delivered, e.delivered),
        opens: add(was.opens, e.opens),
        clicks: add(was.clicks, e.clicks),
      });
  }
  const order = (k: string) => (k === "Completion" ? 99 : Number(STAGE.exec(k)?.[1] ?? 0) * 10 + Number(STAGE.exec(k)?.[2] ?? 0));
  return [...byKey.values()].sort((a, b) => order(a.key) - order(b.key));
}

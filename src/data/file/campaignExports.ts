/* ===========================================================================
   /data/file — THE RAW CAMPAIGN EXPORTS (2026/27)
   Four layouts, recognised by content, never by file name:

     pardot-email       one send: a key/value report ("Started At,…",
                        "Total Delivered,…"), not a table
     pardot-automation  a drip: Name, Sent, Delivered, …, CTR — running
                        totals per email, no dates
     pardot-program     an engagement-program report ("Program Summary" block,
                        then a step table). Recognised so Data Import can
                        refuse it by name: Justin confirmed (19 Nov) the
                        onboarding drip's source is the automation report,
                        not this. The parser is kept but unused.
     yesware-step       one sequence step, stacked value-then-label lines,
                        no date and no audience

   A one-off send becomes a SendRecord. A drip is not a send: each export is
   a snapshot stamped with its export date, and the weekly volume is the
   difference between consecutive snapshots (see analytics).

   The 2025/26 cleaned campaign sheet keeps its own parser in ./edwin.ts.
=========================================================================== */
import type { Audience, DripEmail, SendRecord } from "../schema";
import { gridOf, hashId, headerOf, num } from "./grid";
import { parseLooseDate } from "./edwin";

export type CampaignLayout = "pardot-email" | "pardot-automation" | "pardot-program" | "yesware-step";

const lines = (text: string) => text.replace(/^﻿/, "").split(/\r?\n/);

export function detectCampaignExport(text: string): CampaignLayout | null {
  const ls = lines(text);
  if (ls.some((l) => /^Started At,/.test(l)) && ls.some((l) => /^Total Delivered,/.test(l))) return "pardot-email";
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
    extra: { ...extra, Name: name },
    from: "file",
    layout: "pardot-email",
  };
}

/** "261101 - MKT - Nurt - Teacher - ON - November Academy Newsletter" →
    "November Academy Newsletter". The full name is kept in `extra.Name`. */
function shortName(n: string): string {
  const parts = n.split(" - ").map((s) => s.trim()).filter(Boolean);
  return parts.length > 2 ? parts[parts.length - 1] : n;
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

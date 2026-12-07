/* ===========================================================================
   /pages — DATA IMPORT (v0.6.0)
   The weekly update: load this week's files, add anything by hand, check,
   publish. Layout and wording follow the mockup's DataImport board.

   How it works:
   - `fresh` is this session's input: files loaded and anything edited or
     typed in. `base` is what Live holds (or, where Live can't be reached,
     this tab's Preview). The page always shows `mergeInputs(fresh, base)` —
     "anything you didn't load this week is kept from the last publish".
   - Files are recognised by content (data/file/detect.ts), so one chooser
     per card, or one drop of everything onto the page, is enough.
   - Sends and hand entries are edited as one list seeded from Live's, so a
     removal sticks (see data/file/merge.ts).
   - Every figure and status shown comes from /analytics (importView,
     importChecks) or straight from a parsed field; nothing is computed here.

   Files are read in the browser. Preview keeps them in this tab; Publish
   sends them to the private store behind /api/live. Neither touches the
   repository, which is public.

   The 2025/26 routes (usage rollup, campaign sheet, manual editor, generic
   CSV) live on under "Advanced" (components/import/LegacyImport.tsx).
=========================================================================== */
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { T } from "../theme/tokens";
import { Card, Chip, fieldStyle } from "../components/primitives";
import { Collapsible } from "../components/Collapsible";
import { LegacyImport } from "../components/import/LegacyImport";
import { SendsTable, DripPanel } from "../components/import/SendsTable";
import { AddByHand } from "../components/import/AddByHand";
import { useDataSource, storedLivePassword } from "../state/dataStore";
import { fetchLiveInput, publishLive } from "../data/live";
import { saveImport, readImport } from "../data/file/persist";
import { buildInput } from "../data/file/input";
import type { InputFiles, Finding } from "../data/file/load";
import { decodeText, eduFromWorkbook, type EduFiles } from "../data/file/edu";
import { detectFile, type ImportCard } from "../data/file/detect";
import { parseSends, workbookSheetsAsText } from "../data/file/campaignExports";
import { fitForPublish, mergeInputs, unionStamped } from "../data/file/merge";
import { OTHER_REGIONS, parseWeekly, type ManualInputs, type PbiFiles, type Stamped } from "../data/file/weekly";
import { regionFromName } from "../data/file/powerbi";
import type { Region, SendRecord } from "../data/schema";

type PbiAdd = { active?: Stamped; boards: Stamped[]; subjects: Stamped[] };
const REGION_NAME: Record<Region, string> = { ontario: "Ontario", alberta: "Alberta", canada: "Canada" };
import { sourceCards, courseOptions, boardOptions, weekRows, sendsNote, type CardView } from "../analytics/importView";
import { nextDue, PBI, MINISTRY, CST, SENDS, DRIP, HAND, type CardStatus } from "../analytics/importChecks";
import { fmtShort, todayIso } from "../lib/dates";

type Base =
  | { kind: "loading" }
  | { kind: "live"; input: InputFiles; publishedAt: string }
  | { kind: "empty"; message: string }
  | { kind: "preview"; input: InputFiles; message: string }
  | { kind: "none"; message: string };

interface LogLine {
  card: ImportCard | null;
  file: string;
  note: string;
  ok: boolean;
}

const TRACKER_KEY = "edwin-pmm.cst-tracker-url";
const readTracker = (): string => {
  try {
    return localStorage.getItem(TRACKER_KEY) ?? "";
  } catch {
    return "";
  }
};
const writeTracker = (v: string) => {
  try {
    localStorage.setItem(TRACKER_KEY, v);
  } catch {
    /* a per-browser convenience; nothing breaks without it */
  }
};

const STATUS_STYLE: Record<CardStatus, { fg: string; bg: string }> = {
  "Up to date": { fg: "#146B37", bg: T.goodBg },
  Due: { fg: T.caution, bg: T.cautionBg },
  Optional: { fg: T.soft, bg: T.subtle },
  "Not loaded": { fg: T.caution, bg: T.cautionBg },
};

const CHECK_STYLE: Record<Finding["severity"], { label: string; fg: string; bg: string }> = {
  ok: { label: "Looks right", fg: "#146B37", bg: T.goodBg },
  warning: { label: "Check", fg: T.caution, bg: T.cautionBg },
  info: { label: "Note", fg: T.navy, bg: T.blue100 },
  error: { label: "Fix", fg: T.warn, bg: T.warnBg },
};

/** The Check step lists what the v0.6.0 checks and the Ministry anomaly
    checks say; the older loader's column-by-column notes go under
    "Technical details". */
const PRIMARY = new Set([PBI, `${PBI} · Alberta`, `${PBI} · Canada`, MINISTRY, CST, SENDS, DRIP, HAND]);

const CARD_INFO: Record<ImportCard, { name: string; cadence: string; drop: string }> = {
  ministry: { name: "Ministry weekly report", cadence: "Weekly · snapshots each Wednesday", drop: "Choose the workbook, or its four tabs as CSVs" },
  powerbi: {
    name: "Power BI · teachers only",
    cadence: "Weekly · weeks start Sunday · Ontario, Alberta, Canada",
    drop: "Choose the CSVs for each region. Keep the region in each file name, e.g. Active Users (Alberta).csv",
  },
  cst: { name: "Return rate tracker (CST)", cadence: "Daily · per board", drop: "Choose ontario-return-rate-history.csv from the tracker download" },
  campaigns: { name: "Campaign exports", cadence: "Weekly, plus after any one-off send", drop: "Choose Pardot and Yesware exports" },
};

function Icon({ ok }: { ok: boolean }) {
  return ok ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={T.good} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5L20 7" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A6531A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 8v5M12 16.5v.01" />
    </svg>
  );
}

function Upload() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
    </svg>
  );
}

function FilePick({ label, onFiles, disabled, tall }: { label: string; onFiles: (f: File[]) => void; disabled?: boolean; tall?: boolean }) {
  return (
    <label
      className="flex items-center justify-center gap-2 rounded-lg text-sm"
      style={{
        minHeight: tall ? 64 : 56,
        border: `2px dashed ${T.faint}`,
        color: disabled ? T.faint : T.soft,
        cursor: disabled ? "not-allowed" : "pointer",
        background: T.bg,
        position: "relative",
      }}
    >
      <Upload />
      <span>{label}</span>
      <input
        type="file"
        multiple
        accept=".csv,.xlsx,text/csv"
        disabled={disabled}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      />
    </label>
  );
}

function SourceCard({
  card,
  view,
  log,
  onFiles,
  disabled,
  tracker,
  setTracker,
}: {
  card: ImportCard;
  view: CardView;
  log: LogLine[];
  onFiles: (f: File[]) => void;
  disabled: boolean;
  tracker?: string;
  setTracker?: (v: string) => void;
}) {
  const info = CARD_INFO[card];
  const st = STATUS_STYLE[view.status];
  return (
    <Card className="p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-lg font-bold" style={{ color: T.ink }}>
            {info.name}
          </span>
          <span className="text-sm" style={{ color: T.muted }}>
            {info.cadence}
          </span>
        </div>
        <span
          className="rounded-full px-2.5 py-1 font-bold whitespace-nowrap"
          style={{ fontFamily: T.fontUI, fontSize: 12, color: st.fg, background: st.bg }}
        >
          {view.status}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {view.files.map((f) => (
          <div key={f.name} className="flex items-center gap-2 text-sm flex-wrap">
            <Icon ok={f.present} />
            <span style={{ color: T.ink }}>{f.name}</span>
            <span style={{ fontSize: 13, color: T.muted }}>{f.note}</span>
          </div>
        ))}
      </div>
      {setTracker && (
        <label className="flex flex-col gap-1" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
          Tracker link (kept in this browser only)
          <div className="flex gap-2">
            <input
              type="url"
              value={tracker}
              placeholder="Paste Ken's share link once"
              onChange={(e) => setTracker(e.target.value)}
              style={{ ...fieldStyle, flex: "1 1 auto", minWidth: 0, fontSize: 14, padding: "8px 10px", minHeight: 40, borderRadius: 6 }}
            />
            <a
              href={tracker || undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!tracker}
              className="rounded-md px-3.5 text-sm font-semibold whitespace-nowrap flex items-center"
              style={{
                minHeight: 40,
                border: `1px solid ${tracker ? T.blue : T.faint}`,
                color: tracker ? T.blue : T.faint,
                background: T.surface,
                pointerEvents: tracker ? undefined : "none",
                textDecoration: "none",
              }}
            >
              Open tracker
            </a>
          </div>
        </label>
      )}
      <FilePick label={info.drop} onFiles={onFiles} disabled={disabled} />
      {log.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs" style={{ color: T.soft }}>
          {log.map((l, i) => (
            <li key={i} style={{ color: l.ok ? T.soft : T.warn }}>
              {l.file}: {l.note}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function DataImport() {
  const today = todayIso();
  const [fresh, setFresh] = useState<InputFiles>({});
  const [base, setBase] = useState<Base>({ kind: "loading" });
  const [exportedOn, setExportedOn] = useState(today);
  const [eduTabs, setEduTabs] = useState<Partial<EduFiles>>({});
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tracker, setTrackerState] = useState(readTracker);
  const setTracker = (v: string) => {
    setTrackerState(v);
    writeTracker(v);
  };
  const { mode, preview, toLive } = useDataSource();

  // What this week's files are added to: Live, else this tab's Preview.
  useEffect(() => {
    let live = true;
    (async () => {
      const pw = storedLivePassword();
      const r = pw ? await fetchLiveInput(pw) : null;
      if (!live) return;
      if (r?.kind === "ready") return setBase({ kind: "live", input: r.input, publishedAt: r.publishedAt });
      if (r?.kind === "empty") return setBase({ kind: "empty", message: r.message });
      const why = r ? r.message : "Live hasn't been opened in this browser, so its password isn't known here.";
      const session = readImport();
      if (session) return setBase({ kind: "preview", input: session, message: why });
      setBase({ kind: "none", message: why });
    })();
    return () => {
      live = false;
    };
  }, []);

  const baseInput = base.kind === "live" || base.kind === "preview" ? base.input : null;
  const merged = useMemo(() => mergeInputs(fresh, baseInput), [fresh, baseInput]);
  const report = useMemo(() => {
    try {
      return buildInput(merged);
    } catch (e) {
      return null;
    }
  }, [merged]);
  const weekly = useMemo(() => parseWeekly(merged), [merged]);
  const cards = useMemo(() => sourceCards(merged, today), [merged, today]);
  const active = report?.sources[report.sources.length - 1];
  const courses = courseOptions(active?.boards);
  const boards = boardOptions(weekly.powerbi, active?.boards);
  const changed = Object.keys(fresh).length > 0;
  const ready = base.kind !== "loading";

  /* --- edits (sends and hand entries start from Live's copy) -------------- */
  const sendsNow = (f: InputFiles): SendRecord[] => f.sends ?? baseInput?.sends ?? [];
  const manualNow = (f: InputFiles): ManualInputs => f.manual ?? baseInput?.manual ?? {};
  const editSend = (id: string, patch: Partial<SendRecord>) =>
    setFresh((f) => {
      const list = sendsNow(f).map((s) => (s.id === id ? { ...s, ...patch } : s));
      let manual = f.manual;
      // A list's answer is remembered, so next month's send to it is filled in.
      const s = list.find((x) => x.id === id);
      if (patch.audience && s?.lists?.length) {
        const m = manualNow(f);
        const remembered = { ...(m.listAudience ?? {}) };
        for (const l of s.lists) remembered[l.toLowerCase()] = patch.audience;
        manual = { ...m, listAudience: remembered };
      }
      return { ...f, sends: list, manual };
    });
  const removeSend = (id: string) => setFresh((f) => ({ ...f, sends: sendsNow(f).filter((s) => s.id !== id) }));
  const addSend = (s: SendRecord) => setFresh((f) => ({ ...f, sends: [s, ...sendsNow(f)] }));
  const editManual = (fn: (m: ManualInputs) => ManualInputs) => setFresh((f) => ({ ...f, manual: fn(manualNow(f)) }));

  /* --- loading files ------------------------------------------------------ */
  const ingest = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    const lines: LogLine[] = [];
    const tabs: Partial<EduFiles> = { ...eduTabs };
    let workbook: EduFiles | null = null;
    const stamp = (text: string, name: string): Stamped => ({ asOf: exportedOn, text, name });
    const add: { pbi: Record<Region, PbiAdd>; cst: Stamped[]; drip: Stamped[]; sends: SendRecord[] } = {
      pbi: { ontario: { boards: [], subjects: [] }, alberta: { boards: [], subjects: [] }, canada: { boards: [], subjects: [] } },
      cst: [],
      drip: [],
      sends: [],
    };
    // Power BI's region exports share one layout: the file name says which
    // region ("Active Users (Alberta).csv"). No region named = Ontario.
    const regionNote = (r: Region, named: boolean) => (named ? ` · ${REGION_NAME[r]}` : " · Ontario (no region in the file name)");
    for (const file of files) {
      try {
        if (/\.xlsx$/i.test(file.name)) {
          const buf = await file.arrayBuffer();
          const r = await eduFromWorkbook(buf);
          if (r.files) {
            workbook = r.files;
            lines.push({ card: "ministry", file: file.name, note: "Ministry workbook", ok: true });
            continue;
          }
          // Not the Ministry workbook: Yesware's campaign sheet is an .xlsx too.
          const found = (await workbookSheetsAsText(buf)).flatMap((t) => parseSends(t));
          if (found.length) {
            add.sends.push(...found);
            lines.push({ card: "campaigns", file: file.name, note: sendsNote("Yesware campaigns", found), ok: true });
          } else
            lines.push({ card: null, file: file.name, note: "not recognised — an .xlsx here is the Ministry workbook (with its User Adoption tab) or Yesware's campaign sheet", ok: false });
          continue;
        }
        const text = decodeText(await file.arrayBuffer());
        const d = detectFile(text);
        if (!d) {
          lines.push({ card: null, file: file.name, note: "not recognised — it doesn't match any export this page reads", ok: false });
          continue;
        }
        const ok = (note: string) => lines.push({ card: d.card, file: file.name, note, ok: true });
        switch (d.kind) {
          case "edu-adoption":
            tabs.adoption = text;
            ok(d.label);
            break;
          case "edu-boards":
            tabs.boards = text;
            ok(d.label);
            break;
          case "edu-courses":
            tabs.courses = text;
            ok(d.label);
            break;
          case "edu-resources":
            tabs.resources = text;
            ok(d.label);
            break;
          case "pbi-active":
          case "pbi-boards":
          case "pbi-subjects":
          case "pbi-other": {
            const named = regionFromName(file.name);
            // The accounts layout lists every account outside Ontario, so it
            // is Canada's (or Alberta's, when its name says so), never Ontario's.
            const region: Region = d.kind === "pbi-other" ? (named === "alberta" ? "alberta" : "canada") : named ?? "ontario";
            const bucket = add.pbi[region];
            if (d.kind === "pbi-active") bucket.active = stamp(text, file.name);
            else if (d.kind === "pbi-subjects") bucket.subjects.push(stamp(text, file.name));
            else bucket.boards.push(stamp(text, file.name));
            ok(`${d.label}${regionNote(region, d.kind === "pbi-other" || !!named)}, exported ${fmtShort(exportedOn)}`);
            break;
          }
          case "pbi-total":
            lines.push({
              card: "powerbi",
              file: file.name,
              note: "not used — its number is split by an unquoted comma; province totals are the sum of the board file instead",
              ok: false,
            });
            break;
          case "cst":
            add.cst.push(stamp(text, file.name));
            ok(`${d.label}, exported ${fmtShort(exportedOn)}`);
            break;
          case "pardot-program":
            lines.push({
              card: "campaigns",
              file: file.name,
              note: "not used — the onboarding drip comes from the Pardot automation report (Name, Sent, Delivered, …, CTR)",
              ok: false,
            });
            break;
          case "pardot-automation":
            add.drip.push(stamp(text, file.name));
            ok(`${d.label}, exported ${fmtShort(exportedOn)}`);
            break;
          case "pardot-email":
          case "pardot-emails":
          case "yesware-step":
          case "yesware-sheet": {
            const found = parseSends(text, manualNow(fresh).listAudience);
            if (!found.length) lines.push({ card: d.card, file: file.name, note: "recognised, but no send could be read from it", ok: false });
            else {
              add.sends.push(...found);
              ok(sendsNote(d.label, found));
            }
            break;
          }
          default:
            lines.push({ card: d.card, file: file.name, note: d.label, ok: false });
        }
      } catch (e) {
        lines.push({ card: null, file: file.name, note: e instanceof Error ? e.message : "could not be read", ok: false });
      }
    }
    setEduTabs(tabs);
    const eduNow = workbook ?? (tabs.adoption ? (tabs as EduFiles) : null);
    if (!workbook && !tabs.adoption && (tabs.boards || tabs.courses || tabs.resources))
      lines.push({ card: "ministry", file: "Ministry report", note: "tab 2 (User Adoption) is needed with the other tabs — add it and they load together", ok: false });

    setFresh((f) => {
      const next: InputFiles = { ...f };
      if (eduNow) next.edu = eduNow;
      const withPbi = (was: PbiFiles | undefined, a: PbiAdd): PbiFiles | undefined =>
        a.active || a.boards.length || a.subjects.length
          ? {
              active: a.active ?? was?.active,
              boards: unionStamped(was?.boards, a.boards),
              subjects: unionStamped(was?.subjects, a.subjects),
            }
          : was;
      next.powerbi = withPbi(f.powerbi, add.pbi.ontario);
      const regions = { ...(f.powerbiRegions ?? {}) };
      for (const r of OTHER_REGIONS) {
        const m = withPbi(regions[r], add.pbi[r]);
        if (m) regions[r] = m;
      }
      if (Object.keys(regions).length) next.powerbiRegions = regions;
      if (add.cst.length) next.cst = unionStamped(f.cst, add.cst);
      if (add.drip.length) next.drip = unionStamped(f.drip, add.drip);
      if (add.sends.length) {
        // A re-loaded export keeps what was filled in for it before.
        const list = sendsNow(f);
        const byId = new Map(list.map((s) => [s.id, s]));
        for (const s of add.sends) {
          const was = byId.get(s.id);
          byId.set(
            s.id,
            was
              ? { ...s, date: was.date ?? s.date, audience: was.audience ?? s.audience, region: was.region ?? s.region, boards: was.boards, featuredCourse: was.featuredCourse }
              : s
          );
        }
        next.sends = [...byId.values()];
      }
      return next;
    });
    setLog((l) => [...l, ...lines]);
    setBusy(false);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (ready) void ingest(Array.from(e.dataTransfer.files));
  };

  /* --- check -------------------------------------------------------------- */
  // With no usage loaded at all, the loader's "required file missing" is
  // just the empty state, not something to fix.
  const anyUsage = !!(merged.dailyFacts || merged.edu || merged.powerbi?.active || merged.manual?.weeks?.length);
  const findings = anyUsage ? report?.findings ?? [] : [];
  const primary = findings.filter((f) => f.severity === "error" || PRIMARY.has(f.file));
  const technical = findings.filter((f) => !(f.severity === "error" || PRIMARY.has(f.file)));
  const order: Finding["severity"][] = ["error", "warning", "info", "ok"];
  primary.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));

  /* --- publish ------------------------------------------------------------ */
  const [swapped, setSwapped] = useState(false);
  const [persistNote, setPersistNote] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<{ ok: boolean; message: string } | null>(null);
  const canPublish = !!report?.usable && (base.kind === "live" || base.kind === "empty");
  const stepDone = [changed, !!(fresh.manual || fresh.sends), changed, published?.ok ?? false];

  const header =
    base.kind === "live"
      ? `Last published ${fmtShort(base.publishedAt.slice(0, 10))} · next due Wed ${fmtShort(nextDue(base.publishedAt))}`
      : base.kind === "loading"
      ? "Reading what Live holds…"
      : base.kind === "empty"
      ? "Nothing published yet"
      : base.kind === "preview"
      ? "Building on this tab's Preview — Live couldn't be read"
      : "Live couldn't be read";

  return (
    <div
      className="flex flex-col gap-7"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
      style={{ outline: dragging ? `2px dashed ${T.blue}` : "none", outlineOffset: 8, borderRadius: 8 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md px-2.5 py-1.5" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft, background: T.subtle }}>
            {header}
          </span>
          {mode === "preview" && <Chip tone="warn">Showing a Preview</Chip>}
        </div>
        <label className="flex items-center gap-2" style={{ fontFamily: T.fontUI, fontSize: 12, color: T.soft }}>
          Files exported on
          <input
            type="date"
            value={exportedOn}
            max={today}
            onChange={(e) => setExportedOn(e.target.value || today)}
            style={{ ...fieldStyle, fontSize: 14, padding: "6px 8px", minHeight: 36, borderRadius: 6 }}
          />
        </label>
      </div>
      {(base.kind === "none" || base.kind === "preview") && (
        <p className="rounded-md px-4 py-3 text-sm" style={{ background: T.cautionBg, color: T.caution, lineHeight: 1.55 }}>
          {base.message} You can load files and Preview them here, but Publish needs Live's current data so nothing already
          published is dropped. Open Live once with its password (Live in the left rail), then come back.
        </p>
      )}

      <ol className="grid gap-2 m-0 p-0 list-none" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
        {["Load files", "Add by hand", "Check", "Publish"].map((l, i) => (
          <li key={l} className="flex items-center gap-2.5 rounded-lg px-3.5 py-3" style={{ background: stepDone[i] ? T.blue100 : "#F6F6F4" }}>
            <span
              className="flex items-center justify-center rounded-full font-bold"
              style={{ width: 28, height: 28, flex: "none", fontFamily: T.fontUI, fontSize: 13, background: stepDone[i] ? T.blue : T.border, color: stepDone[i] ? T.surface : T.soft }}
            >
              {i + 1}
            </span>
            <span className="font-semibold" style={{ color: T.ink }}>
              {l}
            </span>
          </li>
        ))}
      </ol>

      {/* --- 1 · Load ------------------------------------------------------ */}
      <section className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold" style={{ color: T.ink }}>
            1 · Load this week's files
          </h2>
          <span className="text-sm" style={{ color: T.muted }}>
            Or drop everything onto this page at once — each file is recognised by its layout, so there's nothing to rename.
          </span>
        </div>
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))" }}>
          {(["ministry", "powerbi", "cst", "campaigns"] as ImportCard[]).map((c) => (
            <SourceCard
              key={c}
              card={c}
              view={cards[c]}
              log={log.filter((l) => l.card === c)}
              onFiles={(f) => void ingest(f)}
              disabled={!ready || busy}
              tracker={c === "cst" ? tracker : undefined}
              setTracker={c === "cst" ? setTracker : undefined}
            />
          ))}
        </div>
        {log.some((l) => l.card === null) && (
          <ul className="text-sm flex flex-col gap-0.5" style={{ color: T.warn }}>
            {log
              .filter((l) => l.card === null)
              .map((l, i) => (
                <li key={i}>
                  {l.file}: {l.note}
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* --- Campaigns ----------------------------------------------------- */}
      <section className="flex flex-col gap-3.5">
        <div>
          <h2 className="text-xl font-bold" style={{ color: T.ink }}>
            Campaigns · drop in the exports
          </h2>
          <p className="mt-1 text-sm" style={{ color: T.soft }}>
            Any mix of the exports, as many as you have. Each file is recognised by its layout, so there is nothing to rename.
          </p>
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
          {[
            ["Pardot email report", "One send.", "date, lists sent to, delivered, unique opens and clicks, opt-outs", "You add: featured course, if any"],
            ["Pardot automation report", "Every email in a drip, as running totals.", "delivered, opens, clicks per email", "No dates: compared week to week instead"],
            ["Yesware sequence step", "One step of a sequence.", "delivered, open rate, replies", "You add: date and who it went to"],
          ].map(([name, what, gives, missing]) => (
            <Card key={name} className="p-4 flex flex-col gap-1.5">
              <span className="font-bold" style={{ color: T.ink }}>
                {name}
              </span>
              <span className="text-sm" style={{ color: T.soft }}>
                {what}
              </span>
              <span className="text-xs" style={{ color: T.muted }}>
                Gives: {gives}
              </span>
              <span className="text-xs" style={{ color: T.caution }}>
                {missing}
              </span>
            </Card>
          ))}
        </div>
        <FilePick label="Choose Pardot and Yesware exports (CSV)" onFiles={(f) => void ingest(f)} disabled={!ready || busy} tall />
        <Card className="p-5 flex flex-col gap-3">
          <div>
            <h3 className="text-lg font-bold" style={{ color: T.ink }}>
              One-off sends found
            </h3>
            <p className="mt-1 text-sm" style={{ color: T.soft }}>
              Fill in anything the export doesn't say. "Sent to" and "Featured course" decide which checks the Campaigns page
              runs. Click a send's name for the full numbers.
            </p>
          </div>
          <SendsTable sends={weekly.sends} courses={courses} boards={boards} onEdit={editSend} onRemove={removeSend} />
        </Card>
        <DripPanel drip={weekly.drip} />
      </section>

      {/* --- 2 · Add by hand ----------------------------------------------- */}
      <AddByHand
        weeks={weekRows(weekly.powerbi)}
        courses={courses}
        boards={boards}
        onWeek={(w) =>
          editManual((m) => ({ ...m, weeks: [...(m.weeks ?? []).filter((x) => x.week !== w.week), w].sort((a, b) => a.week.localeCompare(b.week)) }))
        }
        onSend={addSend}
        onDay={(e) => editManual((m) => ({ ...m, calendar: [...(m.calendar ?? []), e].sort((a, b) => a.date.localeCompare(b.date)) }))}
        days={weekly.calendar}
        onRemoveDay={(e) => editManual((m) => ({ ...m, calendar: (m.calendar ?? []).filter((x) => !(x.date === e.date && x.name === e.name)) }))}
      />

      {/* --- 3 · Check ----------------------------------------------------- */}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold" style={{ color: T.ink }}>
          3 · Check
        </h2>
        {!report ? (
          <p className="text-sm" style={{ color: T.warn }}>
            These files couldn't be put together. Load them again, or check each one opens as expected.
          </p>
        ) : (
          <Card className="overflow-hidden">
            {primary.length === 0 && (
              <p className="px-4 py-3.5 text-sm" style={{ color: T.muted }}>
                Nothing to check yet. Load this week's files.
              </p>
            )}
            {primary.map((f, i) => {
              const c = CHECK_STYLE[f.severity];
              return (
                <div key={i} className="grid gap-3.5 px-4 py-3.5 items-start" style={{ gridTemplateColumns: "110px minmax(0,1fr)", borderBottom: `1px solid ${T.subtle}` }}>
                  <span className="rounded px-2 py-0.5 font-bold justify-self-start" style={{ fontFamily: T.fontUI, fontSize: 12, color: c.fg, background: c.bg }}>
                    {c.label}
                  </span>
                  <span className="text-sm" style={{ color: T.ink, lineHeight: 1.45 }}>
                    <span style={{ color: T.muted }}>{f.file} · </span>
                    {f.message}
                    {f.action && <span style={{ color: T.soft }}> {f.action}</span>}
                  </span>
                </div>
              );
            })}
            {technical.length > 0 && (
              <details className="px-4 py-3">
                <summary className="text-sm cursor-pointer" style={{ color: T.blue }}>
                  Technical details ({technical.length}) — what the older loader says about each school year's columns
                </summary>
                <ul className="mt-2 flex flex-col gap-1.5 text-xs" style={{ color: T.soft }}>
                  {technical.map((f, i) => (
                    <li key={i}>
                      <b>{CHECK_STYLE[f.severity].label}</b> · {f.file} · {f.message}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
        )}
      </section>

      {/* --- 4 · Publish --------------------------------------------------- */}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold" style={{ color: T.ink }}>
          4 · Publish
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!report?.usable}
            onClick={() => {
              if (!report?.usable) return;
              preview(report.sources);
              setSwapped(true);
              const r = saveImport(merged);
              setPersistNote(r.ok ? null : r.reason ?? null);
            }}
            className="rounded-lg px-5 font-bold"
            style={{
              minHeight: 48,
              border: `1px solid ${report?.usable ? T.blue : T.faint}`,
              background: swapped ? T.blue100 : T.surface,
              color: report?.usable ? T.blue : T.faint,
            }}
          >
            {swapped ? "Previewing in this tab" : "Preview in this tab"}
          </button>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!pw || publishing || !canPublish) return;
              setPublishing(true);
              setPublished(null);
              const fit = fitForPublish(merged);
              const r = await publishLive(fit.input, pw);
              setPublishing(false);
              if (!r.ok) return setPublished({ ok: false, message: r.message });
              setPw("");
              setPublished({
                ok: true,
                message:
                  `Published ${fmtShort(r.publishedAt.slice(0, 10))}. The dashboard is now on Live.` +
                  (fit.dropped.length ? ` To stay under the size limit, dropped: ${fit.dropped.join("; ")}.` : ""),
              });
              void toLive();
            }}
          >
            <input
              type="password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              aria-label="Publish password"
              placeholder="Publish password"
              autoComplete="off"
              disabled={!canPublish}
              style={{ ...fieldStyle, fontSize: 15, padding: "8px 10px", minHeight: 48, borderRadius: 8 }}
            />
            <button
              type="submit"
              disabled={!pw || publishing || !canPublish}
              className="rounded-lg px-5 font-bold"
              style={{
                minHeight: 48,
                border: "none",
                background: pw && !publishing && canPublish ? T.blue : T.border,
                color: pw && !publishing && canPublish ? T.surface : T.faint,
                cursor: pw && !publishing && canPublish ? "pointer" : "not-allowed",
              }}
            >
              {publishing ? "Publishing…" : "Publish as Live"}
            </button>
          </form>
          <span className="text-sm" style={{ color: T.soft }}>
            Anything you didn't load this week is kept from the last publish.
          </span>
        </div>
        {report && !report.usable && (
          <p className="text-sm" style={{ color: T.warn }}>
            There's nothing to show yet: Preview and Publish need usage data (the Ministry report or Power BI Active Users).
          </p>
        )}
        {persistNote && (
          <p className="text-xs" style={{ color: T.warn }}>
            {persistNote}
          </p>
        )}
        {published && (
          <p className="text-sm" style={{ color: published.ok ? T.good : T.warn }}>
            {published.message}
          </p>
        )}
        <p className="text-xs" style={{ color: T.muted, lineHeight: 1.6, maxWidth: 860 }}>
          Files are read in your browser. Preview keeps them in this tab only — nothing is uploaded, and it is discarded when
          the tab closes. Publish sends them to a private, password-protected store; never to this project's code, which is
          public.
        </p>
      </section>

      <Collapsible
        title="Advanced"
        summary="The 2025/26 files (usage rollup and campaign sheet), a hand edit of them, and the generic CSV contract."
        badge={<Chip tone="muted">2025/26</Chip>}
      >
        <LegacyImport />
      </Collapsible>
    </div>
  );
}

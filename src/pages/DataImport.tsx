/* ===========================================================================
   /pages — DATA IMPORT
   Drop real CSV exports in, see exactly what they can and cannot support,
   then swap the dashboard onto them.

   The validation report is the point of this page, not the upload. A PMM
   handing an export to this screen should learn, before anything renders,
   whether there is enough history for a seasonal baseline, which metrics are
   absent, and whether campaign reach exists — rather than discovering it from
   a dashboard full of empty states.

   Preview keeps files in the browser: nothing is uploaded, committed, or
   deployed, which matters because this repository is public. Publishing is
   the one deliberate exception — it sends the parsed exports to the private
   store behind /api/live, gated by the publish password, and never to the repo.
=========================================================================== */
import { useState } from "react";
import { T, eyebrow } from "../theme/tokens";
import { Card, Chip, fieldStyle } from "../components/primitives";
import { useDataSource, storedLivePassword } from "../state/dataStore";
import { TABLES, templateFor, type TableSpec } from "../data/file/schema";
import { HISTORY_NEEDED, type Severity, type InputFiles } from "../data/file/load";
import { buildInput, type LoadReport } from "../data/file/input";
import { decodeText, eduFromCsvs, eduFromWorkbook } from "../data/file/edu";
import { DAILY_FACTS, CAMPAIGNS_TABLE, CAMPAIGN_REACH, RELEASES_TABLE } from "../data/file/schema";
import { saveImport } from "../data/file/persist";
import { fetchLiveInput, publishLive } from "../data/live";
import { fmtShort } from "../lib/dates";
import { usageFromMarkdown, campaignsFromWorkbook, campaignsFromStackedCsv } from "../data/file/edwin";
import { int } from "../analytics/format";
import { Collapsible } from "../components/Collapsible";
import { ManualEditor } from "../components/ManualEditor";
import { METRIC_LABEL } from "../analytics/constants";

const TONE: Record<Severity, { color: string; label: string }> = {
  error: { color: T.warn, label: "Blocking" },
  warning: { color: T.caution, label: "Limitation" },
  info: { color: T.soft, label: "Note" },
};

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function TableCard({ spec, file, onPick }: { spec: TableSpec; file?: File; onPick: (f?: File) => void }) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <code className="text-sm font-bold" style={{ color: T.navy }}>
            {spec.file}
          </code>
          <Chip tone={spec.required ? "warn" : "muted"}>{spec.required ? "Required" : "Optional"}</Chip>
          {file && <Chip tone="good">{file.name}</Chip>}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => download(spec.file, templateFor(spec))}
            className="phia-ghost rounded-md px-2 py-1 text-xs font-bold"
            style={{ color: T.blue, border: `1px solid ${T.blue}`, background: T.surface }}
          >
            Download template
          </button>
          <label
            className="rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer"
            style={{ color: T.surface, background: T.blue }}
          >
            Choose file
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => onPick(e.target.files?.[0])}
            />
          </label>
        </div>
      </div>
      <p className="mt-2 text-sm" style={{ color: T.soft, lineHeight: 1.6 }}>
        <b style={{ color: T.ink }}>{spec.grain}</b> {spec.purpose}
      </p>
      <details className="mt-2">
        <summary className="text-xs cursor-pointer" style={{ color: T.blue }}>
          {spec.columns.length} columns
        </summary>
        <ul className="mt-2 flex flex-col gap-1.5">
          {spec.columns.map((c) => (
            <li key={c.name} className="text-xs" style={{ color: T.soft, lineHeight: 1.5 }}>
              <code style={{ color: T.ink, fontWeight: 700 }}>{c.name}</code>
              {!c.required && <span style={{ color: T.muted }}> · optional</span>} — {c.why}
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

function Report({ report, raw }: { report: LoadReport; raw: InputFiles | null }) {
  // One summary per school year the import holds.
  const parts = report.parts;
  const canAdjust = parts.some((p) => p.summary.canAdjust);
  // A year kept apart on purpose has no baseline by design; only a year that
  // could have had one earns the warning.
  const lacking = parts.find((p) => !p.summary.canAdjust && !report.sources.find((x) => x.label === p.label)?.coverage.standalone);
  const preview = useDataSource((x) => x.preview);
  const toLive = useDataSource((x) => x.toLive);
  const [swapped, setSwapped] = useState(false);
  const [persistWarning, setPersistWarning] = useState<string | null>(null);
  const [adminPw, setAdminPw] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<{ ok: boolean; message: string } | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
            Validation report
          </h2>
          <Chip tone={report.usable ? (canAdjust ? "good" : "warn") : "warn"}>
            {!report.usable
              ? "Cannot load"
              : canAdjust
              ? "Ready — seasonal adjustment available"
              : "Loads, but no seasonal baseline"}
          </Chip>
        </div>

        {report.usable &&
          parts.map((p) => (
            <div key={p.label} className="mt-4">
              {parts.length > 1 && (
                <div className="text-sm font-bold" style={{ color: T.navy }}>
                  {p.year} · its own source
                </div>
              )}
              <div
                className="mt-1 grid gap-4"
                style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}
              >
                {[
                  ["Rows", int(p.summary.rows)],
                  [
                    "Date range",
                    p.summary.dateFrom && p.summary.dateTo
                      ? `${fmtShort(p.summary.dateFrom)} → ${fmtShort(p.summary.dateTo)}`
                      : "—",
                  ],
                  ["History", `${int(p.summary.historyDays)} days`],
                  ["Segments", int(p.summary.cells)],
                  ["Campaigns", int(p.summary.campaigns)],
                  ["Missing days", int(p.summary.missingDates)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="text-xs uppercase" style={eyebrow}>
                      {k}
                    </div>
                    <div className="text-lg font-bold" style={{ color: T.ink }}>
                      {v}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        {report.usable && parts.length > 1 && (
          <p className="mt-3 text-xs" style={{ color: T.soft, lineHeight: 1.6 }}>
            Each school year is kept as its own source and shown when that year is chosen. They are never
            joined, so no year is compared against a different population as if it were last year.
          </p>
        )}

        {report.usable && !canAdjust && lacking && (
          <div
            className="mt-4 rounded-md px-4 py-3 text-sm"
            style={{ border: "1px solid #F2D79A", background: T.cautionBg, lineHeight: 1.6 }}
          >
            <b style={{ color: T.caution }}>No seasonal baseline.</b> The dashboard compares each period
            against the same calendar window a year earlier, so it needs {HISTORY_NEEDED} days of
            history and {lacking.year} has {int(lacking.summary.historyDays)}. It will load, but every seasonally-adjusted
            figure will report no baseline and you will see raw levels only — which for K-12 data means
            September will look like a triumph and July like a collapse, regardless of what marketing
            did. Getting the full history is the highest-value thing to ask for.
          </div>
        )}

        {report.usable && report.summary.metricsMissing.length > 0 && (
          <p className="mt-3 text-xs" style={{ color: T.soft, lineHeight: 1.6 }}>
            <b style={{ color: T.ink }}>Metrics unavailable:</b>{" "}
            {report.summary.metricsMissing
              .map((m) => METRIC_LABEL[m as keyof typeof METRIC_LABEL] ?? m)
              .join(", ")}
            . Views that depend on them will show a not-tracked state rather than a zero.
          </p>
        )}
      </Card>

      {report.findings.length > 0 && (
        <Card className="p-6">
          <h3 className="text-base font-bold" style={{ color: T.ink }}>
            {report.findings.length} finding{report.findings.length === 1 ? "" : "s"}
          </h3>
          <ul className="mt-3 flex flex-col gap-3">
            {report.findings.map((f, i) => (
              <li key={i} style={{ borderLeft: `3px solid ${TONE[f.severity].color}`, paddingLeft: 10 }}>
                <div className="flex items-center gap-2">
                  <span
                    className="text-xs font-bold uppercase"
                    style={{ color: TONE[f.severity].color, letterSpacing: "0.05em" }}
                  >
                    {TONE[f.severity].label}
                  </span>
                  <code className="text-xs" style={{ color: T.muted }}>
                    {f.file}
                  </code>
                </div>
                <div className="text-sm font-semibold mt-0.5" style={{ color: T.ink, lineHeight: 1.45 }}>
                  {f.message}
                </div>
                {f.action && (
                  <div className="text-xs mt-0.5" style={{ color: T.soft, lineHeight: 1.55 }}>
                    {f.action}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {report.usable && report.sources.length > 0 && (
        <Card className="p-6">
          <h3 className="text-base font-bold" style={{ color: T.ink }}>
            Preview in this tab
          </h3>
          <button
            onClick={() => {
              preview(report.sources);
              setSwapped(true);
              if (raw) {
                const r = saveImport(raw);
                setPersistWarning(r.ok ? null : r.reason ?? null);
              }
            }}
            className="mt-2 rounded px-4 py-2 text-sm font-bold"
            style={{ color: T.surface, background: swapped ? T.good : T.blue }}
          >
            {swapped ? "Previewing this data" : "Preview in this tab"}
          </button>
          <p className="mt-2 text-sm" style={{ color: T.soft, lineHeight: 1.6 }}>
            Replaces the dashboard's data in this tab only. Nothing is uploaded, and choosing Sample
            or Live in the rail leaves the preview. The gate thresholds (minimum sample and activity
            volume) were calibrated against synthetic magnitudes, so expect to re-tune them against
            the real noise floor before trusting any verdict.
          </p>
          {persistWarning && (
            <p className="mt-2 text-xs" style={{ color: T.warn, lineHeight: 1.6 }}>
              {persistWarning}
            </p>
          )}

          {raw && (
            <div className="mt-5 pt-4" style={{ borderTop: `1px solid ${T.border}` }}>
              <h3 className="text-base font-bold" style={{ color: T.ink }}>
                Publish as Live
              </h3>
              <p className="mt-1 text-xs" style={{ color: T.soft, lineHeight: 1.6 }}>
                Replaces what Live shows for everyone with the Live password. The data goes to a
                private store on the dashboard's host — never to the public repository.
              </p>
              <form
                className="mt-2 flex flex-wrap items-center gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!adminPw || publishing) return;
                  setPublishing(true);
                  setPublished(null);
                  const r = await publishLive(raw, adminPw);
                  setPublishing(false);
                  if (!r.ok) {
                    setPublished({ ok: false, message: r.message });
                    return;
                  }
                  setAdminPw("");
                  setPublished({
                    ok: true,
                    message: `Published ${fmtShort(r.publishedAt.slice(0, 10))}. The dashboard is now on Live.`,
                  });
                  void toLive();
                }}
              >
                <input
                  type="password"
                  value={adminPw}
                  onChange={(e) => setAdminPw(e.target.value)}
                  aria-label="Publish password"
                  placeholder="Publish password"
                  autoComplete="off"
                  className="px-2.5 text-sm"
                  style={{ ...fieldStyle, height: 34 }}
                />
                <button
                  type="submit"
                  disabled={!adminPw || publishing}
                  className="rounded-md px-4 py-2 text-sm font-bold"
                  style={{
                    color: adminPw && !publishing ? T.surface : T.faint,
                    background: adminPw && !publishing ? T.navy : T.border,
                    cursor: adminPw && !publishing ? "pointer" : "not-allowed",
                  }}
                >
                  {publishing ? "Publishing…" : "Publish as Live"}
                </button>
              </form>
              {published && (
                <p className="mt-2 text-xs" style={{ color: published.ok ? T.good : T.warn, lineHeight: 1.6 }}>
                  {published.message}
                </p>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/* The exports Product Marketing already keeps, loaded in the shape they are
   actually kept in. Re-keying them into CSV every week is a step that would
   eventually be skipped, and every format here is unambiguous enough to
   read directly.

   The weekly report changes every week and the rest rarely does, so any file
   left unchosen can be kept from what Live already holds: a weekly update is
   then one file pick, and still goes through the full validation. */
function EdwinImport({
  onReport,
}: {
  onReport: (report: LoadReport, raw: InputFiles) => void;
}) {
  const [usage, setUsage] = useState<File | undefined>();
  const [book, setBook] = useState<File | undefined>();
  const [weekly, setWeekly] = useState<File[]>([]);
  const [keepLive, setKeepLive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const parsedUsage = usage ? usageFromMarkdown(decodeText(await usage.arrayBuffer())) : null;
      if (usage && !parsedUsage) {
        setError(
          "No weekly table found in that file. It needs a markdown table with a week-start column and a weekly engaged/active teacher column."
        );
        return;
      }
      // The workbook as .xlsx, or the same sheet saved as CSV.
      const isCsv = !!book && /.csv$/i.test(book.name);
      const parsedCamp = !book
        ? null
        : isCsv
        ? campaignsFromStackedCsv(decodeText(await book.arrayBuffer()))
        : await campaignsFromWorkbook(await book.arrayBuffer());
      if (book && isCsv && !parsedCamp) {
        setError(
          "No campaign header found in that CSV. It needs a row with Channel, Date Sent, Name and Metrics columns, as the Marketing Communications Metrics sheet has."
        );
        return;
      }

      // The weekly report: the workbook, or its tabs saved as CSV.
      let edu: InputFiles["edu"];
      if (weekly.length) {
        const xlsx = weekly.find((f) => /\.xlsx$/i.test(f.name));
        const found = xlsx
          ? await eduFromWorkbook(await xlsx.arrayBuffer())
          : eduFromCsvs(await Promise.all(weekly.map(async (f) => decodeText(await f.arrayBuffer()))));
        if (!found.files) {
          setError(
            "No User Adoption tab found among those files. The weekly report needs tab 2 — the one with Total Teachers Licensed — at least."
          );
          return;
        }
        edu = found.files;
      }

      let input: InputFiles = {
        dailyFacts: parsedUsage ? "edwin" : undefined,
        campaigns: parsedCamp ? "edwin" : undefined,
        edu,
        parsed: {
          facts: parsedUsage?.rows,
          campaigns: parsedCamp?.campaigns,
        },
        label: "Edwin export",
      };

      // Anything not chosen comes from Live, exactly as it was published.
      const missing = !usage || !book || !weekly.length;
      if (keepLive && missing) {
        const pw = storedLivePassword();
        if (!pw) {
          setError("Open Live once with its password so its data can fill the files not chosen, or choose every file.");
          return;
        }
        const live = await fetchLiveInput(pw);
        if (live.kind !== "ready") {
          setError(`Could not read Live to fill the files not chosen: ${live.message}`);
          return;
        }
        const l = live.input;
        input = {
          ...input,
          dailyFacts: input.dailyFacts ?? l.dailyFacts,
          campaigns: input.campaigns ?? l.campaigns,
          reach: l.reach,
          releases: l.releases,
          edu: input.edu ?? l.edu,
          parsed: {
            facts: parsedUsage ? parsedUsage.rows : l.parsed?.facts,
            campaigns: parsedCamp ? parsedCamp.campaigns : l.parsed?.campaigns,
            reach: l.parsed?.reach,
            releases: l.parsed?.releases,
          },
        };
      }
      onReport(buildInput(input), input);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read those files.");
    } finally {
      setBusy(false);
    }
  };

  const chosen = !!usage || !!book || weekly.length > 0;
  const ready = keepLive ? chosen : !!book && (!!usage || weekly.length > 0);

  const slots = [
    {
      label: "Weekly report for EDU · 2026/27",
      hint: "Edwin Weekly Data Update for EDU — the .xlsx, or its tabs saved as .csv (choose them all at once)",
      accept: ".xlsx,.csv",
      multiple: true,
      names: weekly.map((f) => f.name),
      set: (fs: File[]) => setWeekly(fs),
    },
    {
      label: "Weekly usage rollup · 2025/26",
      hint: "Edwin Metrics — markdown table with Week Starting and Weekly Engaged Teachers",
      accept: ".md,.markdown,.txt,.csv",
      multiple: false,
      names: usage ? [usage.name] : [],
      set: (fs: File[]) => setUsage(fs[0]),
    },
    {
      label: "Campaign workbook",
      hint: "Marketing Communications Metrics — the .xlsx workbook, or the sheet saved as .csv",
      accept: ".xlsx,.csv",
      multiple: false,
      names: book ? [book.name] : [],
      set: (fs: File[]) => setBook(fs[0]),
    },
  ];

  return (
    <div>
      <p className="text-sm" style={{ color: T.soft, lineHeight: 1.6 }}>
        Takes the files as they are. Each school year becomes its own source: 2025/26 from the usage
        rollup, 2026/27 from the weekly report for EDU. Campaigns apply to both.
      </p>

      <div className="mt-4 flex flex-col gap-3">
        {slots.map((f) => (
          <div key={f.label} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold flex flex-wrap items-center gap-1.5" style={{ color: T.ink }}>
                {f.label}
                {f.names.length === 1 && <Chip tone="good">{f.names[0]}</Chip>}
                {f.names.length > 1 && <Chip tone="good">{f.names.length} files</Chip>}
              </div>
              <div className="text-xs" style={{ color: T.muted }}>
                {f.hint}
              </div>
            </div>
            <label
              className="rounded-md px-3 py-1.5 text-xs font-bold cursor-pointer shrink-0"
              style={{ color: T.surface, background: T.blue }}
            >
              Choose file{f.multiple ? "s" : ""}
              <input
                type="file"
                accept={f.accept}
                multiple={f.multiple}
                className="hidden"
                onChange={(e) => f.set(Array.from(e.target.files ?? []))}
              />
            </label>
          </div>
        ))}
      </div>

      <label className="mt-4 flex items-start gap-2 text-sm" style={{ color: T.ink }}>
        <input type="checkbox" checked={keepLive} onChange={(e) => setKeepLive(e.target.checked)} className="mt-1" />
        <span>
          Keep the rest from Live
          <span className="block text-xs" style={{ color: T.muted }}>
            Any file not chosen is taken from what Live holds now, so publishing this week's report keeps
            2025/26 and the campaigns as they are.
          </span>
        </span>
      </label>

      <div className="mt-4 flex items-center gap-3">
        <button
          disabled={!ready || busy}
          onClick={run}
          className="rounded-md px-4 py-2 text-sm font-bold"
          style={{
            color: ready && !busy ? T.surface : T.faint,
            background: ready && !busy ? T.blue : T.border,
            cursor: ready && !busy ? "pointer" : "not-allowed",
          }}
        >
          {busy ? "Reading…" : "Load and validate"}
        </button>
        {!ready && (
          <span className="text-xs" style={{ color: T.muted }}>
            {keepLive ? "Choose at least one file." : "Needs the campaign workbook and at least one usage file."}
          </span>
        )}
      </div>
      {error && (
        <p className="mt-2 text-xs" style={{ color: T.warn, lineHeight: 1.6 }}>
          {error}
        </p>
      )}
    </div>
  );
}

export default function DataImport() {
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [report, setReport] = useState<LoadReport | null>(null);
  // Keep the raw text so a successful import can be persisted for the session.
  const [raw, setRaw] = useState<InputFiles | null>(null);
  const [busy, setBusy] = useState(false);
  const { label, mode, live, toSample } = useDataSource();
  const [origin, setOrigin] = useState("");
  // Remounts the report for each new result, so its Preview / Publish state
  // never carries over from the previous one.
  const [reportKey, setReportKey] = useState(0);
  const showReport = (r: LoadReport, input: InputFiles, from: string) => {
    setReport(r);
    setRaw(input);
    setOrigin(from);
    setReportKey((k) => k + 1);
    requestAnimationFrame(() => document.getElementById("validation-report")?.scrollIntoView({ behavior: "smooth" }));
  };

  const ready = TABLES.filter((t) => t.required).every((t) => files[t.file]);

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-6">
        <h2 className="text-lg font-bold" style={{ color: T.ink, lineHeight: "24px" }}>
          Current source
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-lg font-bold" style={{ color: T.ink }}>
            {/* The synthetic source sits underneath an unloaded Live; never name it as Live's. */}
            {mode === "live" && live.status !== "ready" ? "No live data loaded" : label}
          </span>
          <Chip tone={mode === "sample" ? "muted" : mode === "live" ? "good" : "warn"}>
            {mode === "sample"
              ? "Sample"
              : mode === "preview"
              ? "Preview — unpublished"
              : live.status === "ready"
              ? `Live${live.publishedAt ? ` · published ${fmtShort(live.publishedAt.slice(0, 10))}` : ""}`
              : "Live — not loaded"}
          </Chip>
          {mode !== "sample" && (
            <button
              onClick={() => {
                toSample();
                setReport(null);
                setRaw(null);
                setFiles({});
              }}
              className="phia-ghost rounded-md px-2 py-1 text-xs font-bold"
              style={{ color: T.blue, border: `1px solid ${T.blue}`, background: T.surface }}
            >
              Switch to Sample
            </button>
          )}
        </div>
        {mode === "live" && live.status !== "ready" && live.message && (
          <p className="mt-2 text-xs" style={{ color: T.warn, lineHeight: 1.6 }}>
            {live.message}
          </p>
        )}
        <p className="mt-2 text-sm" style={{ color: T.soft, lineHeight: 1.6 }}>
          Files are read in your browser. <b style={{ color: T.ink }}>Preview</b> keeps them in this
          tab's session storage — nothing is uploaded, it survives a reload, and it is discarded when
          you close the tab. <b style={{ color: T.ink }}>Publish as Live</b> sends the parsed exports
          to a private, password-protected store so anyone with the Live password sees them. Neither
          ever touches this repository, which is public, so real Edwin numbers must not be committed
          to it.
        </p>
      </Card>

      <h2 className="mt-2 text-xs font-bold uppercase" style={eyebrow}>
        Get data in — choose one
      </h2>

      <Collapsible
        title="Load your Edwin exports"
        summary="This year's weekly report for EDU, the 2025/26 usage .md and the campaign .xlsx, exactly as you keep them."
        badge={<Chip tone="blue">No conversion needed</Chip>}
        defaultOpen
      >
        <EdwinImport onReport={(r, input) => showReport(r, input, "your Edwin exports")} />
      </Collapsible>

      <Collapsible
        title="Manual data"
        summary="Change, add or remove weekly usage, campaigns and releases by hand — no file needed."
        badge={<Chip tone="muted">Starts from Live</Chip>}
      >
        <ManualEditor onReport={(r, input) => showReport(r, input, "manual edits")} />
      </Collapsible>

      <Collapsible
        title="Load generic CSV"
        summary="For a segmented export from Power BI, in the column contract below. Templates included."
        badge={<Chip tone="muted">4 files · 2 required</Chip>}
      >
        <div className="flex flex-col gap-3">
          {TABLES.map((t) => (
            <TableCard
              key={t.file}
              spec={t}
              file={files[t.file]}
              onPick={(f) => {
                setFiles((prev) => ({ ...prev, [t.file]: f }));
                setReport(null);
              }}
            />
          ))}

          <div className="flex items-center gap-3">
            <button
              disabled={!ready || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const read = async (f?: File) => (f ? decodeText(await f.arrayBuffer()) : undefined);
                  const input: InputFiles = {
                    dailyFacts: await read(files[DAILY_FACTS.file]),
                    campaigns: await read(files[CAMPAIGNS_TABLE.file]),
                    reach: await read(files[CAMPAIGN_REACH.file]),
                    releases: await read(files[RELEASES_TABLE.file]),
                    label: "Imported CSV",
                  };
                  showReport(buildInput(input), input, "generic CSV");
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-md px-4 py-2 text-sm font-bold"
              style={{
                color: ready && !busy ? T.surface : T.faint,
                background: ready && !busy ? T.blue : T.border,
                cursor: ready && !busy ? "pointer" : "not-allowed",
              }}
            >
              {busy ? "Validating…" : "Validate"}
            </button>
            {!ready && (
              <span className="text-xs" style={{ color: T.muted }}>
                daily_facts.csv and campaigns.csv are both required.
              </span>
            )}
          </div>

        </div>
      </Collapsible>

      {report && (
        <div id="validation-report" className="flex flex-col gap-2" style={{ scrollMarginTop: 16 }}>
          <div className="text-xs font-bold uppercase" style={eyebrow}>
            Result · from {origin}
          </div>
          <Report key={reportKey} report={report} raw={raw} />
        </div>
      )}
    </div>
  );
}

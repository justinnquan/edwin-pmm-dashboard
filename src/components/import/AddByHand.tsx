/* ===========================================================================
   /components/import — STEP 2 · ADD BY HAND
   For a number with no file, a send with no export (a webinar, an in-app
   message, a conference), or a day off the fixed calendar doesn't know.
   Everything entered here is marked "By hand" wherever it shows.
=========================================================================== */
import { useState } from "react";
import { T } from "../../theme/tokens";
import { Card, Chip, fieldStyle } from "../primitives";
import type { Audience, CalendarEvent, ManualWeek, Region, SendRecord, SendTool } from "../../data/schema";
import { REGIONS, REGION_LABEL } from "../../analytics/impact";
import { AUDIENCES, AUDIENCE_LABEL, type WeekRowView } from "../../analytics/importView";
import { int } from "../../analytics/format";
import { fmtShort } from "../../lib/dates";
import { hashId } from "../../data/file/grid";

type Mode = "week" | "send" | "day";

const label = { fontFamily: T.fontUI, fontSize: 12, color: T.soft };
const field = { ...fieldStyle, fontSize: 15, padding: "8px 10px", minHeight: 42, borderRadius: 6, width: "100%" };
const TOOLS: SendTool[] = ["Pardot", "Yesware", "In-app", "Webinar", "Other"];

const numOrNull = (v: string): number | null => {
  const n = Number(v.replace(/[,\s]/g, ""));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};

function Seg({ mode, set }: { mode: Mode; set: (m: Mode) => void }) {
  const opts: [Mode, string][] = [
    ["week", "A week's numbers"],
    ["send", "A campaign send"],
    ["day", "A day off"],
  ];
  return (
    <div role="group" aria-label="What to add" className="flex gap-1 rounded-lg p-1" style={{ background: T.subtle }}>
      {opts.map(([m, l]) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => set(m)}
          className="rounded-md px-3.5 text-sm font-semibold"
          style={{ minHeight: 40, border: "none", background: mode === m ? T.surface : "transparent", color: mode === m ? T.navy : T.soft }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function AddByHand({
  weeks,
  courses,
  boards,
  onWeek,
  onSend,
  onDay,
  days,
  onRemoveDay,
}: {
  weeks: WeekRowView[];
  courses: string[];
  boards: string[];
  onWeek: (w: ManualWeek) => void;
  onSend: (s: SendRecord) => void;
  onDay: (e: CalendarEvent) => void;
  days: readonly CalendarEvent[];
  onRemoveDay: (e: CalendarEvent) => void;
}) {
  const [mode, setMode] = useState<Mode>("week");
  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold" style={{ color: T.ink }}>
            2 · Add by hand
          </h2>
          <p className="mt-1 text-sm" style={{ color: T.soft, lineHeight: 1.5 }}>
            For a number you have but no file for, or a send with no export (a webinar, an in-app message, a conference).
            Hand-entered values are marked as such everywhere they show.
          </p>
        </div>
        <Seg mode={mode} set={setMode} />
      </div>
      {mode === "week" && <WeekForm weeks={weeks} onWeek={onWeek} />}
      {mode === "send" && <SendForm courses={courses} boards={boards} onSend={onSend} />}
      {mode === "day" && <DayForm boards={boards} onDay={onDay} days={days} onRemove={onRemoveDay} />}
    </section>
  );
}

function WeekForm({ weeks, onWeek }: { weeks: WeekRowView[]; onWeek: (w: ManualWeek) => void }) {
  const blank = { week: "", wau: "", activeYtd: "", loggedIn: "", classroomTeachers: "" };
  const [f, setF] = useState(blank);
  const [override, setOverride] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fields: [keyof typeof blank, string, string, string][] = [
    ["week", "Week starting (Sunday)", "date", "Power BI week"],
    ["wau", "Weekly active teachers", "text", "Power BI · Active Users (Ontario)"],
    ["activeYtd", "Active this school year", "text", "Power BI · Active Users (Ontario)"],
    ["loggedIn", "Logged-in teachers", "text", "Power BI · Board Level Data (Ontario)"],
    ["classroomTeachers", "Classroom teachers", "text", "Power BI · Board Level Data (Ontario)"],
  ];
  const add = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.week)) return setErr("Choose the Sunday the week starts.");
    if (new Date(f.week + "T00:00:00Z").getUTCDay() !== 0) return setErr("Power BI weeks start on a Sunday. Choose that Sunday.");
    const w: ManualWeek = {
      week: f.week,
      wau: numOrNull(f.wau),
      activeYtd: numOrNull(f.activeYtd),
      loggedIn: numOrNull(f.loggedIn),
      classroomTeachers: numOrNull(f.classroomTeachers),
      override: override || undefined,
    };
    if ([w.wau, w.activeYtd, w.loggedIn, w.classroomTeachers].every((v) => v == null)) return setErr("Enter at least one number.");
    setErr(null);
    onWeek(w);
    setF(blank);
    setOverride(false);
  };
  return (
    <Card className="p-5 flex flex-col gap-4">
      <div className="grid gap-3.5 items-end" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
        {fields.map(([k, l, type, from]) => (
          <label key={k} className="flex flex-col gap-1" style={label}>
            {l}
            <input
              type={type}
              inputMode={type === "text" ? "numeric" : undefined}
              value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
              style={field}
            />
            <span style={{ fontSize: 11, color: T.muted }}>{from}</span>
          </label>
        ))}
        <button
          type="button"
          onClick={add}
          className="rounded-md px-4 font-bold"
          style={{ minHeight: 44, border: "none", background: T.blue, color: T.surface, alignSelf: "center" }}
        >
          {override ? "Save week" : "Add week"}
        </button>
      </div>
      {override && (
        <p className="text-xs" style={{ color: T.caution }}>
          Editing a week a file already has: your values will replace the file's for that week, marked "By hand".
        </p>
      )}
      {err && (
        <p className="text-sm" style={{ color: T.warn }}>
          {err}
        </p>
      )}
      {weeks.length > 0 && (
        <div style={{ overflowX: "auto", maxHeight: 360 }}>
          <table className="phia-table" style={{ width: "100%", minWidth: 760, fontSize: 15 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Week starting</th>
                <th style={{ textAlign: "right" }}>Weekly active</th>
                <th style={{ textAlign: "right" }}>Active this year</th>
                <th style={{ textAlign: "right" }}>Logged in</th>
                <th style={{ textAlign: "right" }}>Classroom teachers</th>
                <th style={{ textAlign: "left" }}>From</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {weeks.map((r) => (
                <tr key={r.week} style={{ fontVariantNumeric: "tabular-nums", background: r.from === "By hand" ? "#FFFBF3" : undefined }}>
                  <td style={{ fontWeight: 600 }}>
                    {fmtShort(r.week)}
                    {!r.complete && (
                      <span className="ml-2">
                        <Chip tone="muted">In progress</Chip>
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>{int(r.wau)}</td>
                  <td style={{ textAlign: "right" }}>{int(r.activeYtd)}</td>
                  <td style={{ textAlign: "right" }}>{r.loggedIn == null ? "—" : int(r.loggedIn)}</td>
                  <td style={{ textAlign: "right" }}>{r.classroomTeachers == null ? "—" : int(r.classroomTeachers)}</td>
                  <td>
                    <Chip tone={r.from === "File" ? "blue" : "warn"}>{r.from}</Chip>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      onClick={() => {
                        const s = (v: number | null) => (v == null ? "" : String(v));
                        setF({ week: r.week, wau: s(r.wau), activeYtd: s(r.activeYtd), loggedIn: s(r.loggedIn), classroomTeachers: s(r.classroomTeachers) });
                        setOverride(r.from === "File");
                      }}
                      className="rounded-md px-2.5 text-sm"
                      style={{ minHeight: 36, border: `1px solid ${T.faint}`, background: T.surface }}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function SendForm({ courses, boards, onSend }: { courses: string[]; boards: string[]; onSend: (s: SendRecord) => void }) {
  const blank = { date: "", name: "", tool: "Webinar" as SendTool, region: "ontario" as Region, audience: "" as Audience | "", boards: [] as string[], course: "", delivered: "", opened: "", clicked: "" };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    if (!f.name.trim()) return setErr("Give the send a name.");
    if (!f.date) return setErr("Add the date it was sent.");
    setErr(null);
    const extra: Record<string, string> = { "Entered by hand": "Yes" };
    onSend({
      id: "hand:" + hashId(`${f.name}|${f.date}|${Date.now()}`),
      name: f.name.trim(),
      tool: f.tool,
      date: f.date,
      region: f.region,
      audience: f.audience || undefined,
      boards: f.audience === "chosen-boards" ? f.boards : undefined,
      featuredCourse: f.course || undefined,
      delivered: numOrNull(f.delivered),
      opened: numOrNull(f.opened),
      clicked: numOrNull(f.clicked),
      extra,
      from: "hand",
    });
    setF(blank);
  };
  const sel = { ...field, background: T.surface };
  return (
    <Card className="p-5 flex flex-col gap-4">
      <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
        <label className="flex flex-col gap-1" style={label}>
          Date sent
          <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} style={field} />
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Name
          <input type="text" placeholder="e.g. Math launch" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={field} />
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Tool
          <select value={f.tool} onChange={(e) => setF({ ...f, tool: e.target.value as SendTool })} style={sel}>
            {TOOLS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Region
          <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value as Region })} style={sel}>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {REGION_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Sent to
          <select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value as Audience | "" })} style={sel}>
            <option value="">Choose…</option>
            {AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABEL[a]}
              </option>
            ))}
          </select>
        </label>
        {f.audience === "chosen-boards" && (
          <label className="flex flex-col gap-1" style={label}>
            Boards
            <select
              multiple
              size={5}
              value={f.boards}
              onChange={(e) => setF({ ...f, boards: Array.from(e.target.selectedOptions, (o) => o.value) })}
              style={{ ...sel, minHeight: 120 }}
            >
              {boards.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1" style={label}>
          Featured course
          <select value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })} style={sel}>
            <option value="">None</option>
            {courses.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {(["delivered", "opened", "clicked"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1" style={label}>
            {k[0].toUpperCase() + k.slice(1)}
            <input type="text" inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} style={field} />
          </label>
        ))}
      </div>
      {err && (
        <p className="text-sm" style={{ color: T.warn }}>
          {err}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" style={{ color: T.soft, maxWidth: 720 }}>
          "Sent to" and "Featured course" decide which checks the Campaigns page runs: chosen boards are compared with the
          rest, and a featured course gets its own before-and-after.
        </p>
        <button type="button" onClick={add} className="rounded-md px-4 font-bold" style={{ minHeight: 44, border: "none", background: T.blue, color: T.surface }}>
          Add send
        </button>
      </div>
    </Card>
  );
}

function DayForm({
  boards,
  onDay,
  days,
  onRemove,
}: {
  boards: string[];
  onDay: (e: CalendarEvent) => void;
  days: readonly CalendarEvent[];
  onRemove: (e: CalendarEvent) => void;
}) {
  const blank = { date: "", end: "", name: "PA day", kind: "pa-day" as CalendarEvent["kind"], boards: [] as string[], all: true };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    if (!f.date) return setErr("Choose the date.");
    if (!f.name.trim()) return setErr("Name it, e.g. PA day.");
    if (f.end && f.end < f.date) return setErr("The last day is before the first.");
    setErr(null);
    onDay({
      date: f.date,
      end: f.end && f.end !== f.date ? f.end : undefined,
      name: f.name.trim(),
      kind: f.kind,
      boards: f.all ? undefined : f.boards,
      from: "hand",
    });
    setF(blank);
  };
  const sel = { ...field, background: T.surface };
  const fixed = days.filter((d) => d.from === "fixed");
  const hand = days.filter((d) => d.from === "hand");
  return (
    <Card className="p-5 flex flex-col gap-4">
      <div className="grid gap-3.5 items-end" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
        <label className="flex flex-col gap-1" style={label}>
          First day
          <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} style={field} />
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Last day (if more than one)
          <input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} style={field} />
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Name
          <input type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={field} />
        </label>
        <label className="flex flex-col gap-1" style={label}>
          Kind
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as CalendarEvent["kind"] })} style={sel}>
            <option value="pa-day">PA day</option>
            <option value="holiday">Holiday</option>
            <option value="break">Break</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm" style={{ color: T.ink, minHeight: 42 }}>
          <input type="checkbox" checked={f.all} onChange={(e) => setF({ ...f, all: e.target.checked })} />
          Every board
        </label>
        {!f.all && (
          <label className="flex flex-col gap-1" style={label}>
            Boards
            <select multiple size={5} value={f.boards} onChange={(e) => setF({ ...f, boards: Array.from(e.target.selectedOptions, (o) => o.value) })} style={{ ...sel, minHeight: 120 }}>
              {boards.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
        )}
        <button type="button" onClick={add} className="rounded-md px-4 font-bold" style={{ minHeight: 44, border: "none", background: T.blue, color: T.surface }}>
          Add day
        </button>
      </div>
      {err && (
        <p className="text-sm" style={{ color: T.warn }}>
          {err}
        </p>
      )}
      <div className="text-sm" style={{ color: T.soft, lineHeight: 1.6 }}>
        <b style={{ color: T.ink }}>Already on the calendar</b> (2026–27 KPR instructional calendar, the one CST's tracker uses):{" "}
        {fixed.map((d) => `${d.name} ${fmtShort(d.date)}${d.end ? `–${fmtShort(d.end)}` : ""}`).join(" · ")}
      </div>
      {hand.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {hand.map((d) => (
            <li key={`${d.date}|${d.name}`} className="flex flex-wrap items-center gap-2 text-sm">
              <Chip tone="warn">By hand</Chip>
              <span>
                {d.name}, {fmtShort(d.date)}
                {d.end ? ` – ${fmtShort(d.end)}` : ""}
                {d.boards?.length ? ` · ${d.boards.join(", ")}` : " · every board"}
              </span>
              <button type="button" onClick={() => onRemove(d)} className="text-sm underline" style={{ color: T.warn, background: "none", border: "none" }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

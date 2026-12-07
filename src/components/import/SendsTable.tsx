/* ===========================================================================
   /components/import — ONE-OFF SENDS FOUND, and THE ONBOARDING DRIP
   The Campaigns block of Data Import. Every rate and status shown comes from
   /analytics/importView; this file only renders and reports edits upward.
=========================================================================== */
import { Fragment, useState } from "react";
import { T } from "../../theme/tokens";
import { Card, Chip, fieldStyle } from "../primitives";
import type { Audience, DripSnapshot, Region, SendRecord } from "../../data/schema";
import { REGIONS, REGION_LABEL, regionOf } from "../../analytics/impact";
import {
  AUDIENCES,
  AUDIENCE_LABEL,
  dripRows,
  sendRows,
  type SendStatus,
} from "../../analytics/importView";
import { int, pctAbs } from "../../analytics/format";
import { fmtShort } from "../../lib/dates";

const STATUS_TONE: Record<SendStatus, "good" | "warn"> = {
  Ready: "good",
  "Needs a date": "warn",
  "Needs who it went to": "warn",
  "Needs boards": "warn",
};

const cell = { padding: "10px 8px", verticalAlign: "top" as const };
const input = { ...fieldStyle, fontSize: 14, padding: "6px 8px", minHeight: 36, borderRadius: 6 };

export function SendsTable({
  sends,
  courses,
  boards,
  onEdit,
  onRemove,
}: {
  sends: readonly SendRecord[];
  courses: string[];
  boards: string[];
  onEdit: (id: string, patch: Partial<SendRecord>) => void;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = sendRows(sends);
  if (!rows.length)
    return (
      <p className="text-sm" style={{ color: T.muted }}>
        No one-off sends yet. Drop a Pardot email report or a Yesware step export above, or add a send by hand.
      </p>
    );
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="phia-table" style={{ width: "100%", minWidth: 1080, fontSize: 15 }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left" }}>Send</th>
            <th style={{ textAlign: "left" }}>Tool</th>
            <th style={{ textAlign: "left" }}>Date sent</th>
            <th style={{ textAlign: "left" }}>Region · sent to</th>
            <th style={{ textAlign: "left" }}>Featured course</th>
            <th style={{ textAlign: "right" }}>Delivered</th>
            <th style={{ textAlign: "right" }}>Opened</th>
            <th style={{ textAlign: "right" }}>Clicked / replied</th>
            <th style={{ textAlign: "left" }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = r.send;
            const isOpen = open === s.id;
            return (
              <Fragment key={s.id}>
                <tr style={{ background: isOpen ? T.subtle : undefined, fontVariantNumeric: "tabular-nums" }}>
                  <td style={cell}>
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : s.id)}
                      aria-expanded={isOpen}
                      className="text-left"
                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", color: T.ink }}
                    >
                      <div style={{ fontWeight: 600 }}>{s.name}</div>
                      {s.subject && <div style={{ fontSize: 13, color: T.muted }}>{s.subject}</div>}
                      {s.from === "hand" && <Chip tone="warn">By hand</Chip>}
                    </button>
                  </td>
                  <td style={cell}>{s.tool}</td>
                  <td style={cell}>
                    <input
                      type="date"
                      aria-label={`Date sent for ${s.name}`}
                      value={s.date ?? ""}
                      onChange={(e) => onEdit(s.id, { date: e.target.value || undefined })}
                      style={{ ...input, width: 150, borderColor: s.date ? T.faint : T.caution }}
                    />
                  </td>
                  <td style={cell}>
                    <select
                      aria-label={`Region ${s.name} went to`}
                      value={regionOf(s)}
                      onChange={(e) => onEdit(s.id, { region: e.target.value as Region })}
                      style={{ ...input, marginBottom: 6 }}
                    >
                      {REGIONS.map((r) => (
                        <option key={r} value={r}>
                          {REGION_LABEL[r]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Who ${s.name} went to`}
                      value={s.audience ?? ""}
                      onChange={(e) => onEdit(s.id, { audience: (e.target.value || undefined) as Audience | undefined })}
                      style={{ ...input, borderColor: s.audience ? T.faint : T.caution }}
                    >
                      <option value="">Choose…</option>
                      {AUDIENCES.map((a) => (
                        <option key={a} value={a}>
                          {AUDIENCE_LABEL[a]}
                        </option>
                      ))}
                    </select>
                    {s.lists?.length ? (
                      <div style={{ fontSize: 12, color: T.muted, paddingTop: 3, maxWidth: 230 }}>
                        Pardot list: {s.lists.join(", ")}
                      </div>
                    ) : s.tool === "Pardot" && s.from === "file" ? (
                      <div style={{ fontSize: 12, color: T.muted, paddingTop: 3, maxWidth: 230 }}>
                        From the email's name: "Teacher" sends go to the master teacher list (logged-in teachers).
                      </div>
                    ) : s.tool === "Yesware" ? (
                      <div style={{ fontSize: 12, color: T.muted, paddingTop: 3, maxWidth: 230 }}>
                        {s.audience
                          ? "Yesware campaigns are read as going to Ontario principals; change it here if one didn't."
                          : "Yesware exports don't say who it went to."}
                      </div>
                    ) : null}
                    {s.audience === "chosen-boards" && (
                      <select
                        multiple
                        aria-label={`Boards ${s.name} went to`}
                        value={s.boards ?? []}
                        onChange={(e) => onEdit(s.id, { boards: Array.from(e.target.selectedOptions, (o) => o.value) })}
                        size={5}
                        style={{ ...input, marginTop: 6, width: 260, borderColor: s.boards?.length ? T.faint : T.caution }}
                      >
                        {boards.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td style={cell}>
                    <select
                      aria-label={`Featured course for ${s.name}`}
                      value={s.featuredCourse ?? ""}
                      onChange={(e) => onEdit(s.id, { featuredCourse: e.target.value || undefined })}
                      style={{ ...input, maxWidth: 230 }}
                    >
                      <option value="">None</option>
                      {courses.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td style={{ ...cell, textAlign: "right" }}>{int(s.delivered)}</td>
                  <td style={{ ...cell, textAlign: "right" }}>
                    {int(s.opened)}
                    {r.openRate != null && <div style={{ fontSize: 12, color: T.muted }}>{pctAbs(r.openRate)}</div>}
                  </td>
                  <td style={{ ...cell, textAlign: "right" }}>
                    {int(r.clickCount)} {r.clickLabel === "replied" ? "replies" : ""}
                    {r.clickRate != null && <div style={{ fontSize: 12, color: T.muted }}>{pctAbs(r.clickRate)}</div>}
                    {r.registrations != null && (
                      <div style={{ fontSize: 12, color: T.muted }}>
                        {int(r.registrations)} registered{r.regRate != null ? ` · ${pctAbs(r.regRate)}` : ""}
                      </div>
                    )}
                  </td>
                  <td style={cell}>
                    <Chip tone={STATUS_TONE[r.status]}>{r.status}</Chip>
                  </td>
                </tr>
                {isOpen && (
                  <tr style={{ background: T.subtle }}>
                    <td colSpan={9} style={{ padding: "12px 16px" }}>
                      <div className="grid gap-x-5 gap-y-2.5" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
                        {r.detail.map(([k, v]) => (
                          <div key={k} className="flex flex-col">
                            <span style={{ fontFamily: T.fontUI, fontSize: 11, color: T.muted }}>{k}</span>
                            <span style={{ fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" }}>{v}</span>
                          </div>
                        ))}
                      </div>
                      {s.from === "hand" && (
                        <button
                          type="button"
                          onClick={() => onRemove(s.id)}
                          className="mt-3 rounded-md px-3 py-1.5 text-sm font-bold"
                          style={{ color: T.warn, border: `1px solid ${T.warn}`, background: T.surface }}
                        >
                          Remove this send
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const STAGE_COLOUR: Record<string, string> = {
  "Stage 1": "#0B6BAE",
  "Stage 2": "#4E9BD3",
  "Stage 3": "#8CC4EA",
  "Stage 4": "#B9DBF2",
  Completion: T.good,
};

export function DripPanel({ drip }: { drip: readonly DripSnapshot[] }) {
  const d = dripRows(drip);
  if (!d) return null;
  const grid = "170px minmax(0,1fr) 90px 80px 70px 70px 220px";
  return (
    <Card className="p-5 flex flex-col gap-3.5">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold" style={{ color: T.ink }}>
            {d.drip} · always on
          </h3>
          <p className="mt-1 text-sm" style={{ color: T.soft, maxWidth: 760, lineHeight: 1.5 }}>
            The drip export is a running total with no dates, so it isn't one send. Each week's upload is compared with
            the last to get how many went out that week, and the Campaigns page shows that as a steady background next to
            the one-off sends.
          </p>
        </div>
        <span className="self-start">
          <Chip tone={d.first ? "warn" : "good"}>
            {d.first ? "First export: weekly counts start with the next one" : `Exported ${fmtShort(d.asOf)}`}
          </Chip>
        </span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 860 }} className="flex flex-col gap-1">
          <div
            className="grid gap-2.5 pb-1"
            style={{ gridTemplateColumns: grid, fontFamily: T.fontUI, fontSize: 11, color: T.muted, borderBottom: `1px solid ${T.border}` }}
          >
            <span>Email</span>
            <span>Delivered so far</span>
            <span style={{ textAlign: "right" }}>Delivered</span>
            <span style={{ textAlign: "right" }}>Since last</span>
            <span style={{ textAlign: "right" }}>Opened</span>
            <span style={{ textAlign: "right" }}>Clicked</span>
            <span>Who is in this stage</span>
          </div>
          {d.rows.map((r) => (
            <div
              key={r.key}
              className="grid gap-2.5 items-center py-0.5"
              style={{ gridTemplateColumns: grid, borderTop: r.firstOfStage ? `1px solid ${T.subtle}` : "none" }}
            >
              <span className="text-sm" style={{ fontWeight: r.firstOfStage ? 600 : 400 }}>
                {r.label}
              </span>
              <div style={{ height: 14, background: T.subtle, borderRadius: 3 }}>
                <div style={{ height: 14, borderRadius: 3, width: `${r.bar * 100}%`, background: STAGE_COLOUR[r.stage] ?? T.blue }} />
              </div>
              <span className="text-right" style={{ fontFamily: T.fontUI, fontSize: 13 }}>
                {int(r.delivered)}
              </span>
              <span className="text-right" style={{ fontFamily: T.fontUI, fontSize: 13, color: T.muted }}>
                {r.sinceLast == null ? "—" : int(r.sinceLast)}
              </span>
              <span className="text-right" style={{ fontFamily: T.fontUI, fontSize: 13 }}>
                {pctAbs(r.openRate)}
              </span>
              <span className="text-right" style={{ fontFamily: T.fontUI, fontSize: 13 }}>
                {pctAbs(r.clickRate)}
              </span>
              <span className="text-sm" style={{ color: T.soft }}>
                {r.firstOfStage ? r.who : ""}
              </span>
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs" style={{ color: T.muted, lineHeight: 1.5 }}>
        {d.layout === "pardot-automation"
          ? "Opened is HTML opens ÷ delivered (Pardot's automation report counts repeat opens here, so it runs high). Clicked is total clicks ÷ delivered."
          : "Opened and clicked are unique opens and unique clicks ÷ delivered (Pardot's engagement-program report)."}{" "}
        Stage 1 Email 1 is the SendGrid access email, so it isn't in Pardot's export. Each stage ends on something the data
        already counts: first login, opening a lesson, using one in class, inviting students.
      </p>
    </Card>
  );
}

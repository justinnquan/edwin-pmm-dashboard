/* ===========================================================================
   /components — HOW A SEND IS JUDGED (v0.6.0)
   The ⓘ beside Overview's "Recent sends" and the Campaigns verdict opens this
   one explainer, so both pages describe the method in the same words. The
   numbers in it come from analytics/constants.ts, never typed here.
=========================================================================== */
import { useEffect, useRef, useState } from "react";
import { T } from "../theme/tokens";
import { EXPECTED_WEEKS, NO_CHANGE_K, NO_CHANGE_MIN, WOBBLE_WEEKS } from "../analytics/constants";

export function HowWeJudgeButton({ label = "How a send is judged" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        style={{
          width: 22,
          height: 22,
          minWidth: 22,
          borderRadius: "50%",
          border: `1px solid ${T.faint}`,
          background: T.surface,
          color: T.muted,
          fontFamily: T.fontUI,
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          verticalAlign: "middle",
        }}
      >
        i
      </button>
      <HowWeJudge open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const ROWS: { term: string; body: string }[] = [
  {
    term: "What's measured",
    body: "Teachers active in the week of the send (Power BI weeks run Sunday to Saturday), as a share of logged-in teachers. A share rather than a count, so teachers logging in for the first time as boards come on aren't read as the send working.",
  },
  {
    term: "Expected",
    body: `The average share in the ${EXPECTED_WEEKS} ordinary school weeks before the send. Weeks with a holiday, PA day or break are skipped, and so are summer weeks and any week still in progress, so January isn't compared with winter break.`,
  },
  {
    term: "Logged-in teachers",
    body: "From the Power BI board file exported that week. For Ontario, weeks before those files began use the Ministry report's weekly logged-in count instead, which is counted to Wednesday and is a little narrower. The send week and its comparison weeks always use the same one, and the verdict says which.",
  },
  {
    term: "Region",
    body: "Each send is judged in the region it went to (Ontario, Alberta or Canada), on that region's Power BI files: its weekly active teachers over its logged-in teachers. Canada's logged-in count is Ontario's board file plus Power BI's accounts in every other province. The return-rate, board and featured-course checks use Ontario-only data, so they don't run for an Alberta send. Alberta is a small group, so its weekly figures swing more and a send needs a bigger change to stand out.",
  },
  {
    term: "No clear change",
    body: `Within the usual week-to-week wobble: less than ${Math.round(NO_CHANGE_MIN * 100)}% from expected, or ${NO_CHANGE_K === 1 ? "one standard deviation" : `${NO_CHANGE_K} standard deviations`} of the weekly change over the ${WOBBLE_WEEKS} ordinary weeks before, whichever is wider.`,
  },
  {
    term: "Can't tell",
    body: "A board was switched on that week, a holiday or PA day fell in it, fewer than three ordinary school weeks came before it, a week has no logged-in count, or the week isn't finished yet. Another send in the same week doesn't stop a verdict; the credit is shared.",
  },
  {
    term: "Principals and board admins",
    body: "Sends to them are checked on the email only. They aren't teachers, so teacher activity can't tell us whether the send worked.",
  },
  {
    term: "What it isn't",
    body: "A before-and-after comparison, not a controlled test. Usage moves on its own and other things happen in the same week. Holding back a random 10% of a send, or matching clicks to logins, would turn it into a measured result.",
  },
];

export function HowWeJudge({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center p-4 sm:p-8"
      style={{ background: "rgba(0,0,0,.25)", overflowY: "auto" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-we-judge-title"
        className="rounded-xl w-full"
        style={{ background: T.surface, maxWidth: 640, boxShadow: T.shadowLg }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5" style={{ borderBottom: `1px solid ${T.border}` }}>
          <div>
            <h2 id="how-we-judge-title" className="text-2xl font-bold" style={{ color: T.ink, margin: 0 }}>
              How a send is judged
            </h2>
            <p className="mt-1 text-sm" style={{ color: T.soft }}>
              Did more teachers use Edwin the week of the send than the weeks before suggested?
            </p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-sm font-bold shrink-0"
            style={{ color: T.blue, border: `1px solid ${T.blue}`, background: T.surface, minHeight: 36 }}
          >
            Close
          </button>
        </div>
        <dl className="px-6 py-5 flex flex-col gap-4" style={{ margin: 0 }}>
          {ROWS.map((r) => (
            <div key={r.term}>
              <dt className="text-base font-bold" style={{ color: T.ink }}>
                {r.term}
              </dt>
              <dd className="mt-1 text-sm" style={{ color: T.soft, lineHeight: 1.6, margin: 0 }}>
                {r.body}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

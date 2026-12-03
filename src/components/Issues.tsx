import { useState } from "react";
import { sendToFrame } from "../lib/bus";
import { useStore, type FrameReport } from "../lib/store";
import { Icon } from "./ui";

/** Status chips for one preview, with an expandable list of overflowing elements. */
export function Issues({ frameKey, report, compact }: { frameKey: string; report?: FrameReport; compact?: boolean }) {
  const highlighted = useStore((s) => !!s.highlighted[frameKey]);
  const set = useStore((s) => s.set);
  const [open, setOpen] = useState(false);

  if (!report?.ready && !report?.overflow) {
    return (
      <span className="rounded-full bg-slate-900/[0.06] px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/10 dark:text-slate-400" title="Checks run when the page loads through the proxy, or when your app includes the inspector script (see Report panel).">
        No checks
      </span>
    );
  }
  const o = report.overflow;
  const toggleHighlight = (index?: number) => {
    const on = index !== undefined ? true : !highlighted;
    sendToFrame(frameKey, { type: "highlight", on, index });
    set({ highlighted: { ...useStore.getState().highlighted, [frameKey]: on } });
  };

  const chips = [];
  if (o?.page) {
    chips.push(
      <button key="o" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-200 dark:bg-rose-500/20 dark:text-rose-300">
        <Icon name="warn" className="size-3" /> Scrolls sideways +{o.scrollWidth - o.viewport}px
      </button>,
    );
  } else if (o && o.total > 0) {
    chips.push(
      <button key="h" onClick={() => setOpen(!open)} title="Elements extend past the screen but the page hides it (overflow-x: hidden). Content may be cut off." className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300">
        {o.total} cut off
      </button>,
    );
  }
  if (report.meta && report.meta.viewport === null) {
    chips.push(
      <span key="v" title='Add <meta name="viewport" content="width=device-width, initial-scale=1"> or phones will render the page at 980px and shrink it.' className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
        No viewport meta
      </span>,
    );
  }
  if (!chips.length)
    chips.push(
      <span key="ok" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
        <Icon name="check" className="size-3" /> Fits
      </span>,
    );

  return (
    <div className="relative">
      <div className="flex flex-wrap gap-1">{chips}</div>
      {open && o && o.total > 0 && (
        <div className={`absolute z-30 mt-1.5 w-72 rounded-lg border border-slate-200 bg-white p-2 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900 ${compact ? "right-0" : "left-0"}`}>
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="font-medium">Wider than the {o.viewport}px screen</span>
            <button onClick={() => toggleHighlight()} className="text-accent hover:underline">{highlighted ? "Hide outlines" : "Outline all"}</button>
          </div>
          <ul className="max-h-56 overflow-y-auto">
            {o.items.map((it, i) => (
              <li key={i}>
                <button onClick={() => toggleHighlight(i)} className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800">
                  <code className="truncate text-[11px] text-slate-700 dark:text-slate-300">{it.selector}</code>
                  <span className="shrink-0 text-rose-600 dark:text-rose-400">+{it.overflowBy}px</span>
                </button>
              </li>
            ))}
          </ul>
          {o.total > o.items.length && <p className="px-1 pt-1 text-slate-500">and {o.total - o.items.length} more</p>}
        </div>
      )}
    </div>
  );
}

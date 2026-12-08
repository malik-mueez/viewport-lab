import { safeSetItem } from "../lib/safeStorage";
import { useRef, useState } from "react";
import type { Device } from "../data/devices";
import { useStore, type FrameReport } from "../lib/store";
import { normalizeUrl } from "../lib/url";
import { DeviceFrame } from "./DeviceFrame";
import { buttonClass, IconButton, inputClass } from "./ui";

type Cell = { status: "ok" | "scroll" | "timeout"; by?: number; noMeta?: boolean };
const key = (d: Device) => `chk:${d.id}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Opens a list of pages on every selected device (off screen) and tabulates the layout checks. */
export function PageCheck({ devices, onClose }: { devices: Device[]; onClose: () => void }) {
  const url = useStore((s) => s.url);
  const { navigate } = useStore.getState();
  const [text, setText] = useState(() => localStorage.getItem("rdt-pages") || "/");
  const [page, setPage] = useState(""); // page loading in the hidden frames
  const [results, setResults] = useState<{ url: string; cells: Record<string, Cell> }[]>([]);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  const pages = text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    try { return /^https?:|\./.test(l) && !l.startsWith("/") ? normalizeUrl(l) : new URL(l, url).href; } catch { return ""; }
  }).filter(Boolean);

  const run = async () => {
    safeSetItem("rdt-pages", text);
    stop.current = false;
    setRunning(true);
    setResults([]);
    for (const p of pages) {
      if (stop.current) break;
      // Forget the previous page's reports, load the next one, and wait for every device.
      useStore.setState((s) => ({ reports: Object.fromEntries(Object.entries(s.reports).filter(([k]) => !k.startsWith("chk:"))) }));
      setPage(p);
      const start = Date.now();
      while (Date.now() - start < 20000 && !devices.every((d) => useStore.getState().reports[key(d)]?.overflow)) await wait(300);
      await wait(1800); // the inspector re-checks 1.5s after load
      const reports = useStore.getState().reports;
      const cells: Record<string, Cell> = {};
      for (const d of devices) {
        const r: FrameReport | undefined = reports[key(d)];
        const o = r?.overflow;
        cells[d.id] = !o ? { status: "timeout" } : { status: o.page ? "scroll" : "ok", by: o.scrollWidth - o.viewport, noMeta: d.mobile && r?.meta?.viewport === null };
      }
      setResults((rs) => [...rs, { url: p, cells }]);
    }
    setPage("");
    setRunning(false);
  };

  const issues = results.reduce((n, r) => n + Object.values(r.cells).filter((c) => c.status !== "ok" || c.noMeta).length, 0);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4" onClick={(e) => e.target === e.currentTarget && !running && onClose()}>
      <div className="flex max-h-[90vh] w-[min(1000px,96vw)] flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#161a22]">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Check pages on {devices.length} devices</h2>
          <IconButton icon="close" label="Close" onClick={() => { stop.current = true; onClose(); }} />
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
          <p className="text-xs text-slate-500">One page per line: a path on the current site (/cart) or a full URL.</p>
          <textarea className={`${inputClass} h-28 w-full font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)} disabled={running} aria-label="Pages to check" />
          <div className="flex items-center gap-3">
            <button className={buttonClass.primary} onClick={run} disabled={running || !pages.length || !devices.length}>
              {running ? `Checking ${results.length + 1} of ${pages.length}…` : `Check ${pages.length} page${pages.length === 1 ? "" : "s"}`}
            </button>
            {running && <button className={buttonClass.secondary} onClick={() => (stop.current = true)}>Stop</button>}
            {!running && results.length > 0 && <span className="text-sm">{issues ? `${issues} problem${issues > 1 ? "s" : ""} found` : "✓ Every page fits on every device"}</span>}
          </div>
          {results.length > 0 && (
            <div className="overflow-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="p-2 font-medium">Page</th>
                    {devices.map((d) => <th key={d.id} className="p-2 font-medium whitespace-nowrap">{d.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.url} className="border-t border-slate-200 dark:border-slate-800">
                      <td className="max-w-64 truncate p-2" title={r.url}>{new URL(r.url).pathname + new URL(r.url).search}</td>
                      {devices.map((d) => {
                        const c = r.cells[d.id];
                        return (
                          <td key={d.id} className="p-1">
                            <button
                              onClick={() => { navigate(r.url); onClose(); }}
                              title="Open this page in the Devices view"
                              className={`w-full rounded px-2 py-1 text-left whitespace-nowrap ${c.status === "ok" ? "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300" : c.status === "scroll" ? "bg-rose-600/10 text-rose-700 dark:text-rose-300" : "bg-slate-500/10 text-slate-500"}`}
                            >
                              {c.status === "ok" ? "✓ Fits" : c.status === "scroll" ? `Scrolls +${c.by}px` : "Didn't load"}
                              {c.noMeta && <span className="ml-1 text-amber-600">· no viewport</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {/* Off-screen frames at each device's real size: the inspector reports overflow for them. */}
      {page && (
        <div aria-hidden className="pointer-events-none fixed top-0 -left-[20000px] opacity-0">
          {devices.map((d) => <DeviceFrame key={d.id} frameKey={key(d)} device={d} url={page} scale={0.1} bare />)}
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { allDevices, useStore } from "../lib/store";
import { resolveMode } from "../lib/url";
import { Drawer } from "./ui";

function nameFor(key: string, devices: { id: string; name: string }[]) {
  if (key.startsWith("dev:")) return devices.find((d) => d.id === key.slice(4))?.name ?? key;
  const cmp = /^cmp:(a|b):(.+)$/.exec(key);
  if (cmp) return `Compare ${cmp[1].toUpperCase()} · ${devices.find((d) => d.id === cmp[2])?.name ?? cmp[2]}`;
  if (key === "bp") return "Breakpoint frame";
  return key;
}

export function ReportPanel() {
  const reports = useStore((s) => s.reports);
  const custom = useStore((s) => s.customDevices);
  const server = useStore((s) => s.server);
  const url = useStore((s) => s.url);
  const loadMode = useStore((s) => s.loadMode);
  const set = useStore((s) => s.set);
  const [copied, setCopied] = useState(false);
  const devices = allDevices(custom);
  const mode = url ? resolveMode(loadMode, url, server.proxy, server.hosted) : null;
  const snippet = `<script src="${location.origin}/__rdt/inject.js"></script>`;
  const entries = Object.entries(reports).filter(([, r]) => r.ready || r.overflow);
  const meta = entries.find(([, r]) => r.meta)?.[1].meta;

  return (
    <Drawer title="Report" onClose={() => set({ reportOpen: false })}>
      <div className="space-y-5 p-4 text-sm">
        <section className="space-y-1">
          <h3 className="text-xs font-semibold text-slate-500">Page</h3>
          {meta ? (
            <>
              <p className="font-medium">{meta.title || "Untitled page"}</p>
              <p className={meta.viewport ? "text-slate-600 dark:text-slate-400" : "text-amber-700 dark:text-amber-400"}>
                Viewport meta: <code className="text-xs">{meta.viewport ?? "missing"}</code>
              </p>
            </>
          ) : (
            <p className="text-slate-500">{url ? "Waiting for the inspector…" : "Load a URL to see results."}</p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-500">Each screen</h3>
          {entries.length === 0 ? (
            <p className="text-slate-500">No results yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr><th className="pb-1 font-medium">Screen</th><th className="pb-1 font-medium">Width</th><th className="pb-1 font-medium">Result</th></tr>
              </thead>
              <tbody>
                {entries.map(([key, r]) => {
                  const o = r.overflow;
                  return (
                    <tr key={key} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-1.5 pr-2">{nameFor(key, devices)}</td>
                      <td className="py-1.5 pr-2 tabular-nums">{o?.viewport ?? "–"}</td>
                      <td className="py-1.5">
                        {!o ? "–" : o.page ? <span className="text-rose-600 dark:text-rose-400">Scrolls sideways by {o.scrollWidth - o.viewport}px ({o.total} elements)</span>
                          : o.total ? <span className="text-amber-700 dark:text-amber-400">{o.total} elements cut off</span>
                          : <span className="text-emerald-700 dark:text-emerald-400">Fits</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        <section className="space-y-1.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
          <h3 className="text-xs font-semibold text-slate-500">How pages are loaded</h3>
          <p>
            Current: <strong>{mode === "proxy" ? "Proxy" : mode === "direct" ? "Direct" : "–"}</strong>.{" "}
            {server.proxy ? "Proxy available." : "Proxy unavailable (static hosting) — pages load directly."}{" "}
            {server.screenshot ? "Chrome screenshots available." : "Chrome screenshots off (install puppeteer)."}
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            <strong>Proxy</strong> loads the page through this tool, so sites that block embedding still show and every check runs automatically.
            <strong> Direct</strong> loads your app as-is — best for local apps with hot reload or client-side routing.
          </p>
          <p className="pt-1 text-slate-600 dark:text-slate-400">To get scroll sync and checks in Direct mode, add this to your app’s HTML while developing:</p>
          <div className="flex items-start gap-2">
            <code className="block flex-1 rounded bg-white p-2 text-[11px] break-all dark:bg-slate-950">{snippet}</code>
            <button
              className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
              onClick={async () => {
                await navigator.clipboard.writeText(snippet).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </section>
      </div>
    </Drawer>
  );
}

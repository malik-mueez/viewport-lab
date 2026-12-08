import { useEffect } from "react";
import { startBus } from "./lib/bus";
import { useStore, type View } from "./lib/store";
import { normalizeUrl } from "./lib/url";
import { TopBar } from "./components/TopBar";
import { DevicesView } from "./components/DevicesView";
import { CompareView } from "./components/CompareView";
import { BreakpointView } from "./components/BreakpointView";
import { DeviceLibrary } from "./components/DeviceLibrary";
import { ShotsPanel } from "./components/ShotsPanel";
import { ReportPanel } from "./components/ReportPanel";
import { StartScreen } from "./components/StartScreen";

const VIEWS: View[] = ["devices", "compare", "breakpoints"];
const ZOOMS = [0.25, 0.33, 0.5, 0.75, 1];

// Shareable state in the URL hash: #url=…&view=…&devices=a,b,c
export function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const patch: Record<string, unknown> = {};
  const url = p.get("url");
  if (url) patch.url = normalizeUrl(url);
  const view = p.get("view") as View | null;
  if (view && VIEWS.includes(view)) patch.view = view;
  const devices = p.get("devices");
  if (devices) patch.selected = devices.split(",").filter(Boolean);
  const b = p.get("b");
  if (b) patch.compare = { ...useStore.getState().compare, urlB: normalizeUrl(b) };
  if (Object.keys(patch).length) useStore.setState(patch);
}

export function App() {
  const url = useStore((s) => s.url);
  const view = useStore((s) => s.view);
  const selected = useStore((s) => s.selected);
  const urlB = useStore((s) => s.compare.urlB);
  const dark = useStore((s) => s.dark);
  const shotsOpen = useStore((s) => s.shotsOpen);
  const reportOpen = useStore((s) => s.reportOpen);
  const toast = useStore((s) => s.toast);

  useEffect(() => {
    const stop = startBus();
    fetch("/__rdt/health")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((h) => useStore.setState({ server: { checked: true, proxy: !!h.proxy, screenshot: !!h.screenshot, hosted: !!h.hosted } }))
      .catch(() => useStore.setState({ server: { checked: true, proxy: false, screenshot: false, hosted: false } }));
    return stop;
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (url) p.set("url", url);
    p.set("view", view);
    p.set("devices", selected.join(","));
    if (urlB && view === "compare") p.set("b", urlB);
    history.replaceState(null, "", `#${p.toString()}`);
  }, [url, view, selected, urlB]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable], dialog[open]")) return;
      const st = useStore.getState();
      if (e.key === "r" || e.key === "R") st.reload();
      else if (["1", "2", "3"].includes(e.key)) st.set({ view: VIEWS[+e.key - 1] });
      else if (e.key === "/") { e.preventDefault(); dispatchEvent(new Event("rdt:focus-url")); }
      else if (e.key === "+" || e.key === "=" || e.key === "-") {
        const cur = st.zoom === "fit" ? 0.5 : st.zoom;
        const i = ZOOMS.findIndex((z) => z >= cur);
        const next = e.key === "-" ? ZOOMS[Math.max(0, i - 1)] : ZOOMS[Math.min(ZOOMS.length - 1, i + 1)];
        st.set({ zoom: next });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1">
          {!url ? <StartScreen /> : view === "devices" ? <DevicesView /> : view === "compare" ? <CompareView /> : <BreakpointView />}
        </main>
        {(shotsOpen || reportOpen) && (
          <div className="fixed inset-0 z-40 sm:static sm:z-auto">{shotsOpen ? <ShotsPanel /> : <ReportPanel />}</div>
        )}
      </div>
      <DeviceLibrary />
      {toast && (
        <div role="status" className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg ${toast.tone === "error" ? "bg-rose-600" : "bg-slate-900 dark:bg-slate-700"}`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}

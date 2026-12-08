import { Component, type ReactNode } from "react";
import { clearSiteStorage } from "./lib/safeStorage";

/** localStorage key of the saved settings (zustand persist name in lib/store.ts). */
export const SAVED_KEY = "viewport-lab";

/** Shown instead of a white page when the app fails to start or crashes while rendering. */
export function CrashScreen({ error }: { error: unknown }) {
  const text = error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error);
  const reset = () => {
    if (!confirm("Reset saved settings? This clears your saved devices, projects and last URL in this browser.")) return;
    try { localStorage.removeItem(SAVED_KEY); } catch { /* storage blocked */ }
    location.hash = "";
    location.reload();
  };
  return (
    <div role="alert" style={{ font: "14px/1.5 system-ui, sans-serif", maxWidth: 640, margin: "10vh auto", padding: 24, color: "#1d2330" }}>
      <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Viewport Lab couldn't start</h1>
      <p style={{ margin: "0 0 12px", color: "#5b6475" }}>
        Reload first. If it happens again, clear the previewed sites' data (your settings stay). Reset saved settings only if that doesn't help.
      </p>
      <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", background: "#f3f4f6", padding: 12, borderRadius: 6, fontSize: 12, maxHeight: 240, overflow: "auto" }}>{text}</pre>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button type="button" onClick={() => location.reload()} style={btn}>Reload</button>
        <button type="button" onClick={() => { try { clearSiteStorage(); } catch { /* blocked */ } location.reload(); }} style={btn}>Clear previewed sites' data</button>
        <button type="button" onClick={reset} style={btn}>Reset saved settings</button>
        <button type="button" onClick={() => navigator.clipboard?.writeText(text)} style={btn}>Copy error</button>
      </div>
    </div>
  );
}
const btn = { padding: "6px 12px", border: "1px solid #c9ced8", borderRadius: 6, background: "#fff", cursor: "pointer", font: "inherit" } as const;

/** Catches render errors anywhere below it, so a crash shows CrashScreen instead of an empty page. */
export class CrashBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown) { console.error("[viewport-lab] crashed:", error); }
  render() { return this.state.error ? <CrashScreen error={this.state.error} /> : this.props.children; }
}

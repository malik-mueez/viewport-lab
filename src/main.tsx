import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App, readHash } from "./App";
import { CrashBoundary, CrashScreen } from "./Crash";

const root = createRoot(document.getElementById("root")!);
// Opened inside one of our own previews (a site link that pointed at the tool's address)?
// Don't start a copy of the tool in there: copies inside copies can run the tab out of memory.
const insidePreview = window.top !== window && window.name.startsWith("__rdt:");
if (insidePreview) {
  root.render(
    <div style={{ font: "14px/1.5 system-ui, sans-serif", padding: 24, color: "#5b6475" }}>
      This link points at Viewport Lab itself, not at your site. Go back, or enter the page's full address in the address bar.
    </div>,
  );
} else try {
  // Apply a shared link (#url=…&view=…) before the first render
  readHash();
  root.render(
    <StrictMode>
      <CrashBoundary>
        <App />
      </CrashBoundary>
    </StrictMode>,
  );
} catch (error) {
  console.error("[viewport-lab] failed to start:", error);
  root.render(<CrashScreen error={error} />);
}
// Tells the fallback in index.html that the app's script ran.
(window as { __vlStarted?: boolean }).__vlStarted = true;

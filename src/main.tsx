import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App, readHash } from "./App";
import { CrashBoundary, CrashScreen } from "./Crash";

const root = createRoot(document.getElementById("root")!);
try {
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

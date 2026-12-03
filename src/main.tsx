import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App, readHash } from "./App";

// Apply a shared link (#url=…&view=…) before the first render
readHash();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

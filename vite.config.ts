import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error plain JS module shared with the production server
import { rdtPlugin } from "./server/handlers.mjs";

export default defineConfig({
  plugins: [react(), tailwindcss(), rdtPlugin()],
  server: { port: 5180 },
  preview: { port: 5180 },
});

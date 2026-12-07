// Vercel serverless function: serves the /__rdt/* endpoints (health, proxy, screenshot, inject.js)
// on static hosting. vercel.json rewrites /__rdt/<path> -> /api/rdt?__rdt_path=<path>.
import { createRdtHandler } from "../server/handlers.mjs";

const handler = createRdtHandler();

export default async function rdt(req, res) {
  const u = new URL(req.url || "/", "http://localhost");
  if (!u.pathname.startsWith("/__rdt/")) {
    const path = u.searchParams.get("__rdt_path") || "";
    u.searchParams.delete("__rdt_path");
    req.url = `/__rdt/${path}${u.search}`;
  }
  await handler(req, res, () => {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Unknown endpoint" }));
  });
}

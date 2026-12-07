// Vercel serverless function: serves the /__rdt/* endpoints (health, proxy, screenshot, inject.js)
// on static hosting. vercel.json rewrites /__rdt/<path> -> /api/rdt?__rdt_path=<path>, and any path
// that isn't a static file -> /api/rdt?__rdt_fallback=/<path> (files a proxied page asks for).
import { createRdtHandler } from "../server/handlers.mjs";

const handler = createRdtHandler();

export default async function rdt(req, res) {
  const u = new URL(req.url || "/", "http://localhost");
  if (u.searchParams.has("__rdt_fallback")) {
    const path = u.searchParams.get("__rdt_fallback") || "/";
    u.searchParams.delete("__rdt_fallback");
    req.url = `${path}${u.search}`;
  } else if (!u.pathname.startsWith("/__rdt/")) {
    const path = u.searchParams.get("__rdt_path") || "";
    u.searchParams.delete("__rdt_path");
    req.url = `/__rdt/${path}${u.search}`;
  }
  await handler(req, res, () => {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });
}

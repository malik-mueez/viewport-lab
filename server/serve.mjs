// Production server: serves the built app (dist/) plus the /__rdt endpoints.
//   npm run build && npm start      (PORT=5180 by default)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRdtHandler } from "./handlers.mjs";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const port = Number(process.env.PORT || 5180);
// The proxy fetches any URL it's given, so only listen on this machine unless you opt in (HOST=0.0.0.0).
const host = process.env.HOST || "127.0.0.1";
const rdt = createRdtHandler();
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };

createServer(async (req, res) => {
  const handled = await rdt(req, res, () => false);
  if (handled !== false) return;
  const path = normalize(decodeURIComponent((req.url || "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, path);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(root, "index.html");
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, host, () => console.log(`Viewport Lab running at http://${host === "127.0.0.1" ? "localhost" : host}:${port}`));

// Server endpoints used by the tool. Mounted by the Vite plugin (dev/preview) and by serve.mjs (production).
//   GET /__rdt/health                     -> { proxy, screenshot }
//   GET /__rdt/proxy?url=&ua=mobile|desktop -> page with frame-blocking headers removed + inspector injected
//   GET /__rdt/screenshot?url=&width=&height=&dpr=&mobile=1&full=1&delay=&scheme=light|dark  -> PNG (needs puppeteer)
//   GET /__rdt/inject.js                  -> inspector for direct mode
import { INJECT_SCRIPT } from "./inject.mjs";

const PREFIX = "/__rdt";
const UA = {
  mobile: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

let puppeteerMod;
let browserPromise = null;
async function getPuppeteer() {
  if (puppeteerMod !== undefined) return puppeteerMod;
  // Serverless hosts (Vercel) have no Chrome; the app falls back to in-browser capture.
  if (process.env.VERCEL) return (puppeteerMod = null);
  try {
    puppeteerMod = (await import("puppeteer")).default;
  } catch {
    puppeteerMod = null;
  }
  return puppeteerMod;
}
async function getBrowser() {
  const p = await getPuppeteer();
  if (!p) return null;
  if (!browserPromise) {
    browserPromise = p
      .launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
      .catch((e) => { browserPromise = null; throw e; });
  }
  return browserPromise;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { "content-type": "application/json", "cache-control": "no-store" });
const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const toolOrigin = (req) => `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`;
const absolutize = (ref, base) => { try { return new URL(ref, base).href; } catch { return ref; } };
const proxied = (origin, abs, ctx) => `${origin}${PREFIX}/proxy?ua=${ctx.ua}&dev=${encodeURIComponent(ctx.dev)}&url=${encodeURIComponent(abs)}`;
const ctxFrom = (params) => ({ ua: params.get("ua") === "mobile" ? "mobile" : "desktop", dev: params.get("dev") || "" });

// ── Cookies ────────────────────────────────────────────────
// The site's cookies live in the browser as cookies of the tool's own origin, renamed with a
// prefix per device + site, so every device has its own login. inject.mjs uses the same hash.
function jarPrefix(dev, siteOrigin) {
  let h = 0x811c9dc5;
  const s = dev + "|" + siteOrigin;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return "__rdt" + h.toString(36) + "_";
}
function cookiesFor(req, prefix) {
  return (req.headers.cookie || "").split(/;\s*/).filter((c) => c.startsWith(prefix)).map((c) => c.slice(prefix.length)).join("; ");
}
function rewriteSetCookie(line, prefix, secure) {
  const [pair, ...attrs] = line.split(";");
  const keep = attrs.map((a) => a.trim()).filter((a) => a && !/^(domain|path|samesite|partitioned|secure)\b/i.test(a));
  return [prefix + pair.trim(), ...keep, "Path=/", "SameSite=Lax", ...(secure ? ["Secure"] : [])].join("; ");
}
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});
// Request headers that must not be forwarded as-is to the site.
const DROP_REQ = new Set(["host", "cookie", "origin", "referer", "connection", "content-length", "accept-encoding", "transfer-encoding", "user-agent", "upgrade-insecure-requests"]);
// Response headers the proxy replaces, or that would block framing or break decoding.
const DROP_RES = new Set(["set-cookie", "content-type", "content-length", "content-encoding", "transfer-encoding", "connection", "keep-alive", "location", "content-security-policy", "content-security-policy-report-only", "x-frame-options", "strict-transport-security", "cache-control", "access-control-allow-origin", "cross-origin-opener-policy", "cross-origin-embedder-policy", "cross-origin-resource-policy"]);
const isHttp = (u) => /^https?:\/\//i.test(u || "");

// ── Which sites the proxy may open ─────────────────────────
// On a public host (Vercel) the proxy would otherwise fetch any URL for anyone. RDT_ALLOWED_HOSTS
// is a comma list: "sunhub.com, *.sunhub.com" ("*.x" also matches x itself); "*" allows any public
// site (the default). Private and internal addresses are always refused on public hosting.
const PUBLIC = !!process.env.VERCEL;
const DEFAULT_ALLOWED = "*";
const allowed = (process.env.RDT_ALLOWED_HOSTS || DEFAULT_ALLOWED).split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[.*\])$/i;
function blockedReason(target) {
  let host;
  try { host = new URL(target).hostname.toLowerCase(); } catch { return "Not a valid address."; }
  if (PUBLIC && PRIVATE_HOST.test(host)) return "Private and local addresses can't be opened from the hosted tool. Run it locally (npm run dev) for those.";
  const ok = allowed.some((a) => a === "*" || a === host || (a.startsWith("*.") && (host === a.slice(2) || host.endsWith(a.slice(1)))));
  return ok ? null : `${host} isn't on this tool's allowed list. Add it to RDT_ALLOWED_HOSTS in the hosting settings (now: ${allowed.join(", ")}).`;
}

function rewriteCss(css, base, origin, ctx) {
  css = css.replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?/gi, (_, _q, ref) => `@import url("${proxied(origin, absolutize(ref, base), ctx)}")`);
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, _q, ref) => {
    if (/^(data:|#)/i.test(ref) || ref.startsWith(origin)) return m;
    const abs = absolutize(ref, base);
    // Cross-origin fonts need CORS headers, which the proxy adds; images load fine directly.
    if (/\.(woff2?|ttf|otf|eot)(\?|#|$)/i.test(abs)) return `url("${proxied(origin, abs, ctx)}")`;
    return /^https?:\/\//i.test(ref) ? m : `url("${abs}")`;
  });
  return css;
}

function rewriteHtml(html, base, origin, ctx) {
  html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
  // Files the page requests from the tool's origin are routed by Referer, so keep it sent.
  html = html.replace(/<meta[^>]+name\s*=\s*["']?referrer["']?[^>]*>/gi, "");
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    // Stylesheets are rewritten; preloaded fonts need CORS, which the proxy adds.
    const sheet = /rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag);
    const font = /rel\s*=\s*["']?preload/i.test(tag) && /as\s*=\s*["']?font/i.test(tag);
    if (!sheet && !font) return tag;
    return tag
      .replace(/\s(integrity|crossorigin)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
      .replace(/href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i, (_m, _all, d, s, b) =>
        `href="${escAttr(proxied(origin, absolutize((d ?? s ?? b ?? "").replace(/&amp;/g, "&"), base), ctx))}"`);
  });
  html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, css, close) => open + rewriteCss(css, base, origin, ctx) + close);
  const head = `<base href="${escAttr(base)}"><script>${INJECT_SCRIPT}</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + head);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => m + "<head>" + head + "</head>");
  return head + html;
}

function errorPage(title, detail) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
  body{font:15px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7f9;color:#1d2330}
  div{max-width:28rem;padding:2rem}h1{font-size:1.1rem;margin:0 0 .5rem}p{margin:.25rem 0;color:#5b6475}code{font-size:.85em;word-break:break-all}
  </style></head><body><div><h1>${title}</h1><p><code>${escAttr(detail)}</code></p>
  <p>Check the address, or switch the load mode to Direct if this is a local app.</p></div></body></html>`;
}

// A proxied page sometimes asks the tool's own origin for its files (e.g. Next.js loading
// /_next/static/chunks/... from location instead of <base>). The Referer tells us which proxied
// page asked, so fetch the file from that page's real origin.
function refererTarget(req) {
  const ref = req.headers.referer || req.headers.referrer;
  if (!ref) return null;
  let r;
  try { r = new URL(ref); } catch { return null; }
  if (r.host !== req.headers.host || r.pathname !== `${PREFIX}/proxy`) return null;
  const base = r.searchParams.get("url");
  if (!isHttp(base)) return null;
  try {
    return { target: new URL(req.url, base).href, ctx: ctxFrom(r.searchParams), page: base };
  } catch { return null; }
}

async function handleProxy(req, res, url) {
  return proxyTo(req, res, url.searchParams.get("url"), ctxFrom(url.searchParams));
}

async function proxyTo(req, res, target, ctx, page) {
  if (!isHttp(target)) return send(res, 400, errorPage("That address can't be loaded", target || "(empty)"), { "content-type": "text/html" });
  const blocked = blockedReason(target);
  if (blocked) return send(res, 403, errorPage("This site isn't allowed", blocked), { "content-type": "text/html; charset=utf-8" });
  const origin = toolOrigin(req);
  const site = new URL(target).origin;
  const prefix = jarPrefix(ctx.dev, site);
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!DROP_REQ.has(k) && !k.startsWith("x-vercel") && !k.startsWith("x-forwarded") && !k.startsWith("x-real-ip") && typeof v === "string") headers[k] = v;
  }
  headers["user-agent"] = UA[ctx.ua];
  headers["accept-language"] ||= "en-US,en;q=0.9";
  const cookie = cookiesFor(req, prefix);
  if (cookie) headers.cookie = cookie;
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  if (hasBody) { headers.origin = site; headers.referer = page || target; }
  let r;
  try {
    r = await fetch(target, { method: req.method, redirect: "manual", headers, body: hasBody ? await readBody(req) : undefined });
  } catch (e) {
    return send(res, 502, errorPage("The site didn't respond", `${target} — ${e.cause?.code || e.message}`), { "content-type": "text/html" });
  }
  const out = {};
  for (const [k, v] of r.headers) if (!DROP_RES.has(k)) out[k] = v;
  const setCookies = (r.headers.getSetCookie?.() || []).map((c) => rewriteSetCookie(c, prefix, origin.startsWith("https:")));
  if (setCookies.length) out["set-cookie"] = setCookies;
  // Keep redirects inside the proxy, so cookies set on the way (e.g. after a login) are kept.
  const loc = r.headers.get("location");
  if (r.status >= 300 && r.status < 400 && loc) {
    return send(res, r.status, "", { ...out, location: proxied(origin, absolutize(loc, target), ctx), "cache-control": "no-store" });
  }
  const type = r.headers.get("content-type") || "application/octet-stream";
  if (type.includes("text/html")) {
    const html = rewriteHtml(await r.text(), target, origin, ctx);
    return send(res, r.status, html, { ...out, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  }
  if (type.includes("text/css")) {
    const css = rewriteCss(await r.text(), target, origin, ctx);
    return send(res, r.status, css, { ...out, "content-type": "text/css; charset=utf-8", "cache-control": "max-age=120" });
  }
  const buf = Buffer.from(await r.arrayBuffer());
  return send(res, r.status, buf, { ...out, "content-type": type, "cache-control": hasBody || setCookies.length ? "no-store" : "max-age=300", "access-control-allow-origin": "*" });
}

const clampInt = (v, min, max, d) => { const n = parseInt(v ?? "", 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

async function handleScreenshot(req, res, url) {
  const target = url.searchParams.get("url");
  if (!isHttp(target)) return json(res, 400, { error: "A full http(s) URL is required." });
  const blocked = blockedReason(target);
  if (blocked) return json(res, 403, { error: blocked });
  let browser;
  try {
    browser = await getBrowser();
  } catch (e) {
    return json(res, 500, { error: `Chrome couldn't start: ${e.message}. Set CHROME_PATH to your Chrome binary.` });
  }
  if (!browser) return json(res, 501, { error: "Server screenshots need puppeteer. Run: npm install puppeteer" });

  const width = clampInt(url.searchParams.get("width"), 200, 7680, 1280);
  const height = clampInt(url.searchParams.get("height"), 200, 4320, 800);
  const dpr = Math.min(4, Math.max(1, parseFloat(url.searchParams.get("dpr") || "1") || 1));
  const mobile = url.searchParams.get("mobile") === "1";
  const full = url.searchParams.get("full") === "1";
  const delay = clampInt(url.searchParams.get("delay"), 0, 10000, 300);
  const scheme = url.searchParams.get("scheme");

  const page = await browser.newPage();
  try {
    await page.setUserAgent(mobile ? UA.mobile : UA.desktop);
    await page.setViewport({ width, height, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
    if (scheme === "light" || scheme === "dark") await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.goto(target, { waitUntil: "networkidle2", timeout: 30000 });
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const png = await page.screenshot({ type: "png", fullPage: full, captureBeyondViewport: full });
    send(res, 200, Buffer.from(png), { "content-type": "image/png", "cache-control": "no-store" });
  } catch (e) {
    json(res, 500, { error: e.message });
  } finally {
    page.close().catch(() => {});
  }
}

export function createRdtHandler() {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith(PREFIX + "/")) {
      const fromPage = refererTarget(req);
      if (!fromPage) return next ? next() : false;
      try { return await proxyTo(req, res, fromPage.target, fromPage.ctx, fromPage.page); }
      catch (e) { if (!res.headersSent) json(res, 500, { error: e.message }); return; }
    }
    const url = new URL(req.url, "http://localhost");
    try {
      switch (url.pathname) {
        case `${PREFIX}/health`:
          // hosted: the proxy runs on a public server, so it can't reach the visitor's localhost.
          return json(res, 200, { proxy: true, screenshot: !!(await getPuppeteer()), hosted: PUBLIC });
        case `${PREFIX}/proxy`:
          return await handleProxy(req, res, url);
        case `${PREFIX}/screenshot`:
          return await handleScreenshot(req, res, url);
        case `${PREFIX}/inject.js`:
          return send(res, 200, INJECT_SCRIPT, { "content-type": "text/javascript", "access-control-allow-origin": "*", "cache-control": "no-store" });
        default:
          return json(res, 404, { error: "Unknown endpoint" });
      }
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: e.message });
    }
  };
}

/** Vite plugin: mounts the endpoints in dev and preview. */
export function rdtPlugin() {
  const handler = createRdtHandler();
  return {
    name: "viewport-lab-server",
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}

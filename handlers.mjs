// Server endpoints used by the tool. Mounted by the Vite plugin (dev/preview) and by serve.mjs (production).
//   GET /__rdt/health                     -> { proxy, screenshot }
//   GET /__rdt/proxy?url=&ua=mobile|desktop -> page with frame-blocking headers removed + inspector injected
//   GET /__rdt/screenshot?url=&width=&height=&dpr=&mobile=1&full=1&delay=  -> PNG (needs puppeteer)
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
const proxied = (origin, abs, ua) => `${origin}${PREFIX}/proxy?ua=${ua}&url=${encodeURIComponent(abs)}`;
const isHttp = (u) => /^https?:\/\//i.test(u || "");

function rewriteCss(css, base, origin, ua) {
  css = css.replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?/gi, (_, _q, ref) => `@import url("${proxied(origin, absolutize(ref, base), ua)}")`);
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, _q, ref) =>
    /^(data:|#|https?:\/\/)/i.test(ref) || ref.startsWith(origin) ? m : `url("${absolutize(ref, base)}")`);
  return css;
}

function rewriteHtml(html, base, origin, ua) {
  html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) return tag;
    return tag
      .replace(/\s(integrity|crossorigin)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
      .replace(/href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i, (_m, _all, d, s, b) =>
        `href="${escAttr(proxied(origin, absolutize((d ?? s ?? b ?? "").replace(/&amp;/g, "&"), base), ua))}"`);
  });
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

async function handleProxy(req, res, url) {
  const target = url.searchParams.get("url");
  const ua = url.searchParams.get("ua") === "mobile" ? "mobile" : "desktop";
  if (!isHttp(target)) return send(res, 400, errorPage("That address can't be loaded", target || "(empty)"), { "content-type": "text/html" });
  const origin = toolOrigin(req);
  let r;
  try {
    r = await fetch(target, {
      redirect: "follow",
      headers: { "user-agent": UA[ua], accept: req.headers.accept || "*/*", "accept-language": req.headers["accept-language"] || "en-US,en;q=0.9" },
    });
  } catch (e) {
    return send(res, 502, errorPage("The site didn't respond", `${target} — ${e.cause?.code || e.message}`), { "content-type": "text/html" });
  }
  const type = r.headers.get("content-type") || "application/octet-stream";
  const finalUrl = r.url || target;
  if (type.includes("text/html")) {
    const html = rewriteHtml(await r.text(), finalUrl, origin, ua);
    return send(res, r.status, html, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  }
  if (type.includes("text/css")) {
    const css = rewriteCss(await r.text(), finalUrl, origin, ua);
    return send(res, r.status, css, { "content-type": "text/css; charset=utf-8", "cache-control": "max-age=120" });
  }
  const buf = Buffer.from(await r.arrayBuffer());
  return send(res, r.status, buf, { "content-type": type, "cache-control": "max-age=300", "access-control-allow-origin": "*" });
}

const clampInt = (v, min, max, d) => { const n = parseInt(v ?? "", 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

async function handleScreenshot(req, res, url) {
  const target = url.searchParams.get("url");
  if (!isHttp(target)) return json(res, 400, { error: "A full http(s) URL is required." });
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

  const page = await browser.newPage();
  try {
    await page.setUserAgent(mobile ? UA.mobile : UA.desktop);
    await page.setViewport({ width, height, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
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
    if (!req.url || !req.url.startsWith(PREFIX + "/")) return next ? next() : false;
    const url = new URL(req.url, "http://localhost");
    try {
      switch (url.pathname) {
        case `${PREFIX}/health`:
          return json(res, 200, { proxy: true, screenshot: !!(await getPuppeteer()) });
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

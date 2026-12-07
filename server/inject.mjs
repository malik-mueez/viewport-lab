/**
 * Inspector that runs inside every previewed page.
 * - Proxy mode: injected automatically.
 * - Direct mode: add <script src="http://<tool-host>/__rdt/inject.js"></script> to your app.
 * Talks to the tool with postMessage only, so it works cross-origin.
 * Keep this function self-contained: it is serialized with toString().
 */
function inspector() {
  if (window.__rdt || window.parent === window) return;
  window.__rdt = true;

  // ── Per-device storage (proxy mode) ───────────────────────
  // Every proxied page shares the tool's origin, so without this all devices would share
  // localStorage, sessionStorage, cookies and BroadcastChannel: an action in one device
  // (open a menu, add to cart, log in) would show up in every other device.
  // The tool names each iframe after its device, so state stays separate per device.
  if (location.pathname === "/__rdt/proxy") {
    try {
      let target = "";
      try { target = new URL(new URLSearchParams(location.search).get("url")).origin; } catch (e) { /* keep "" */ }
      const frameId = /^__rdt:/.test(window.name) ? window.name.slice(6) : "frame";
      const prefix = "__rdt:" + frameId + ":" + target + ":";
      const wrapStorage = (real) => {
        const keys = () => {
          const out = [];
          for (let i = 0; i < real.length; i++) {
            const k = real.key(i);
            if (k && k.indexOf(prefix) === 0) out.push(k.slice(prefix.length));
          }
          return out;
        };
        const api = {
          getItem: (k) => real.getItem(prefix + k),
          setItem: (k, v) => real.setItem(prefix + k, String(v)),
          removeItem: (k) => real.removeItem(prefix + k),
          clear: () => keys().forEach((k) => real.removeItem(prefix + k)),
          key: (i) => { const k = keys()[i]; return k === undefined ? null : k; },
        };
        Object.defineProperty(api, "length", { get: () => keys().length, configurable: true });
        return new Proxy(api, {
          get: (t, p) => (p in t ? t[p] : typeof p === "string" ? (t.getItem(p) ?? undefined) : undefined),
          set: (t, p, v) => { t.setItem(p, v); return true; },
          deleteProperty: (t, p) => { t.removeItem(p); return true; },
          has: (t, p) => p in t || t.getItem(p) !== null,
          ownKeys: () => keys(),
          getOwnPropertyDescriptor: (t, p) => {
            const v = typeof p === "string" ? t.getItem(p) : null;
            return v === null ? undefined : { value: v, enumerable: true, configurable: true, writable: true };
          },
        });
      };
      const realLocal = window.localStorage;
      const realSession = window.sessionStorage;
      const local = wrapStorage(realLocal);
      const session = wrapStorage(realSession);
      Object.defineProperty(window, "localStorage", { get: () => local, configurable: true });
      Object.defineProperty(window, "sessionStorage", { get: () => session, configurable: true });

      // Cookies the page sets from JS: kept per device too (server cookies never reach the proxy).
      const jarKey = "__rdtcookies:" + frameId + ":" + target; // outside the prefix, so the page can't see it
      const readJar = () => { try { return JSON.parse(realLocal.getItem(jarKey) || "{}"); } catch (e) { return {}; } };
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: () => Object.entries(readJar()).map(([k, v]) => k + "=" + v).join("; "),
        set: (str) => {
          const parts = String(str).split(";");
          const eq = parts[0].indexOf("=");
          const name = (eq < 0 ? "" : parts[0].slice(0, eq)).trim();
          const value = eq < 0 ? parts[0].trim() : parts[0].slice(eq + 1).trim();
          if (!name && !value) return;
          let remove = false;
          for (const a of parts.slice(1)) {
            const [k, v] = a.split("=").map((s) => (s || "").trim());
            if (/^max-age$/i.test(k) && Number(v) <= 0) remove = true;
            if (/^expires$/i.test(k) && Date.parse(v) <= Date.now()) remove = true;
          }
          const jar = readJar();
          if (remove) delete jar[name]; else jar[name] = value;
          realLocal.setItem(jarKey, JSON.stringify(jar));
        },
      });

      // Other devices' storage changes and broadcasts must not reach this one.
      addEventListener("storage", (e) => e.stopImmediatePropagation(), true);
      if (window.BroadcastChannel) {
        const RealBC = window.BroadcastChannel;
        window.BroadcastChannel = class extends RealBC {
          constructor(name) { super(prefix + name); }
        };
      }
    } catch (e) { /* storage blocked: leave the page as it is */ }
  }

  const post = (msg) => {
    try { window.parent.postMessage(Object.assign({ __rdt: true }, msg), "*"); } catch (e) { /* ignore */ }
  };

  // ── Scroll sync ───────────────────────────────────────────
  let applying = false;
  let ticking = false;
  const scroller = () => document.scrollingElement || document.documentElement;
  addEventListener("scroll", () => {
    if (applying || ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const el = scroller();
      const max = el.scrollHeight - el.clientHeight;
      post({ type: "scroll", ratio: max > 0 ? el.scrollTop / max : 0 });
    });
  }, { passive: true });

  // ── Horizontal overflow detection ─────────────────────────
  let offenders = [];
  const describe = (el, vw) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) s += "." + cls.join(".");
    const r = el.getBoundingClientRect();
    const over = Math.round(Math.max(r.right + scrollX - vw, -(r.left + scrollX)));
    return { selector: s, overflowBy: over, width: Math.round(r.width) };
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox !== "visible") return true;
    }
    return false;
  };
  function checkOverflow() {
    if (!document.body) return;
    const docEl = document.documentElement;
    const vw = docEl.clientWidth;
    const found = [];
    const all = document.body.getElementsByTagName("*");
    for (let i = 0; i < all.length && found.length < 300; i++) {
      const el = all[i];
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // document coordinates, so a horizontally scrolled page doesn't flag everything
      const left = r.left + scrollX;
      const right = r.right + scrollX;
      if ((right > vw + 1 || left < -1) && !clippedByAncestor(el)) found.push(el);
    }
    // keep the deepest culprits: elements with no overflowing descendants
    const leaves = found.filter((el) => !found.some((o) => o !== el && el.contains(o)));
    offenders = leaves;
    post({
      type: "overflow",
      page: docEl.scrollWidth > vw + 1,
      scrollWidth: docEl.scrollWidth,
      viewport: vw,
      items: leaves.slice(0, 25).map((el) => describe(el, vw)),
      total: leaves.length,
    });
  }
  let highlightOn = false;
  function highlight(on, focus) {
    highlightOn = on;
    let style = document.getElementById("__rdt_style");
    if (!style) {
      style = document.createElement("style");
      style.id = "__rdt_style";
      style.textContent = "[data-rdt-off]{outline:2px dashed #e11d48!important;outline-offset:-2px!important;background-color:rgba(225,29,72,.10)!important}";
      document.head.appendChild(style);
    }
    document.querySelectorAll("[data-rdt-off]").forEach((n) => n.removeAttribute("data-rdt-off"));
    if (!on) return;
    offenders.forEach((el) => el.setAttribute("data-rdt-off", ""));
    const target = typeof focus === "number" ? offenders[focus] : offenders[0];
    if (target) target.scrollIntoView({ block: "center", inline: "nearest" });
  }

  // ── Breakpoints used by the page's CSS ────────────────────
  function collectBreakpoints() {
    const counts = {};
    const add = (kind, px) => {
      const key = kind + ":" + px;
      counts[key] = (counts[key] || 0) + 1;
    };
    const toPx = (v, u) => Math.round(parseFloat(v) * (u === "px" ? 1 : 16));
    const parse = (text) => {
      text.replace(/\((min|max)-width\s*:\s*([\d.]+)(px|em|rem)\)/g, (_, k, v, u) => { add(k, toPx(v, u)); return ""; });
      text.replace(/\(\s*width\s*(>=|>|<=|<)\s*([\d.]+)(px|em|rem)\s*\)/g, (_, op, v, u) => { add(op[0] === ">" ? "min" : "max", toPx(v, u)); return ""; });
      text.replace(/\(\s*([\d.]+)(px|em|rem)\s*(<=|<)\s*width\s*\)/g, (_, v, u) => { add("min", toPx(v, u)); return ""; });
    };
    const walk = (rules, depth) => {
      if (!rules || depth > 6) return;
      for (let i = 0; i < rules.length; i++) {
        const r = rules[i];
        try {
          if (r.media && r.cssRules) parse(r.media.mediaText);
          if (r.styleSheet) walk(r.styleSheet.cssRules, depth + 1);
          if (r.cssRules) walk(r.cssRules, depth + 1);
        } catch (e) { /* cross-origin */ }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try { walk(sheet.cssRules, 0); } catch (e) { /* cross-origin sheet */ }
    }
    const values = Object.keys(counts).map((k) => {
      const [kind, px] = k.split(":");
      return { kind, px: Number(px), count: counts[k] };
    });
    post({ type: "breakpoints", values });
  }

  function meta() {
    const vp = document.querySelector('meta[name="viewport"]');
    post({ type: "meta", title: document.title, viewport: vp ? vp.getAttribute("content") : null, href: document.baseURI });
  }

  // ── Navigation sync ───────────────────────────────────────
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    const href = a.href;
    if (!/^https?:/i.test(href)) return;
    const cur = new URL(document.baseURI);
    const next = new URL(href);
    if (next.origin === cur.origin && next.pathname === cur.pathname && next.search === cur.search && next.hash) return; // in-page anchor
    e.preventDefault();
    post({ type: "navigate", href });
  });
  // SPA routers: a cross-origin pushState would throw under the proxy; keep the app running
  ["pushState", "replaceState"].forEach((name) => {
    const orig = history[name];
    history[name] = function () {
      try { return orig.apply(this, arguments); } catch (e) { /* proxied origin mismatch */ }
    };
  });

  // ── Commands from the tool ────────────────────────────────
  addEventListener("message", (e) => {
    const d = e.data;
    if (!d || !d.__rdt) return;
    if (d.type === "setScroll") {
      applying = true;
      const el = scroller();
      el.scrollTop = d.ratio * (el.scrollHeight - el.clientHeight);
      requestAnimationFrame(() => requestAnimationFrame(() => { applying = false; }));
    } else if (d.type === "highlight") {
      highlight(!!d.on, d.index);
    } else if (d.type === "go") {
      location.href = d.src;
    } else if (d.type === "recheck") {
      runAll();
    }
  });

  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { checkOverflow(); if (highlightOn) highlight(true); }, 400); };
  function runAll() { meta(); checkOverflow(); collectBreakpoints(); }

  const start = () => {
    post({ type: "ready" });
    runAll();
    setTimeout(runAll, 1500);
    addEventListener("resize", schedule);
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  addEventListener("load", () => setTimeout(runAll, 200));
}

export const INJECT_SCRIPT = "(" + inspector.toString() + ")();";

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
      const params = new URLSearchParams(location.search);
      const frameId = params.get("dev") || (/^__rdt:/.test(window.name) ? window.name.slice(6) : "frame");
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
          // All devices and sites share the tool origin's quota. When it's full, drop other
          // devices' and sites' data (never this one's) and try once more.
          setItem: (k, v) => {
            try { real.setItem(prefix + k, String(v)); } catch (err) {
              const other = [];
              for (let i = 0; i < real.length; i++) { const x = real.key(i); if (x && x.indexOf("__rdt:") === 0 && x.indexOf(prefix) !== 0) other.push(x); }
              if (!other.length) throw err;
              other.forEach((x) => real.removeItem(x));
              real.setItem(prefix + k, String(v));
            }
          },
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

      // Cookies: stored as real cookies of the tool's origin, renamed with a per-device + site prefix.
      // The proxy uses the same prefix (jarPrefix in handlers.mjs), so cookies set by the server
      // (a login) and by JS both reach the site, and each device keeps its own login.
      let h = 0x811c9dc5;
      const hs = frameId + "|" + target;
      for (let i = 0; i < hs.length; i++) { h ^= hs.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      const jar = "__rdt" + h.toString(36) + "_";
      const realCookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: () => realCookie.get.call(document).split(/;\s*/).filter((c) => c.indexOf(jar) === 0).map((c) => c.slice(jar.length)).join("; "),
        set: (str) => {
          const [pair, ...attrs] = String(str).split(";");
          const keep = attrs.map((x) => x.trim()).filter((x) => x && !/^(domain|path|samesite|secure|partitioned)\b/i.test(x));
          realCookie.set.call(document, [jar + pair.trim(), ...keep, "path=/", "samesite=lax"].join("; "));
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

    // ── Site requests through the proxy ───────────────────────
    // Relative URLs resolve against <base> (the real site), so fetch/XHR/forms would go
    // cross-origin: blocked by CORS and without the device's cookies. Send them via the proxy.
    try {
      const q = new URLSearchParams(location.search);
      const site = new URL(q.get("url")).origin;
      const via = (abs) => location.origin + "/__rdt/proxy?ua=" + (q.get("ua") || "desktop") + "&dev=" + encodeURIComponent(q.get("dev") || "") + "&url=" + encodeURIComponent(abs);
      // "api.example.com" and "www.example.com" belong to "example.com" (two labels, three for
      // "example.co.uk"). Close enough without a public-suffix list.
      const baseDomain = (h) => {
        const p = h.split(".");
        if (p.length <= 2) return h;
        return p.slice(p[p.length - 1].length === 2 && p[p.length - 2].length <= 3 ? -3 : -2).join(".");
      };
      const siteBase = baseDomain(new URL(site).hostname);
      const route = (u) => {
        try {
          const abs = new URL(u, document.baseURI);
          if (abs.origin === site) return via(abs.href);
          // The site's other subdomains (e.g. its API) only allow the site's own origin (CORS),
          // and the page now runs on the tool's origin, so send them via the proxy too.
          if (/^https?:$/.test(abs.protocol) && abs.origin !== location.origin && baseDomain(abs.hostname) === siteBase) return via(abs.href);
          // Absolute paths on the tool's own origin (not the proxy itself) belong to the site too.
          if (abs.origin === location.origin && abs.pathname.indexOf("/__rdt/") !== 0) return via(site + abs.pathname + abs.search + abs.hash);
        } catch (e) { /* leave as is */ }
        return null;
      };
      const realFetch = window.fetch;
      window.fetch = function (input, init) {
        if (input instanceof Request) {
          const to = route(input.url);
          return realFetch.call(this, to ? new Request(to, input) : input, init);
        }
        const to = route(String(input));
        return realFetch.call(this, to || input, init);
      };
      const realOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, u) {
        const args = Array.prototype.slice.call(arguments);
        const to = route(String(u));
        if (to) args[1] = to;
        return realOpen.apply(this, args);
      };
      // Stylesheets and font preloads the page adds later (e.g. Next.js on navigation) would load
      // straight from the site, and their fonts are then blocked by CORS. Point them at the proxy
      // before they are inserted, like the server does for the ones in the HTML.
      const routeLink = (el) => {
        if (!el || el.nodeName !== "LINK") return;
        const rel = (el.getAttribute("rel") || "").toLowerCase();
        const font = rel.indexOf("preload") !== -1 && (el.getAttribute("as") || "").toLowerCase() === "font";
        if (rel.indexOf("stylesheet") === -1 && !font) return;
        const href = el.getAttribute("href");
        const to = href && route(href);
        if (!to) return;
        el.removeAttribute("integrity");
        el.setAttribute("href", to);
      };
      const routeNodes = (nodes) => {
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n && n.nodeType === 1) routeLink(n);
          else if (n && n.nodeType === 11) n.querySelectorAll("link").forEach(routeLink);
        }
      };
      ["appendChild", "insertBefore", "replaceChild"].forEach((name) => {
        const orig = Node.prototype[name];
        Node.prototype[name] = function (node) {
          routeNodes([node]);
          return orig.apply(this, arguments);
        };
      });
      ["append", "prepend", "before", "after", "replaceWith"].forEach((name) => {
        const orig = Element.prototype[name];
        if (!orig) return;
        Element.prototype[name] = function () {
          routeNodes(arguments);
          return orig.apply(this, arguments);
        };
      });
      // Returns true when it navigated itself (GET form); otherwise points the form at the proxy.
      const routeForm = (form, submitter) => {
        if (form.target && form.target !== "_self") return false;
        const action = form.getAttribute("action") ? form.action : document.baseURI;
        const to = route(action);
        if (!to) return false;
        if ((form.method || "get").toLowerCase() === "get") {
          // GET replaces the action's query with the fields, so build the URL here.
          const u = new URL(action);
          u.search = new URLSearchParams(new FormData(form, submitter)).toString();
          location.href = via(u.href);
          return true;
        }
        form.action = to;
        return false;
      };
      document.addEventListener("submit", (e) => {
        if (e.defaultPrevented || !e.target) return;
        if (routeForm(e.target, e.submitter)) e.preventDefault();
      }, true);

      // Page navigations that would leave the proxy. Relative URLs resolve against <base> (the real
      // site), so `location.href = "/pricing"`, a router's hard navigation, or even a reload of
      // location.pathname ("/__rdt/proxy?...") would load the site itself in the frame, which most
      // sites refuse ("refused to connect"). location can't be patched, but the Navigation API
      // lets us cancel the navigation and redo it through the proxy.
      if (window.navigation && navigation.addEventListener) {
        navigation.addEventListener("navigate", (e) => {
          if (!e.cancelable || e.hashChange || e.downloadRequest || e.navigationType === "traverse" || e.formData) return;
          let dest;
          try { dest = new URL(e.destination.url); } catch (err) { return; }
          let to = null;
          // Our own proxy URL, resolved against the site by mistake: point it back at the tool.
          if (dest.origin === site && dest.pathname.indexOf("/__rdt/") === 0) to = location.origin + dest.pathname + dest.search;
          else if (dest.origin === site) to = via(dest.href);
          else if (dest.origin === location.origin && dest.pathname.indexOf("/__rdt/") !== 0) to = via(site + dest.pathname + dest.search + dest.hash);
          if (!to) return;
          e.preventDefault();
          // Same page as now (a router "hard refresh" after a mismatch): staying put beats a reload loop.
          if (to === location.href) return;
          location.href = to;
        });
      }
      // form.submit() from JS fires no submit event.
      const realSubmit = HTMLFormElement.prototype.submit;
      HTMLFormElement.prototype.submit = function () {
        if (!routeForm(this)) realSubmit.call(this);
      };
    } catch (e) { /* not a proxied page */ }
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

  // Under the proxy the page runs on the tool's origin, so a site that builds links from
  // location.origin ("https://tool/pricing") or reads location.href gets tool URLs. Map them back
  // to the real site, so the tool never opens its own address in a preview.
  const toSite = (href) => {
    try {
      const u = new URL(href, document.baseURI);
      if (location.pathname !== "/__rdt/proxy" || u.origin !== location.origin) return u.href;
      if (u.pathname === "/__rdt/proxy") return new URL(u.searchParams.get("url")).href;
      if (u.pathname.indexOf("/__rdt/") === 0) return null;
      return new URL(new URLSearchParams(location.search).get("url")).origin + u.pathname + u.search + u.hash;
    } catch (err) { return null; }
  };

  // ── Navigation sync ───────────────────────────────────────
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    if (!/^https?:/i.test(a.href)) return;
    const href = toSite(a.href);
    if (!href) return;
    const cur = new URL(document.baseURI);
    const next = new URL(href);
    if (next.origin === cur.origin && next.pathname === cur.pathname && next.search === cur.search && next.hash) return; // in-page anchor
    e.preventDefault();
    post({ type: "navigate", href });
  });
  // SPA routers: under the proxy, <base> makes "/pricing" resolve to the real site, so pushState
  // throws (cross-origin) and the router's link click would silently do nothing. Turn a failed
  // pushState to another page into a real navigation, which the tool loads through the proxy.
  ["pushState", "replaceState"].forEach((name) => {
    const orig = history[name];
    history[name] = function (state, title, u) {
      try { return orig.apply(this, arguments); } catch (e) {
        if (name !== "pushState" || u == null) return;
        try {
          const next = new URL(String(u), document.baseURI);
          const cur = new URL(document.baseURI);
          if (/^https?:$/.test(next.protocol) && (next.origin !== cur.origin || next.pathname !== cur.pathname || next.search !== cur.search)) {
            const href = toSite(next.href);
            if (href) post({ type: "navigate", href });
          }
        } catch (err) { /* not a URL */ }
      }
    };
  });

  // ── Snapshot for Compare (visible text, to diff A and B) ──
  let wantSnap = false;
  let snapEls = [];
  let snapTimer = 0;
  function snapshot() {
    const items = [];
    const els = [];
    const all = document.body ? document.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,a,button,li,td,th,label,span,strong,em,b,small,div,img,input,textarea,select,figcaption,blockquote,dt,dd") : [];
    for (let i = 0; i < all.length && items.length < 1500; i++) {
      const el = all[i];
      let text = "";
      if (el.tagName === "IMG") text = "img: " + ((el.getAttribute("alt") || "").trim() || (el.currentSrc || el.src || "").split("/").pop().split("?")[0]);
      else if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) text = "field: " + (el.getAttribute("placeholder") || el.getAttribute("aria-label") || el.name || el.type || "");
      else for (const n of el.childNodes) if (n.nodeType === 3) text += " " + n.textContent; // own text only, so nothing is counted twice
      text = text.replace(/\s+/g, " ").trim().slice(0, 160);
      if (!text || text === "img:" || text === "field:") continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      items.push({ t: el.tagName.toLowerCase(), x: text, y: Math.round(r.top + scrollY) });
      els.push(el);
    }
    snapEls = els;
    post({ type: "snapshot", items, height: document.documentElement.scrollHeight, title: document.title });
  }
  const snapSoon = () => { if (!wantSnap) return; clearTimeout(snapTimer); snapTimer = setTimeout(snapshot, 1200); };
  function reveal(index) {
    const el = snapEls[index];
    if (!el || !el.isConnected) return;
    el.scrollIntoView({ block: "center" });
    const old = el.style.outline;
    el.style.outline = "3px solid #d946ef";
    setTimeout(() => { el.style.outline = old; }, 2000);
  }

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
    } else if (d.type === "wantSnapshot") {
      wantSnap = true;
      snapSoon();
    } else if (d.type === "reveal") {
      reveal(d.index);
    } else if (d.type === "recheck") {
      runAll();
    }
  });

  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { checkOverflow(); if (highlightOn) highlight(true); }, 400); snapSoon(); };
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

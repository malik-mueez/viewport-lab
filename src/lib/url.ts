export type LoadMode = "auto" | "proxy" | "direct";

/** Accepts "example.com", "localhost:3000", full URLs. */
export function normalizeUrl(input: string): string {
  const raw = input.trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/i.test(raw)) return `http://${raw}`;
  return `https://${raw}`;
}

export function isLocal(url: string) {
  try {
    const u = new URL(url);
    return u.origin === location.origin || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(u.hostname) || u.hostname.endsWith(".localhost")
      || /^(192\.168|10|127)\./.test(u.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname) || u.hostname.endsWith(".local");
  } catch {
    return false;
  }
}

/**
 * `hosted`: the proxy runs on a public server (Vercel). It can't reach the visitor's own machine, so
 * local addresses (localhost, 192.168.x…) always load directly there, even when Proxy is picked.
 */
export function resolveMode(mode: LoadMode, url: string, proxyAvailable: boolean, hosted = false): "proxy" | "direct" {
  if (!proxyAvailable) return "direct";
  if (hosted && isLocal(url)) return "direct";
  if (mode === "auto") return isLocal(url) ? "direct" : "proxy";
  return mode;
}

/** dev: the frame's key, so the proxy keeps cookies and storage per device. */
export function frameSrc(url: string, mode: "proxy" | "direct", mobile: boolean, dev = "") {
  if (!url) return "about:blank";
  return mode === "proxy" ? `/__rdt/proxy?ua=${mobile ? "mobile" : "desktop"}&dev=${encodeURIComponent(dev)}&url=${encodeURIComponent(url)}` : url;
}

/** Map a path clicked on site A onto site B's origin (for compare + sync navigation). */
export function mapToOrigin(href: string, otherBase: string) {
  try {
    const from = new URL(href);
    const to = new URL(otherBase);
    return to.origin + from.pathname + from.search + from.hash;
  } catch {
    return otherBase;
  }
}

export function hostLabel(url: string) {
  try {
    const u = new URL(url);
    return u.host + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

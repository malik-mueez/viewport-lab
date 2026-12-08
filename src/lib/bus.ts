import { useStore } from "./store";
import { frameSrc, mapToOrigin, resolveMode } from "./url";

/**
 * Message bus between the tool and the inspector running inside each preview.
 * Frames register their contentWindow with a key and a group ("a" = main URL, "b" = compare URL).
 */
interface FrameInfo {
  key: string;
  group: "a" | "b";
  mobile: boolean;
}
const frames = new Map<Window, FrameInfo>();

export function registerFrame(win: Window, info: FrameInfo) {
  frames.set(win, info);
  return () => {
    frames.delete(win);
  };
}

export function sendToFrame(key: string, msg: Record<string, unknown>) {
  for (const [win, info] of frames) if (info.key === key) win.postMessage({ __rdt: true, ...msg }, "*");
}

export function broadcast(msg: Record<string, unknown>, except?: Window) {
  for (const win of frames.keys()) if (win !== except) win.postMessage({ __rdt: true, ...msg }, "*");
}

export function startBus() {
  const onMessage = (e: MessageEvent) => {
    const d = e.data;
    if (!d || d.__rdt !== true || !e.source) return;
    const info = frames.get(e.source as Window);
    if (!info) return;
    const st = useStore.getState();
    switch (d.type) {
      case "ready":
        st.report(info.key, { ready: true });
        // Compare frames send a text snapshot (and resend it when the page changes).
        if (info.key.startsWith("cmp:")) (e.source as Window).postMessage({ __rdt: true, type: "wantSnapshot" }, "*");
        break;
      case "snapshot":
        st.report(info.key, { snapshot: { items: d.items, height: d.height, title: d.title } });
        break;
      case "scroll":
        if (st.syncScroll) broadcast({ type: "setScroll", ratio: d.ratio }, e.source as Window);
        // Compare: A and B of the same device always scroll together, so overlay/difference line up.
        else if (info.key.startsWith("cmp:")) sendToFrame(info.key.replace(/^cmp:(a|b)/, (_m, g) => `cmp:${g === "a" ? "b" : "a"}`), { type: "setScroll", ratio: d.ratio });
        break;
      case "overflow":
        st.report(info.key, { overflow: { page: d.page, scrollWidth: d.scrollWidth, viewport: d.viewport, items: d.items, total: d.total } });
        break;
      case "meta":
        st.report(info.key, { meta: { title: d.title, viewport: d.viewport, href: d.href } });
        break;
      case "breakpoints":
        st.report(info.key, { breakpoints: d.values });
        break;
      case "navigate": {
        if (st.syncNav) {
          if (info.group === "a") {
            st.navigate(d.href);
            if (st.view === "compare" && st.compare.urlB) st.set({ compare: { ...st.compare, urlB: mapToOrigin(d.href, st.compare.urlB) } });
          } else {
            st.set({ compare: { ...st.compare, urlB: d.href } });
            st.navigate(mapToOrigin(d.href, st.url));
          }
        } else {
          // navigate just this frame
          const mode = resolveMode(st.loadMode, d.href, st.server.proxy, st.server.hosted);
          (e.source as Window).postMessage({ __rdt: true, type: "go", src: new URL(frameSrc(d.href, mode, info.mobile, info.key), location.href).href }, "*");
        }
        break;
      }
    }
  };
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

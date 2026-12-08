import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Device } from "../data/devices";
import { registerFrame } from "../lib/bus";
import { useStore } from "../lib/store";
import { frameSrc, resolveMode } from "../lib/url";

interface Props {
  frameKey: string;
  device: Device;
  url: string;
  group?: "a" | "b";
  scale: number;
  chrome?: boolean;
  screenRef?: (el: HTMLDivElement | null) => void;
  className?: string;
  style?: CSSProperties;
  /** Render only the screen (for overlays) */
  bare?: boolean;
}

/** One live preview: an iframe at the device's CSS size, scaled to fit, optionally inside a device bezel. */
export function DeviceFrame({ frameKey, device, url, group = "a", scale, chrome = true, screenRef, className = "", style, bare }: Props) {
  const reloadKey = useStore((s) => s.reloadKey);
  const loadMode = useStore((s) => s.loadMode);
  const proxyOk = useStore((s) => s.server.proxy);
  const hosted = useStore((s) => s.server.hosted);
  const checked = useStore((s) => s.server.checked);
  const mode = resolveMode(loadMode, url, proxyOk, hosted);
  // Until /__rdt/health answers we don't know if the proxy exists. Loading now would open the site
  // directly, and most sites refuse to be framed ("refused to connect"), so wait.
  const src = checked ? frameSrc(url, mode, device.mobile, frameKey) : "about:blank";
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    return registerFrame(win, { key: frameKey, group, mobile: device.mobile });
  }, [frameKey, group, device.mobile, src, reloadKey]);

  const w = device.width;
  const h = device.height;
  const screen = (
    <div ref={screenRef} className="relative overflow-hidden bg-white" style={{ width: w * scale, height: h * scale }}>
      {/* color-scheme "light dark": the page follows the OS setting, not the tool's own dark theme */}
      <iframe
        key={`${src}-${reloadKey}`}
        ref={iframeRef}
        src={src}
        name={`__rdt:${frameKey}`}
        title={`${device.name} preview`}
        onLoad={() => setLoading(false)}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock"
        // local-network-access: newer Chrome asks before a public page may load localhost in a frame
        allow="clipboard-write; fullscreen; local-network-access"
        className="absolute top-0 left-0 border-0 bg-white"
        style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0", colorScheme: "light dark" }}
      />
      {loading && url && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-accent/15">
          <div className="h-full w-1/3 animate-[rdt-load_1.1s_ease-in-out_infinite] bg-accent" />
        </div>
      )}
    </div>
  );

  if (bare || !chrome) {
    return (
      <div className={`overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgb(15_23_42/0.12),0_8px_24px_-12px_rgb(15_23_42/0.35)] ${className}`} style={style}>
        {screen}
      </div>
    );
  }

  const isHandheld = device.category === "phone" || device.category === "tablet" || (device.category === "custom" && device.mobile);
  if (isHandheld) {
    const bezel = Math.max(5, Math.round((device.category === "tablet" ? 14 : 10) * Math.sqrt(scale) * 1.3));
    const radius = Math.max(12, Math.round((device.category === "tablet" ? 26 : 44) * scale + bezel));
    return (
      <div
        className={`bg-[#1b1e24] shadow-[0_0_0_1px_rgb(0_0_0/0.2),0_18px_40px_-18px_rgb(15_23_42/0.55)] dark:bg-[#2a2e37] ${className}`}
        style={{ padding: bezel, borderRadius: radius, ...style }}
      >
        <div className="overflow-hidden" style={{ borderRadius: Math.max(6, radius - bezel) }}>{screen}</div>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded-lg bg-white shadow-[0_0_0_1px_rgb(15_23_42/0.14),0_18px_40px_-18px_rgb(15_23_42/0.5)] dark:bg-[#232731] ${className}`} style={style}>
      <div className="flex h-7 items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-2.5 dark:border-slate-700 dark:bg-[#232731]">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 min-w-0 flex-1 truncate rounded bg-white px-2 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">{url || "about:blank"}</span>
      </div>
      {screen}
    </div>
  );
}

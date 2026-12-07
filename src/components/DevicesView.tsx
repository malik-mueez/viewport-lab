import { useRef, useState } from "react";
import type { Device } from "../data/devices";
import { capture } from "../lib/screenshot";
import { allDevices, oriented, useStore } from "../lib/store";
import { useSize } from "../lib/useSize";
import { DeviceFrame } from "./DeviceFrame";
import { Issues } from "./Issues";
import { PageCheck } from "./PageCheck";
import { buttonClass, Icon, IconButton, Segmented, Switch } from "./ui";

const ZOOMS = [0.25, 0.33, 0.5, 0.75, 1];
const CHROME_H = 34; // browser bar / bezel allowance

function DeviceCard({ device, scale, index, count }: { device: Device; scale: number; index: number; count: number }) {
  const url = useStore((s) => s.url);
  const showFrames = useStore((s) => s.showFrames);
  const rotated = useStore((s) => !!s.rotated[device.id]);
  const report = useStore((s) => s.reports[`dev:${device.id}`]);
  const { rotate, removeDevice, moveDevice, notify } = useStore.getState();
  const screenEl = useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState(false);
  const d = oriented(device, rotated);

  const shoot = async () => {
    setBusy(true);
    try {
      await capture(url, d, screenEl.current, `${device.name}${rotated ? " landscape" : ""}`);
      notify(`Captured ${device.name}`);
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-start gap-2" data-device-card={device.id}>
      <div className="flex items-start justify-between gap-2" style={{ width: Math.max(d.width * scale + 20, 290) }}>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{device.name}</p>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {d.width} × {d.height} <span className="text-slate-400 dark:text-slate-500">@{d.dpr}x</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton icon="left" label="Move left" disabled={index === 0} onClick={() => moveDevice(device.id, -1)} />
          <IconButton icon="right" label="Move right" disabled={index === count - 1} onClick={() => moveDevice(device.id, 1)} />
          <IconButton icon="rotate" label="Rotate" active={rotated} onClick={() => rotate(device.id)} />
          <IconButton icon="camera" label="Screenshot" disabled={busy || !url} onClick={shoot} className={busy ? "animate-pulse" : ""} />
          <IconButton icon="close" label="Remove device" onClick={() => removeDevice(device.id)} />
        </div>
      </div>
      {url && <Issues frameKey={`dev:${device.id}`} report={report} />}
      <DeviceFrame frameKey={`dev:${device.id}`} device={d} url={url} scale={scale} chrome={showFrames} screenRef={(el) => (screenEl.current = el)} />
    </div>
  );
}

export function DevicesView() {
  const selected = useStore((s) => s.selected);
  const custom = useStore((s) => s.customDevices);
  const rotatedMap = useStore((s) => s.rotated);
  const zoom = useStore((s) => s.zoom);
  const layout = useStore((s) => s.layout);
  const showFrames = useStore((s) => s.showFrames);
  const url = useStore((s) => s.url);
  const set = useStore((s) => s.set);
  const notify = useStore((s) => s.notify);
  const [canvasRef, size] = useSize<HTMLDivElement>();
  const [capturing, setCapturing] = useState<string | null>(null);

  const devices = selected.map((id) => allDevices(custom).find((d) => d.id === id)).filter(Boolean) as Device[];
  const [checking, setChecking] = useState(false);
  const tallest = Math.max(1, ...devices.map((d) => oriented(d, rotatedMap[d.id]).height));
  const fitScale = Math.min(1, Math.max(0.12, (size.height - 120 - CHROME_H) / tallest));
  const scale = zoom === "fit" ? fitScale : zoom;

  const captureAll = async () => {
    for (const d of devices) {
      setCapturing(d.name);
      const el = document.querySelector<HTMLElement>(`[data-device-card="${d.id}"] iframe`)?.parentElement ?? null;
      try {
        el?.scrollIntoView({ inline: "center", block: "nearest" });
        await capture(url, oriented(d, rotatedMap[d.id]), el, d.name);
      } catch (e) {
        notify(`${d.name}: ${(e as Error).message}`, "error");
        break;
      }
    }
    setCapturing(null);
    set({ shotsOpen: true });
  };

  return (
    <div className="flex h-full flex-col">
      {checking && <PageCheck devices={devices.map((d) => oriented(d, rotatedMap[d.id]))} onClose={() => setChecking(false)} />}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#161a22]">
        <button className={buttonClass.secondary} onClick={() => set({ libraryOpen: true })}>
          <Icon name="plus" /> Devices <span className="text-slate-400">{devices.length}</span>
        </button>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Zoom</span>
          <Segmented
            label="Zoom"
            size="sm"
            value={zoom === "fit" ? "fit" : String(zoom)}
            onChange={(v) => set({ zoom: v === "fit" ? "fit" : Number(v) })}
            options={[{ value: "fit", label: `Fit ${Math.round(fitScale * 100)}%` }, ...ZOOMS.map((z) => ({ value: String(z), label: `${Math.round(z * 100)}%` }))]}
          />
        </div>
        <Segmented label="Layout" size="sm" value={layout} onChange={(v) => set({ layout: v })} options={[{ value: "row", label: "One row" }, { value: "wrap", label: "Wrap" }]} />
        <Switch checked={showFrames} onChange={(v) => set({ showFrames: v })} label="Device frames" />
        <div className="ml-auto flex items-center gap-2">
          <button className={buttonClass.secondary} disabled={!url || !devices.length} onClick={() => setChecking(true)} title="Open a list of pages on every device and list layout problems">
            <Icon name="list" /> Check pages
          </button>
          <button className={buttonClass.primary} disabled={!url || !devices.length || !!capturing} onClick={captureAll}>
            <Icon name="camera" /> {capturing ? `Capturing ${capturing}…` : "Capture all"}
          </button>
        </div>
      </div>

      <div ref={canvasRef} className="canvas-grid min-h-0 flex-1 overflow-auto">
        {devices.length === 0 ? (
          <div className="grid h-full place-items-center p-8 text-center">
            <div>
              <p className="font-medium">No devices selected</p>
              <button className={`${buttonClass.primary} mt-3`} onClick={() => set({ libraryOpen: true })}>Add devices</button>
            </div>
          </div>
        ) : (
          <div className={`flex items-start gap-10 p-8 ${layout === "wrap" ? "flex-wrap" : "w-max"}`}>
            {devices.map((d, i) => (
              <DeviceCard key={d.id} device={d} scale={scale} index={i} count={devices.length} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

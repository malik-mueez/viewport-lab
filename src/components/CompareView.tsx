import { useRef, useState, type PointerEvent as RPE } from "react";
import { allDevices, useStore, type CompareMode } from "../lib/store";
import { hostLabel, normalizeUrl } from "../lib/url";
import { useSize } from "../lib/useSize";
import { DeviceFrame } from "./DeviceFrame";
import { Issues } from "./Issues";
import { buttonClass, inputClass, Segmented } from "./ui";

export function CompareView() {
  const url = useStore((s) => s.url);
  const cmp = useStore((s) => s.compare);
  const custom = useStore((s) => s.customDevices);
  const reports = useStore((s) => s.reports);
  const set = useStore((s) => s.set);
  const [canvasRef, size] = useSize<HTMLDivElement>();
  const [draftB, setDraftB] = useState(cmp.urlB);
  const [front, setFront] = useState<"a" | "b">("b");
  const stage = useRef<HTMLDivElement>(null);

  const devices = allDevices(custom);
  const device = devices.find((d) => d.id === cmp.deviceId) ?? devices[3];
  const patch = (p: Partial<typeof cmp>) => set({ compare: { ...cmp, ...p } });

  const side = cmp.mode === "side";
  const availW = size.width - (side ? 120 : 80);
  const availH = size.height - 110;
  const scale = Math.max(0.12, Math.min(1, availW / (device.width * (side ? 2 : 1)), availH / device.height));

  const dragSwipe = (e: RPE<HTMLDivElement>) => {
    const el = stage.current!;
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      patch({ swipe: Math.round(Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100))) });
    };
    const up = () => {
      document.body.classList.remove("rdt-dragging");
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    document.body.classList.add("rdt-dragging");
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    move(e.nativeEvent);
  };

  const label = (g: "A" | "B", u: string) => (
    <p className="flex items-center gap-2 text-sm">
      <span className={`grid size-5 place-items-center rounded text-[11px] font-bold text-white ${g === "A" ? "bg-accent" : "bg-fuchsia-600"}`}>{g}</span>
      <span className="truncate font-medium">{hostLabel(u)}</span>
    </p>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#161a22]">
        <form
          className="flex min-w-[260px] flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            patch({ urlB: normalizeUrl(draftB) });
          }}
        >
          <span className="grid size-5 shrink-0 place-items-center rounded bg-fuchsia-600 text-[11px] font-bold text-white">B</span>
          <input className={`${inputClass} min-w-0 flex-1`} placeholder="Second URL, e.g. staging.yoursite.com" value={draftB} onChange={(e) => setDraftB(e.target.value)} aria-label="URL B" />
          <button className={buttonClass.secondary}>Load B</button>
        </form>
        <select className={inputClass} value={device.id} onChange={(e) => patch({ deviceId: e.target.value })} aria-label="Device">
          {devices.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.width}×{d.height})</option>)}
        </select>
        <Segmented<CompareMode>
          label="Comparison mode"
          size="sm"
          value={cmp.mode}
          onChange={(mode) => patch({ mode })}
          options={[
            { value: "side", label: "Side by side" },
            { value: "overlay", label: "Overlay", title: "B on top of A with adjustable opacity" },
            { value: "difference", label: "Difference", title: "Identical pixels turn black; changes light up" },
            { value: "swipe", label: "Swipe", title: "Drag the divider to reveal A or B" },
          ]}
        />
        {cmp.mode === "overlay" && (
          <label className="flex items-center gap-2 text-xs text-slate-500">
            A
            <input type="range" min={0} max={1} step={0.01} value={cmp.opacity} onChange={(e) => patch({ opacity: +e.target.value })} className="w-28 accent-accent" aria-label="Opacity of B" />
            B
          </label>
        )}
        {(cmp.mode === "overlay" || cmp.mode === "difference") && (
          <Segmented label="Interact with" size="sm" value={front} onChange={setFront} options={[{ value: "a", label: "Click A" }, { value: "b", label: "Click B" }]} />
        )}
      </div>

      <div ref={canvasRef} className="canvas-grid min-h-0 flex-1 overflow-auto">
        {!url || !cmp.urlB ? (
          <div className="grid h-full place-items-center p-8 text-center">
            <div className="max-w-md space-y-2">
              <p className="font-medium">Compare two versions of a page</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {url ? "Enter a second URL above — your staging site, a branch preview, or a competitor." : "Enter the main URL at the top first, then a second URL here."} Scroll and clicks stay in sync between A and B.
              </p>
              {url && (
                <button className={`${buttonClass.secondary} mt-2`} onClick={() => { setDraftB(url); patch({ urlB: url }); }}>
                  Use the same URL for B
                </button>
              )}
            </div>
          </div>
        ) : side ? (
          <div className="flex w-max items-start gap-10 p-8">
            {(["a", "b"] as const).map((g) => (
              <div key={g} className="space-y-2" style={{ width: device.width * scale }}>
                {label(g === "a" ? "A" : "B", g === "a" ? url : cmp.urlB)}
                <Issues frameKey={`cmp:${g}`} report={reports[`cmp:${g}`]} />
                <DeviceFrame frameKey={`cmp:${g}`} group={g} device={device} url={g === "a" ? url : cmp.urlB} scale={scale} chrome={false} />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex w-max flex-col gap-3 p-8">
            <div className="flex flex-wrap items-center gap-6">
              {label("A", url)}
              {label("B", cmp.urlB)}
            </div>
            <div ref={stage} className="relative" style={{ width: device.width * scale, height: device.height * scale }}>
              <DeviceFrame frameKey="cmp:a" group="a" device={device} url={url} scale={scale} bare className="absolute inset-0" style={{ pointerEvents: front === "a" || cmp.mode === "swipe" ? "auto" : "none" }} />
              <DeviceFrame
                frameKey="cmp:b"
                group="b"
                device={device}
                url={cmp.urlB}
                scale={scale}
                bare
                className="absolute inset-0"
                style={{
                  opacity: cmp.mode === "overlay" ? cmp.opacity : 1,
                  mixBlendMode: cmp.mode === "difference" ? "difference" : undefined,
                  clipPath: cmp.mode === "swipe" ? `inset(0 0 0 ${cmp.swipe}%)` : undefined,
                  pointerEvents: cmp.mode === "swipe" || front === "b" ? "auto" : "none",
                }}
              />
              {cmp.mode === "swipe" && (
                <div className="absolute inset-y-0 z-10 -ml-px w-0.5 bg-fuchsia-600" style={{ left: `${cmp.swipe}%` }}>
                  <div
                    role="slider"
                    aria-label="Swipe position"
                    aria-valuenow={cmp.swipe}
                    tabIndex={0}
                    onPointerDown={dragSwipe}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowLeft") patch({ swipe: Math.max(0, cmp.swipe - 2) });
                      if (e.key === "ArrowRight") patch({ swipe: Math.min(100, cmp.swipe + 2) });
                    }}
                    className="absolute top-1/2 left-1/2 grid h-10 w-6 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-fuchsia-600 text-white shadow-lg focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                  >
                    <span className="text-[10px] leading-none">‹›</span>
                  </div>
                  <span className="absolute top-2 right-2 rounded bg-accent px-1.5 text-[10px] font-bold text-white">A</span>
                  <span className="absolute top-2 left-2 rounded bg-fuchsia-600 px-1.5 text-[10px] font-bold text-white">B</span>
                </div>
              )}
            </div>
            {cmp.mode === "difference" && <p className="text-xs text-slate-500">Black means identical. Anything bright is different between A and B.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

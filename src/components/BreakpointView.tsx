import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { activeRange, PRESETS, type Breakpoint } from "../data/breakpoints";
import { useStore } from "../lib/store";
import { useSize } from "../lib/useSize";
import { DeviceFrame } from "./DeviceFrame";
import { Issues } from "./Issues";
import { buttonClass, Icon, inputClass } from "./ui";

const MIN = 280;
const BAND = ["bg-sky-500/15", "bg-violet-500/15", "bg-emerald-500/15", "bg-amber-500/20", "bg-rose-500/15", "bg-cyan-500/15", "bg-lime-500/20"];
const FLAG = ["bg-sky-600", "bg-violet-600", "bg-emerald-600", "bg-amber-600", "bg-rose-600", "bg-cyan-600", "bg-lime-600"];

function startDrag(e: RPE, onMove: (ev: PointerEvent) => void) {
  e.preventDefault();
  document.body.classList.add("rdt-dragging");
  const up = () => {
    document.body.classList.remove("rdt-dragging");
    removeEventListener("pointermove", onMove);
    removeEventListener("pointerup", up);
  };
  addEventListener("pointermove", onMove);
  addEventListener("pointerup", up);
}

export function BreakpointView() {
  const url = useStore((s) => s.url);
  const bp = useStore((s) => s.bp);
  const report = useStore((s) => s.reports.bp);
  const { set, addCustom, notify } = useStore.getState();
  const [canvasRef, size] = useSize<HTMLDivElement>();
  const rulerRef = useRef<HTMLDivElement>(null);
  const [customDraft, setCustomDraft] = useState("");
  const [sweeping, setSweeping] = useState(false);
  const sweepRaf = useRef(0);

  const patch = (p: Partial<typeof bp>) => set({ bp: { ...useStore.getState().bp, ...p } });

  // Breakpoints the page's own CSS uses (min-width queries mapped to their start, max-width to +1)
  const detected: Breakpoint[] = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of report?.breakpoints ?? []) {
      const px = b.kind === "max" ? b.px + 1 : b.px;
      if (px < 200 || px > 4000) continue;
      map.set(px, (map.get(px) ?? 0) + b.count);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([px]) => ({ name: `${px}`, px }));
  }, [report?.breakpoints]);

  const points: Breakpoint[] =
    bp.presetId === "detected" ? detected
    : bp.presetId === "custom" ? [...bp.custom].sort((a, b) => a - b).map((px, i) => ({ name: `bp${i + 1}`, px }))
    : (PRESETS.find((p) => p.id === bp.presetId) ?? PRESETS[0]).points;

  const max = Math.max(2560, bp.width + 100, ...points.map((p) => p.px + 200));
  const rulerW = Math.max(300, size.width - 64);
  const toX = (px: number) => ((px - MIN) / (max - MIN)) * rulerW;
  const toPx = (x: number) => Math.round(MIN + (x / rulerW) * (max - MIN));
  const range = activeRange(points, bp.width);
  const scale = Math.min(1, (size.width - 64) / bp.width);

  const stopSweep = () => {
    cancelAnimationFrame(sweepRaf.current);
    setSweeping(false);
  };
  useEffect(() => stopSweep, []);

  const sweep = () => {
    if (sweeping) return stopSweep();
    setSweeping(true);
    const from = 320;
    const to = Math.min(max - 100, Math.max(1440, (points.at(-1)?.px ?? 1280) + 160));
    const dur = 9000;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = ((now - t0) % (dur * 2)) / dur; // 0..2 ping-pong
      const p = t <= 1 ? t : 2 - t;
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      patch({ width: Math.round(from + (to - from) * eased) });
      sweepRaf.current = requestAnimationFrame(tick);
    };
    sweepRaf.current = requestAnimationFrame(tick);
  };

  const setWidth = (w: number) => {
    stopSweep();
    patch({ width: Math.max(200, Math.min(7680, Math.round(w))) });
  };

  const dragRuler = (e: RPE<HTMLDivElement>) => {
    const r = rulerRef.current!.getBoundingClientRect();
    const move = (ev: PointerEvent) => setWidth(toPx(ev.clientX - r.left));
    move(e.nativeEvent);
    startDrag(e, move);
  };

  const dragFrame = (axis: "x" | "y" | "xy") => (e: RPE) => {
    stopSweep();
    const sx = e.clientX, sy = e.clientY, w0 = bp.width, h0 = bp.height, s0 = scale;
    startDrag(e, (ev) => {
      const p: Partial<typeof bp> = {};
      // the frame is centered, so a 1px handle move = 2px of width
      if (axis !== "y") p.width = Math.max(200, Math.min(7680, Math.round(w0 + ((ev.clientX - sx) * 2) / s0)));
      if (axis !== "x") p.height = Math.max(200, Math.min(4320, Math.round(h0 + (ev.clientY - sy) / s0)));
      patch(p);
    });
  };

  const addEdgeDevices = () => {
    if (!points.length) return notify("Pick a breakpoint set first", "error");
    for (const p of points) {
      const label = /^\d+$/.test(p.name) ? `${p.px}` : `${p.name} ${p.px}`;
      addCustom({ name: `Below ${label}`, width: p.px - 1, height: bp.height, dpr: 1, mobile: p.px <= 1024 });
      addCustom({ name: `At ${label}`, width: p.px, height: bp.height, dpr: 1, mobile: p.px <= 1024 });
    }
    set({ view: "devices" });
    notify(`Added ${points.length * 2} edge sizes to Devices`);
  };

  const ticks = [];
  for (let px = Math.ceil(MIN / 50) * 50; px <= max; px += 50) ticks.push(px);
  const labelEvery = rulerW / ((max - MIN) / 100) < 34 ? 400 : 200;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#161a22]">
        <select className={inputClass} value={bp.presetId} onChange={(e) => patch({ presetId: e.target.value })} aria-label="Breakpoint set">
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="detected" disabled={!detected.length}>From this page’s CSS{detected.length ? ` (${detected.length})` : " (load a page)"}</option>
          <option value="custom">Custom</option>
        </select>
        {bp.presetId === "custom" && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const vals = customDraft.split(/[\s,]+/).map(Number).filter((n) => n >= 200 && n <= 4000);
              if (vals.length) patch({ custom: [...new Set([...bp.custom, ...vals])] });
              setCustomDraft("");
            }}
          >
            <input className={`${inputClass} w-40`} placeholder="e.g. 480, 900" value={customDraft} onChange={(e) => setCustomDraft(e.target.value)} aria-label="Add custom breakpoints" />
            <button className={buttonClass.secondary}>Add</button>
            {bp.custom.length > 0 && <button type="button" className="text-xs text-slate-500 hover:text-rose-600" onClick={() => patch({ custom: [] })}>Clear</button>}
          </form>
        )}
        <label className="flex items-center gap-1.5 text-sm">
          <span className="text-slate-500">W</span>
          <input className={`${inputClass} w-20 tabular-nums`} type="number" value={bp.width} onChange={(e) => setWidth(+e.target.value)} aria-label="Width" />
          <span className="text-slate-500">H</span>
          <input className={`${inputClass} w-20 tabular-nums`} type="number" value={bp.height} onChange={(e) => patch({ height: Math.max(200, +e.target.value) })} aria-label="Height" />
        </label>
        <button className={buttonClass.secondary} onClick={sweep} aria-pressed={sweeping}>
          <Icon name={sweeping ? "stop" : "play"} className="size-3.5" /> {sweeping ? "Stop sweep" : "Sweep widths"}
        </button>
        <button className={`${buttonClass.secondary} ml-auto`} onClick={addEdgeDevices} title="Adds each breakpoint and the pixel just below it as devices, so you can see both sides of every edge at once">
          Test every edge in Devices
        </button>
      </div>

      <div ref={canvasRef} className="canvas-grid min-h-0 flex-1 overflow-auto">
        {/* Ruler */}
        <div className="sticky top-0 z-20 border-b border-slate-300/70 bg-white/90 px-8 pt-3 pb-2 backdrop-blur dark:border-slate-800 dark:bg-[#12151c]/90">
          <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-3xl font-semibold tracking-tight tabular-nums">{bp.width}<span className="text-lg text-slate-400">px</span></p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">{range.current.name}</span>{" "}
              covers {range.current.px || 0}–{range.max === Infinity ? "up" : `${range.max}px`}
              {range.next && <>. Next: <button className="text-accent hover:underline" onClick={() => setWidth(range.next!.px)}>{range.next.name} at {range.next.px}</button></>}
            </p>
            <div className="ml-auto flex flex-wrap gap-1">
              {points.map((p, i) => (
                <span key={p.px} className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs dark:border-slate-700">
                  <button onClick={() => setWidth(p.px - 1)} className="px-1.5 py-1 text-slate-500 tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800" title={`Just below ${p.name}`}>{p.px - 1}</button>
                  <button onClick={() => setWidth(p.px)} className={`px-1.5 py-1 font-medium text-white tabular-nums ${FLAG[i % FLAG.length]}`} title={`Start of ${p.name}`}>{p.name} {p.px}</button>
                </span>
              ))}
            </div>
          </div>

          <div
            ref={rulerRef}
            onPointerDown={dragRuler}
            role="slider"
            aria-label="Viewport width"
            aria-valuemin={MIN}
            aria-valuemax={max}
            aria-valuenow={bp.width}
            tabIndex={0}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1;
              if (e.key === "ArrowRight") setWidth(bp.width + step);
              if (e.key === "ArrowLeft") setWidth(bp.width - step);
            }}
            className="relative h-[72px] cursor-ew-resize touch-none rounded-sm select-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            style={{ width: rulerW }}
          >
            {/* named ranges */}
            {[{ name: "base", px: MIN }, ...points].map((p, i, arr) => {
              const end = arr[i + 1]?.px ?? max;
              return (
                <div key={p.name + p.px} className={`absolute top-[26px] h-5 border-r border-white/60 dark:border-black/40 ${i === 0 ? "bg-slate-500/10" : BAND[(i - 1) % BAND.length]}`} style={{ left: toX(p.px), width: toX(end) - toX(p.px) }}>
                  <span className="absolute top-0.5 left-1.5 truncate text-[10px] font-medium text-slate-600 dark:text-slate-300" style={{ maxWidth: toX(end) - toX(p.px) - 6 }}>{p.name}</span>
                </div>
              );
            })}
            {/* ticks */}
            {ticks.map((px) => (
              <div key={px} className="absolute top-[46px] w-px bg-slate-400/70" style={{ left: toX(px), height: px % 100 === 0 ? 10 : 5 }}>
                {px % labelEvery === 0 && <span className="absolute top-2.5 -translate-x-1/2 text-[10px] text-slate-500 tabular-nums">{px}</span>}
              </div>
            ))}
            {/* breakpoint flags */}
            {points.map((p, i) => (
              <div key={p.px} className="absolute top-[18px] h-[38px] w-px bg-slate-700/60 dark:bg-slate-300/60" style={{ left: toX(p.px) }}>
                <span className={`absolute -top-[16px] -translate-x-1/2 rounded px-1 text-[10px] leading-4 font-semibold whitespace-nowrap text-white ${FLAG[i % FLAG.length]}`}>{p.px}</span>
              </div>
            ))}
            {/* breakpoints the page uses (when not already the active set) */}
            {bp.presetId !== "detected" && detected.map((p) => (
              <span key={`d${p.px}`} title={`This page has media queries at ${p.px}px`} className="absolute top-[47px] size-1.5 -translate-x-1/2 rounded-full bg-fuchsia-500" style={{ left: toX(p.px) }} />
            ))}
            {/* current width */}
            <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-accent" style={{ left: toX(bp.width) }}>
              <span className="absolute -top-0.5 left-1/2 size-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-accent" />
            </div>
          </div>
          {detected.length > 0 && bp.presetId !== "detected" && (
            <p className="mt-1 text-[11px] text-slate-500">
              <span className="mr-1 inline-block size-1.5 rounded-full bg-fuchsia-500 align-middle" /> Pink dots are breakpoints this page’s CSS actually uses.{" "}
              <button className="text-accent hover:underline" onClick={() => patch({ presetId: "detected" })}>Use them</button>
            </p>
          )}
        </div>

        {/* Frame with resize handles */}
        <div className="flex flex-col items-center gap-2 px-8 pt-6 pb-16">
          {url && <Issues frameKey="bp" report={report} />}
          <div className="relative" style={{ width: bp.width * scale }}>
            <DeviceFrame
              frameKey="bp"
              device={{ id: "bp", name: "Breakpoint", category: "custom", width: bp.width, height: bp.height, dpr: 1, mobile: bp.width < 1024 }}
              url={url}
              scale={scale}
              chrome={false}
            />
            <div onPointerDown={dragFrame("x")} className="group absolute top-0 -right-4 flex h-full w-4 cursor-ew-resize items-center justify-center" aria-hidden>
              <span className="h-12 w-1.5 rounded-full bg-slate-400 group-hover:bg-accent" />
            </div>
            <div onPointerDown={dragFrame("y")} className="group absolute -bottom-4 left-0 flex h-4 w-full cursor-ns-resize items-center justify-center" aria-hidden>
              <span className="h-1.5 w-12 rounded-full bg-slate-400 group-hover:bg-accent" />
            </div>
            <div onPointerDown={dragFrame("xy")} className="absolute -right-4 -bottom-4 size-4 cursor-nwse-resize rounded-sm bg-slate-400 hover:bg-accent" aria-hidden />
          </div>
          {scale < 1 && <p className="text-xs text-slate-500">Shown at {Math.round(scale * 100)}% to fit your screen. The page still renders at {bp.width}px.</p>}
        </div>
      </div>
    </div>
  );
}

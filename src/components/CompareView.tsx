import { useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { sendToFrame } from "../lib/bus";
import { diffSnapshots } from "../lib/diff";
import type { Device } from "../data/devices";
import { allDevices, oriented, useStore, type CompareMode } from "../lib/store";
import { hostLabel, mapToOrigin, normalizeUrl } from "../lib/url";
import { useSize } from "../lib/useSize";
import { DeviceFrame } from "./DeviceFrame";
import { Issues } from "./Issues";
import { buttonClass, Icon, inputClass, Segmented, Switch } from "./ui";

type Group = "a" | "b";

/** Typed only a host or origin ("staging.site.com"), so B should reuse A's path. */
const isOriginOnly = (s: string) => /^(https?:\/\/)?[^/?#\s]+\/?$/i.test(s.trim());

/** The URL B actually shows: with "same path" on, B's origin plus A's path, query and hash. */
export function effectiveUrlB(urlA: string, cmp: { urlB: string; samePath?: boolean }) {
  return cmp.urlB && urlA && cmp.samePath !== false ? mapToOrigin(urlA, cmp.urlB) : cmp.urlB;
}

const frameKey = (g: Group, deviceId: string) => `cmp:${g}:${deviceId}`;

function Badge({ g, url }: { g: "A" | "B"; url: string }) {
  return (
    <p className="flex min-w-0 items-center gap-2 text-sm">
      <span className={`grid size-5 shrink-0 place-items-center rounded text-[11px] font-bold text-white ${g === "A" ? "bg-accent" : "bg-fuchsia-600"}`}>{g}</span>
      <span className="truncate font-medium" title={url}>{hostLabel(url)}</span>
    </p>
  );
}

/** What differs between A and B on one device, from the frames' text snapshots. */
function Differences({ keyA, keyB }: { keyA: string; keyB: string }) {
  const a = useStore((s) => s.reports[keyA]?.snapshot);
  const b = useStore((s) => s.reports[keyB]?.snapshot);
  const [open, setOpen] = useState(false);
  const diffs = useMemo(() => (a && b ? diffSnapshots(a, b) : []), [a, b]);
  if (!a || !b) return <span className="text-xs text-slate-500" title="Shows up once both pages have loaded">Finding differences…</span>;
  const taller = b.height - a.height;
  const total = diffs.length + (Math.abs(taller) > 4 ? 1 : 0);
  const reveal = (ia?: number, ib?: number) => {
    if (ia !== undefined) sendToFrame(keyA, { type: "reveal", index: ia });
    if (ib !== undefined) sendToFrame(keyB, { type: "reveal", index: ib });
  };
  const KIND = { changed: ["Changed", "bg-amber-500"], removed: ["Missing in B", "bg-rose-600"], added: ["New in B", "bg-emerald-600"] } as const;
  return (
    <div className="max-w-full text-xs">
      <button
        onClick={() => setOpen(!open)}
        disabled={!total}
        className={`rounded-full px-2 py-0.5 font-medium ${total ? "bg-fuchsia-600/10 text-fuchsia-700 hover:bg-fuchsia-600/20 dark:text-fuchsia-300" : "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"}`}
      >
        {total ? `${total} difference${total > 1 ? "s" : ""} ${open ? "▴" : "▾"}` : "✓ No differences"}
      </button>
      {open && (
        <ul className="mt-2 max-h-72 w-[min(520px,90vw)] space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#161a22]">
          {Math.abs(taller) > 4 && <li className="px-1.5 py-1 text-slate-600 dark:text-slate-300">Page is {Math.abs(taller)}px {taller > 0 ? "longer" : "shorter"} in B</li>}
          {diffs.slice(0, 200).map((d, i) => (
            <li key={i}>
              <button onClick={() => reveal(d.a, d.b)} className="flex w-full items-start gap-2 rounded px-1.5 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800" title="Show it in A and B">
                <span className={`mt-0.5 shrink-0 rounded px-1 text-[10px] font-semibold text-white ${KIND[d.kind][1]}`}>{KIND[d.kind][0]}</span>
                <span className="min-w-0 break-words">
                  {d.kind === "changed" ? <><s className="text-slate-500">{d.textA}</s> → {d.textB}</> : d.textA ?? d.textB}
                  <span className="ml-1 text-slate-400">&lt;{d.tag}&gt;</span>
                </span>
              </button>
            </li>
          ))}
          {diffs.length > 200 && <li className="px-1.5 py-1 text-slate-500">…and {diffs.length - 200} more</li>}
        </ul>
      )}
    </div>
  );
}

/** One device showing A and B: side by side, or stacked (overlay, difference, swipe). */
function ComparePair({ device, urlA, urlB, scale, front, showName }: { device: Device; urlA: string; urlB: string; scale: number; front: Group; showName: boolean }) {
  const cmp = useStore((s) => s.compare);
  const reports = useStore((s) => s.reports);
  const set = useStore((s) => s.set);
  const stage = useRef<HTMLDivElement>(null);
  const keyA = frameKey("a", device.id);
  const keyB = frameKey("b", device.id);
  const setSwipe = (swipe: number) => set({ compare: { ...useStore.getState().compare, swipe } });

  const dragSwipe = (e: RPE<HTMLDivElement>) => {
    const el = stage.current!;
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      setSwipe(Math.round(Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100))));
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

  const title = (
    <div className="space-y-1.5">
      {showName && (
        <p className="text-sm">
          <span className="font-semibold">{device.name}</span>{" "}
          <span className="text-xs text-slate-500 tabular-nums">{device.width} × {device.height}</span>
        </p>
      )}
      <Differences keyA={keyA} keyB={keyB} />
    </div>
  );

  if (cmp.mode === "side") {
    return (
      <div className="space-y-2">
        {title}
        <div className="flex items-start gap-6">
          {(["a", "b"] as const).map((g) => (
            <div key={g} className="space-y-2" style={{ width: device.width * scale }}>
              <Badge g={g === "a" ? "A" : "B"} url={g === "a" ? urlA : urlB} />
              <Issues frameKey={g === "a" ? keyA : keyB} report={reports[g === "a" ? keyA : keyB]} />
              <DeviceFrame frameKey={g === "a" ? keyA : keyB} group={g} device={device} url={g === "a" ? urlA : urlB} scale={scale} chrome={false} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {title}
      <div ref={stage} className="relative" style={{ width: device.width * scale, height: device.height * scale }}>
        <DeviceFrame frameKey={keyA} group="a" device={device} url={urlA} scale={scale} bare className="absolute inset-0" style={{ pointerEvents: front === "a" || cmp.mode === "swipe" ? "auto" : "none" }} />
        <DeviceFrame
          frameKey={keyB}
          group="b"
          device={device}
          url={urlB}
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
                if (e.key === "ArrowLeft") setSwipe(Math.max(0, cmp.swipe - 2));
                if (e.key === "ArrowRight") setSwipe(Math.min(100, cmp.swipe + 2));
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
    </div>
  );
}

export function CompareView() {
  const url = useStore((s) => s.url);
  const cmp = useStore((s) => s.compare);
  const custom = useStore((s) => s.customDevices);
  const selected = useStore((s) => s.selected);
  const rotatedMap = useStore((s) => s.rotated);
  const { set, navigate } = useStore.getState();
  const [canvasRef, size] = useSize<HTMLDivElement>();
  const [draftB, setDraftB] = useState(cmp.urlB);
  const [front, setFront] = useState<Group>("b");

  const scope = cmp.scope ?? "all";
  const samePath = cmp.samePath !== false;
  const urlB = effectiveUrlB(url, cmp);
  const patch = (p: Partial<typeof cmp>) => set({ compare: { ...useStore.getState().compare, ...p } });

  const library = allDevices(custom);
  const single = library.find((d) => d.id === cmp.deviceId) ?? library[3];
  const chosen = selected.map((id) => library.find((d) => d.id === id)).filter(Boolean) as Device[];
  const devices = (scope === "all" ? chosen : [single]).map((d) => oriented(d, scope === "all" && rotatedMap[d.id]));

  // Fit each device to the canvas width; in "all" mode cap the height so rows stay scannable.
  const side = cmp.mode === "side";
  const availW = size.width - 64 - (side ? 24 : 0);
  const availH = size.height - (scope === "all" ? 150 : 110);
  const scaleFor = (d: Device) => Math.max(0.12, Math.min(1, availW / (d.width * (side ? 2 : 1)), availH / d.height));

  const loadB = (raw: string) => {
    if (!raw.trim()) return;
    const typedOriginOnly = isOriginOnly(raw);
    const next = normalizeUrl(raw);
    setDraftB(next);
    // A host on its own means "this environment": keep following A's path.
    patch({ urlB: next, samePath: typedOriginOnly ? true : samePath && next === mapToOrigin(url, next) });
  };
  const swap = () => {
    const a = url;
    navigate(urlB);
    setDraftB(a);
    patch({ urlB: a });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#161a22]">
        <form
          className="flex min-w-[280px] flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            loadB(draftB);
          }}
        >
          <span className="grid size-5 shrink-0 place-items-center rounded bg-fuchsia-600 text-[11px] font-bold text-white">B</span>
          <input
            className={`${inputClass} min-w-0 flex-1`}
            placeholder="Staging site, e.g. staging.yoursite.com"
            value={draftB}
            onChange={(e) => setDraftB(e.target.value)}
            aria-label="URL B"
            title="Type just the host (staging.yoursite.com) to open the same page as A on that site"
          />
          <button className={buttonClass.secondary}>Load B</button>
          <button type="button" className={buttonClass.secondary} onClick={swap} disabled={!url || !cmp.urlB} title="Swap A and B">
            <Icon name="swap" /> Swap
          </button>
        </form>
        <Switch checked={samePath} onChange={(v) => patch({ samePath: v })} label="Same path" hint="B opens the same page as A on its own site, and follows A when you navigate" />
        <Segmented
          label="Devices to compare"
          size="sm"
          value={scope}
          onChange={(v) => patch({ scope: v })}
          options={[
            { value: "all", label: `All devices (${chosen.length})`, title: "Every device selected in the Devices view" },
            { value: "one", label: "One device" },
          ]}
        />
        {scope === "one" && (
          <select className={inputClass} value={single.id} onChange={(e) => patch({ deviceId: e.target.value })} aria-label="Device">
            {library.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.width}×{d.height})</option>)}
          </select>
        )}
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
              <p className="font-medium">Compare live and staging on every device</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {url
                  ? "Type your staging host above, e.g. staging.yoursite.com. B opens the same page as A there, and scrolling stays in sync between A and B."
                  : "Enter the live URL at the top first, then your staging host here."}
              </p>
              {url && (
                <button className={`${buttonClass.secondary} mt-2`} onClick={() => loadB(url)}>
                  Use the same URL for B
                </button>
              )}
            </div>
          </div>
        ) : !devices.length ? (
          <div className="grid h-full place-items-center p-8 text-center">
            <div className="max-w-md space-y-2">
              <p className="font-medium">No devices selected</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">Pick devices in the Devices view, or switch to One device.</p>
            </div>
          </div>
        ) : (
          <div className={`flex flex-col gap-6 p-8 ${scope === "all" ? "" : "w-max"}`}>
            {!side && (
              <div className="flex flex-wrap items-center gap-6">
                <Badge g="A" url={url} />
                <Badge g="B" url={urlB} />
                {cmp.mode === "difference" && <span className="text-xs text-slate-500">Black means identical. Anything bright is different between A and B.</span>}
              </div>
            )}
            {/* All devices: pairs flow side by side and wrap, so several fit on one screen */}
            <div className={`flex items-start gap-x-14 gap-y-10 ${scope === "all" ? "flex-wrap" : ""}`}>
              {devices.map((d) => (
                <ComparePair key={d.id} device={d} urlA={url} urlB={urlB} scale={scaleFor(d)} front={front} showName={scope === "all"} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

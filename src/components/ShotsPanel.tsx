import { downloadAll, downloadBlob, shotFilename } from "../lib/screenshot";
import { useStore } from "../lib/store";
import { hostLabel } from "../lib/url";
import { buttonClass, Drawer, IconButton, Segmented, Switch } from "./ui";

export function ShotsPanel() {
  const shots = useStore((s) => s.shots);
  const opts = useStore((s) => s.shotOptions);
  const server = useStore((s) => s.server);
  const { set, removeShot, clearShots } = useStore.getState();
  const patch = (p: Partial<typeof opts>) => set({ shotOptions: { ...opts, ...p } });

  return (
    <Drawer
      title={`Screenshots${shots.length ? ` (${shots.length})` : ""}`}
      onClose={() => set({ shotsOpen: false })}
      actions={shots.length > 0 && <IconButton icon="trash" label="Delete all screenshots" onClick={clearShots} />}
    >
      <div className="space-y-3 border-b border-slate-200 p-4 text-sm dark:border-slate-800">
        <p className="text-slate-600 dark:text-slate-400">
          {server.screenshot
            ? "Captured by a real headless Chrome at each device’s exact size and pixel ratio."
            : "Capturing from this tab: your browser will ask once to share it. For exact, full-page shots, install puppeteer (see README)."}
        </p>
        {server.screenshot && (
          <>
            <Switch checked={opts.fullPage} onChange={(v) => patch({ fullPage: v })} label="Full page (scroll height)" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Pixel ratio</span>
              <Segmented label="Pixel ratio" size="sm" value={String(opts.dpr)} onChange={(v) => patch({ dpr: v === "device" ? "device" : (Number(v) as 1 | 2) })}
                options={[{ value: "device", label: "Device" }, { value: "1", label: "1x" }, { value: "2", label: "2x" }]} />
            </div>
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">Wait after load</span>
              <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900" value={opts.delay} onChange={(e) => patch({ delay: +e.target.value })}>
                {[0, 300, 1000, 3000].map((ms) => <option key={ms} value={ms}>{ms === 0 ? "None" : `${ms / 1000}s`}</option>)}
              </select>
            </label>
          </>
        )}
        {shots.length > 0 && (
          <button className={`${buttonClass.primary} w-full`} onClick={() => downloadAll(shots)}>Download all as .zip</button>
        )}
      </div>
      {shots.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500">No screenshots yet. Use the camera on any device, or Capture all.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 p-4">
          {shots.map((s) => (
            <li key={s.id} className="group overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <a href={s.objectUrl} target="_blank" rel="noreferrer" className="block aspect-[3/4] overflow-hidden bg-slate-100 dark:bg-slate-800">
                <img src={s.objectUrl} alt={`${s.label} screenshot`} className="size-full object-cover object-top" />
              </a>
              <div className="space-y-0.5 p-2">
                <p className="truncate text-xs font-medium">{s.label}</p>
                <p className="truncate text-[11px] text-slate-500 tabular-nums">{s.width}×{s.height} @{s.dpr}x, {s.method === "browser" ? "Chrome" : "tab"}</p>
                <p className="truncate text-[11px] text-slate-400">{hostLabel(s.url)}</p>
                <div className="flex gap-1 pt-1">
                  <button className="text-xs text-accent hover:underline" onClick={() => downloadBlob(s.blob, shotFilename(s))}>Download</button>
                  <button className="ml-auto text-xs text-slate-500 hover:text-rose-600" onClick={() => removeShot(s.id)}>Delete</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

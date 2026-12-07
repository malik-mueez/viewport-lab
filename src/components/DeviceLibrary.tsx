import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_LABEL, DEVICES, type Device, type DeviceCategory } from "../data/devices";
import { useStore } from "../lib/store";
import { buttonClass, Icon, IconButton, inputClass, Switch } from "./ui";

const ORDER: DeviceCategory[] = ["custom", "phone", "tablet", "laptop", "desktop"];

function CustomForm() {
  const addCustom = useStore((s) => s.addCustom);
  const [name, setName] = useState("");
  const [w, setW] = useState(1024);
  const [h, setH] = useState(768);
  const [dpr, setDpr] = useState(1);
  const [mobile, setMobile] = useState(false);
  const valid = w >= 200 && w <= 7680 && h >= 200 && h <= 4320;
  return (
    <form
      className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        addCustom({ name: name.trim() || `${w} × ${h}`, width: w, height: h, dpr, mobile });
        setName("");
      }}
    >
      <p className="text-sm font-medium">Add a custom size</p>
      <div className="grid grid-cols-[1fr_5rem_5rem] gap-2">
        <input className={inputClass} placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Device name" />
        <input className={inputClass} type="number" min={200} max={7680} value={w} onChange={(e) => setW(+e.target.value)} aria-label="Width in pixels" />
        <input className={inputClass} type="number" min={200} max={4320} value={h} onChange={(e) => setH(+e.target.value)} aria-label="Height in pixels" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-600 dark:text-slate-400">Pixel ratio</span>
            <select className={`${inputClass} h-8`} value={dpr} onChange={(e) => setDpr(+e.target.value)}>
              {[1, 1.5, 2, 2.625, 3].map((v) => <option key={v} value={v}>{v}x</option>)}
            </select>
          </label>
          <Switch checked={mobile} onChange={setMobile} label="Touch device" hint="Uses a mobile user agent and a phone-style frame" />
        </div>
        <button className={buttonClass.primary} disabled={!valid}>Add size</button>
      </div>
      {!valid && <p className="text-xs text-rose-600">Width must be 200–7680 and height 200–4320.</p>}
    </form>
  );
}

export function DeviceLibrary() {
  const open = useStore((s) => s.libraryOpen);
  const selected = useStore((s) => s.selected);
  const custom = useStore((s) => s.customDevices);
  const { set, toggleDevice, deleteCustom } = useStore.getState();
  const [q, setQ] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const groups = useMemo(() => {
    const all = [...custom, ...DEVICES].filter((d) => `${d.name} ${d.width}x${d.height}`.toLowerCase().includes(q.toLowerCase()));
    return ORDER.map((c) => ({ c, items: all.filter((d) => d.category === c) })).filter((g) => g.items.length);
  }, [custom, q]);

  const row = (d: Device) => {
    const on = selected.includes(d.id);
    return (
      <li key={d.id} className="flex items-center gap-1">
        <button
          onClick={() => toggleDevice(d.id)}
          className={`flex flex-1 items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition ${on ? "bg-accent-soft dark:bg-accent/20" : "hover:bg-slate-100 dark:hover:bg-slate-800"}`}
        >
          <span className="flex items-center gap-2.5">
            <span className={`grid size-4 place-items-center rounded border ${on ? "border-accent bg-accent text-white" : "border-slate-300 dark:border-slate-600"}`}>
              {on && <Icon name="check" className="size-3" />}
            </span>
            {d.name}
          </span>
          <span className="text-xs text-slate-500 tabular-nums">{d.width} × {d.height} @{d.dpr}x</span>
        </button>
        {d.category === "custom" && <IconButton icon="trash" label={`Delete ${d.name}`} onClick={() => deleteCustom(d.id)} />}
      </li>
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={() => set({ libraryOpen: false })}
      onClick={(e) => e.target === dialog.current && set({ libraryOpen: false })}
      className="m-auto max-h-[85vh] w-[min(560px,94vw)] overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 dark:border-slate-700 dark:bg-[#161a22] dark:text-slate-100"
    >
      <div className="flex max-h-[calc(85vh-2px)] flex-col">
        <div className="flex items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
          <input autoFocus className={`${inputClass} flex-1`} placeholder="Search devices or sizes, e.g. 390" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="px-1 text-xs whitespace-nowrap text-slate-500">{selected.length} selected</span>
          <IconButton icon="close" label="Close" onClick={() => set({ libraryOpen: false })} />
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
          <CustomForm />
          {groups.map((g) => (
            <section key={g.c}>
              <h3 className="mb-1 px-2.5 text-xs font-semibold text-slate-500">{CATEGORY_LABEL[g.c]}</h3>
              <ul>{g.items.map(row)}</ul>
            </section>
          ))}
          {!groups.length && <p className="py-6 text-center text-sm text-slate-500">No device matches “{q}”. Add it as a custom size above.</p>}
        </div>
      </div>
    </dialog>
  );
}

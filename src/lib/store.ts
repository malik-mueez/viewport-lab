import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { tidySiteStorage, toolStorage } from "./safeStorage";

// Before the saved settings load: drop piled-up site data so it can't crowd out the tool.
tidySiteStorage();
import type { Snapshot } from "./diff";
import { DEFAULT_SELECTION, DEVICES, type Device } from "../data/devices";
import type { LoadMode } from "./url";


export type View = "devices" | "compare" | "breakpoints";
export type CompareMode = "side" | "overlay" | "difference" | "swipe";

export interface OverflowReport {
  page: boolean;
  scrollWidth: number;
  viewport: number;
  items: { selector: string; overflowBy: number; width: number }[];
  total: number;
}
export interface Project {
  id: string;
  name: string;
  url: string;
  urlB: string;
  selected: string[];
  view: View;
  pages: string;
}
export interface FrameReport {
  overflow?: OverflowReport;
  meta?: { title: string; viewport: string | null; href: string };
  breakpoints?: { kind: "min" | "max"; px: number; count: number }[];
  ready?: boolean;
  /** Compare frames only: visible text, to list differences between A and B */
  snapshot?: Snapshot;
}

export interface Shot {
  id: string;
  label: string;
  url: string;
  width: number;
  height: number;
  dpr: number;
  method: "browser" | "tab";
  blob: Blob;
  objectUrl: string;
  createdAt: number;
}

interface State {
  // persisted
  url: string;
  history: string[];
  view: View;
  loadMode: LoadMode;
  selected: string[];
  customDevices: Device[];
  rotated: Record<string, boolean>;
  zoom: "fit" | number;
  layout: "row" | "wrap";
  showFrames: boolean;
  syncScroll: boolean;
  syncNav: boolean;
  dark: boolean;
  projects: Project[];
  compare: {
    urlB: string;
    deviceId: string;
    mode: CompareMode;
    opacity: number;
    swipe: number;
    /** "all": every selected device; "one": just deviceId. Missing in older saved state = "all". */
    scope?: "all" | "one";
    /** B shows A's path on B's site (live vs staging). Missing = true. */
    samePath?: boolean;
  };
  bp: { presetId: string; custom: number[]; width: number; height: number };
  shotOptions: { fullPage: boolean; dpr: "device" | 1 | 2; delay: number };
  // session
  server: { checked: boolean; proxy: boolean; screenshot: boolean; hosted: boolean };
  reloadKey: number;
  reports: Record<string, FrameReport>;
  highlighted: Record<string, boolean>;
  shots: Shot[];
  shotsOpen: boolean;
  reportOpen: boolean;
  libraryOpen: boolean;
  toast: { id: number; text: string; tone?: "error" } | null;
}

interface Actions {
  set: (p: Partial<State>) => void;
  navigate: (url: string) => void;
  reload: () => void;
  toggleDevice: (id: string) => void;
  removeDevice: (id: string) => void;
  moveDevice: (id: string, dir: -1 | 1) => void;
  addCustom: (d: Omit<Device, "id" | "category">, select?: boolean) => string;
  deleteCustom: (id: string) => void;
  rotate: (id: string) => void;
  report: (key: string, patch: FrameReport) => void;
  addShot: (s: Omit<Shot, "id" | "objectUrl" | "createdAt">) => void;
  removeShot: (id: string) => void;
  clearShots: () => void;
  notify: (text: string, tone?: "error") => void;
}

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      url: "",
      history: [],
      view: "devices",
      loadMode: "auto",
      selected: DEFAULT_SELECTION,
      customDevices: [],
      rotated: {},
      zoom: "fit",
      layout: "row",
      showFrames: true,
      syncScroll: false,
      syncNav: true,
      dark: false,
      projects: [],
      compare: { urlB: "", deviceId: "iphone-16", mode: "side", opacity: 0.5, swipe: 50, scope: "all", samePath: true },
      bp: { presetId: "tailwind", custom: [], width: 768, height: 900 },
      shotOptions: { fullPage: false, dpr: "device", delay: 300 },
      server: { checked: false, proxy: false, screenshot: false, hosted: false },
      reloadKey: 0,
      reports: {},
      highlighted: {},
      shots: [],
      shotsOpen: false,
      reportOpen: false,
      libraryOpen: false,
      toast: null,

      set: (p) => set(p),
      navigate: (url) =>
        set((s) => ({
          url,
          reports: {},
          highlighted: {},
          history: url ? [url, ...s.history.filter((h) => h !== url)].slice(0, 12) : s.history,
        })),
      reload: () => set((s) => ({ reloadKey: s.reloadKey + 1, reports: {}, highlighted: {} })),
      toggleDevice: (id) => set((s) => ({ selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] })),
      removeDevice: (id) => set((s) => ({ selected: s.selected.filter((x) => x !== id) })),
      moveDevice: (id, dir) =>
        set((s) => {
          const list = [...s.selected];
          const i = list.indexOf(id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= list.length) return {};
          [list[i], list[j]] = [list[j], list[i]];
          return { selected: list };
        }),
      addCustom: (d, select = true) => {
        const existing = get().customDevices.find((c) => c.width === d.width && c.height === d.height && c.dpr === d.dpr && c.mobile === d.mobile);
        if (existing) {
          if (select && !get().selected.includes(existing.id)) set((s) => ({ selected: [...s.selected, existing.id] }));
          return existing.id;
        }
        const id = `custom-${d.width}x${d.height}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        set((s) => ({
          customDevices: [...s.customDevices, { ...d, id, category: "custom" }],
          selected: select ? [...s.selected, id] : s.selected,
        }));
        return id;
      },
      deleteCustom: (id) => set((s) => ({ customDevices: s.customDevices.filter((c) => c.id !== id), selected: s.selected.filter((x) => x !== id) })),
      rotate: (id) => set((s) => ({ rotated: { ...s.rotated, [id]: !s.rotated[id] } })),
      report: (key, patch) => set((s) => ({ reports: { ...s.reports, [key]: { ...s.reports[key], ...patch } } })),
      addShot: (shot) =>
        set((s) => ({
          shots: [{ ...shot, id: Math.random().toString(36).slice(2), objectUrl: URL.createObjectURL(shot.blob), createdAt: Date.now() }, ...s.shots],
        })),
      removeShot: (id) =>
        set((s) => {
          const shot = s.shots.find((x) => x.id === id);
          if (shot) URL.revokeObjectURL(shot.objectUrl);
          return { shots: s.shots.filter((x) => x.id !== id) };
        }),
      clearShots: () => {
        get().shots.forEach((s) => URL.revokeObjectURL(s.objectUrl));
        set({ shots: [] });
      },
      notify: (text, tone) => {
        const id = Date.now();
        set({ toast: { id, text, tone } });
        setTimeout(() => {
          if (get().toast?.id === id) set({ toast: null });
        }, 3200);
      },
    }),
    {
      name: "viewport-lab",
      // Never throws when storage is full (previewed sites share this origin's quota).
      storage: createJSONStorage(() => toolStorage),
      // v1: Sync scroll is off by default; reset the old saved "on" once.
      version: 1,
      migrate: (saved, version) => (version < 1 ? { ...(saved as object), syncScroll: false } : saved) as State & Actions,
      // Saved settings from an older version (or a broken write) must not crash the app on load:
      // keep a saved value only when it has the same shape as the default (array, object, string…).
      merge: (saved, current) => {
        const out = { ...current } as Record<string, unknown>;
        const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
        if (saved && typeof saved === "object") {
          for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
            if (k in out && kind(v) === kind(out[k])) out[k] = v;
          }
        }
        return out as unknown as State & Actions;
      },
      partialize: (s) => ({
        url: s.url, history: s.history, view: s.view, loadMode: s.loadMode, selected: s.selected, customDevices: s.customDevices,
        rotated: s.rotated, zoom: s.zoom, layout: s.layout, showFrames: s.showFrames, syncScroll: s.syncScroll, syncNav: s.syncNav,
        dark: s.dark, projects: s.projects, compare: s.compare, bp: s.bp, shotOptions: s.shotOptions,
      }),
    },
  ),
);

export function allDevices(custom: Device[]) {
  return [...DEVICES, ...custom];
}

export function useDevice(id: string) {
  const custom = useStore((s) => s.customDevices);
  return allDevices(custom).find((d) => d.id === id);
}

/** Apply rotation: returns the device with width/height swapped when rotated. */
export function oriented(d: Device, rotated?: boolean): Device {
  return rotated ? { ...d, width: d.height, height: d.width } : d;
}

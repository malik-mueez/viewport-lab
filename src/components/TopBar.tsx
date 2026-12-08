import { safeSetItem } from "../lib/safeStorage";
import { useEffect, useRef, useState } from "react";
import { brand } from "../brand";
import { useStore, type View } from "../lib/store";
import { normalizeUrl, resolveMode, type LoadMode } from "../lib/url";
import { Icon, IconButton, inputClass, Segmented, Switch } from "./ui";

/** Save the current URL, staging URL, devices, view and page list under a name; load it back. */
function Projects() {
  const projects = useStore((s) => s.projects);
  const { set, navigate, notify } = useStore.getState();
  const onPick = (v: string) => {
    const st = useStore.getState();
    if (v === "save") {
      const name = prompt("Project name", new URL(st.url || "https://site").hostname)?.trim();
      if (!name) return;
      const p = { id: Math.random().toString(36).slice(2), name, url: st.url, urlB: st.compare.urlB, selected: st.selected, view: st.view, pages: localStorage.getItem("rdt-pages") || "/" };
      set({ projects: [...st.projects.filter((x) => x.name !== name), p] });
      notify(`Saved “${name}”`);
    } else if (v.startsWith("del:")) {
      const p = st.projects.find((x) => x.id === v.slice(4));
      if (p && confirm(`Delete project “${p.name}”?`)) set({ projects: st.projects.filter((x) => x.id !== p.id) });
    } else {
      const p = st.projects.find((x) => x.id === v);
      if (!p) return;
      safeSetItem("rdt-pages", p.pages);
      set({ selected: p.selected, view: p.view, compare: { ...st.compare, urlB: p.urlB } });
      if (p.url) navigate(p.url);
      notify(`Opened “${p.name}”`);
    }
  };
  return (
    <select className={`${inputClass} h-8 max-w-36 text-xs`} value="" onChange={(e) => onPick(e.target.value)} aria-label="Projects" title="Saved projects">
      <option value="">Projects{projects.length ? ` (${projects.length})` : ""}</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      <option value="save">+ Save current…</option>
      {projects.length > 0 && <optgroup label="Delete">{projects.map((p) => <option key={p.id} value={`del:${p.id}`}>Delete {p.name}</option>)}</optgroup>}
    </select>
  );
}

export function TopBar() {
  const url = useStore((s) => s.url);
  const history = useStore((s) => s.history);
  const view = useStore((s) => s.view);
  const loadMode = useStore((s) => s.loadMode);
  const server = useStore((s) => s.server);
  const syncScroll = useStore((s) => s.syncScroll);
  const syncNav = useStore((s) => s.syncNav);
  const dark = useStore((s) => s.dark);
  const shots = useStore((s) => s.shots.length);
  const shotsOpen = useStore((s) => s.shotsOpen);
  const reportOpen = useStore((s) => s.reportOpen);
  const issues = useStore((s) => Object.values(s.reports).filter((r) => r.overflow?.page).length);
  const { set, navigate, reload, notify } = useStore.getState();
  const [draft, setDraft] = useState(url);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(url), [url]);
  useEffect(() => {
    const onKey = () => input.current?.focus();
    addEventListener("rdt:focus-url", onKey);
    return () => removeEventListener("rdt:focus-url", onKey);
  }, []);

  const effective = url ? resolveMode(loadMode, url, server.proxy, server.hosted) : null;

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#161a22]">
      <div className="flex items-center gap-2 pr-1">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <rect x="3" y="6" width="18" height="14" rx="2" fill="none" stroke="#2b59ff" strokeWidth="2.5" />
          <rect x="19" y="11" width="10" height="16" rx="2" fill="#2b59ff" />
        </svg>
        <span className="hidden font-semibold tracking-tight sm:inline">{brand.name}</span>
      </div>

      <form
        className="flex min-w-[240px] flex-1 items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const next = normalizeUrl(draft);
          if (!next) return;
          if (next === url) reload();
          else navigate(next);
        }}
      >
        <div className="relative flex min-w-0 flex-1 items-center">
          <input
            ref={input}
            className={`${inputClass} w-full pr-16`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Enter a URL — localhost:3000, yoursite.com"
            list="rdt-history"
            aria-label="Page URL"
            spellCheck={false}
          />
          <datalist id="rdt-history">{history.map((h) => <option key={h} value={h} />)}</datalist>
          {effective && (
            <span className={`absolute right-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${effective === "proxy" ? "bg-accent-soft text-accent dark:bg-accent/20 dark:text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
              {effective === "proxy" ? "PROXY" : "DIRECT"}
            </span>
          )}
        </div>
        <IconButton icon="reload" label="Reload all (R)" onClick={reload} disabled={!url} />
        <IconButton
          icon="link"
          label="Copy a link to this setup"
          disabled={!url}
          onClick={async () => {
            await navigator.clipboard.writeText(location.href).catch(() => {});
            notify("Link copied with URL, view and devices");
          }}
        />
      </form>

      <select
        className={`${inputClass} h-8 text-xs`}
        value={loadMode}
        onChange={(e) => set({ loadMode: e.target.value as LoadMode })}
        aria-label="Load mode"
        title="Auto loads local apps directly and other sites through the proxy"
      >
        <option value="auto">Auto load</option>
        <option value="proxy" disabled={!server.proxy}>Proxy{server.proxy ? "" : " (unavailable)"}</option>
        <option value="direct">Direct</option>
      </select>

      <Segmented<View>
        label="View"
        value={view}
        onChange={(v) => set({ view: v })}
        options={[
          { value: "devices", label: "Devices", title: "1" },
          { value: "compare", label: "Compare", title: "2" },
          { value: "breakpoints", label: "Breakpoints", title: "3" },
        ]}
      />

      <div className="flex items-center gap-3">
        <Projects />
        <Switch checked={syncScroll} onChange={(v) => set({ syncScroll: v })} label="Sync scroll" />
        <Switch checked={syncNav} onChange={(v) => set({ syncNav: v })} label="Sync clicks" hint="Clicking a link in one screen opens it in all screens" />
      </div>

      <div className="flex items-center gap-0.5">
        <button
          onClick={() => set({ reportOpen: !reportOpen, shotsOpen: false })}
          aria-pressed={reportOpen}
          className={`relative inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm transition hover:bg-slate-900/[0.06] dark:hover:bg-white/10 ${reportOpen ? "bg-accent-soft text-accent dark:bg-accent/20 dark:text-white" : "text-slate-700 dark:text-slate-300"}`}
        >
          <Icon name="list" /> Report
          {issues > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[10px] leading-4 font-semibold text-white">{issues}</span>}
        </button>
        <button
          onClick={() => set({ shotsOpen: !shotsOpen, reportOpen: false })}
          aria-pressed={shotsOpen}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm transition hover:bg-slate-900/[0.06] dark:hover:bg-white/10 ${shotsOpen ? "bg-accent-soft text-accent dark:bg-accent/20 dark:text-white" : "text-slate-700 dark:text-slate-300"}`}
        >
          <Icon name="camera" /> {shots || ""}
          <span className="sr-only">Screenshots</span>
        </button>
        <IconButton icon={dark ? "sun" : "moon"} label={dark ? "Light theme" : "Dark theme"} onClick={() => set({ dark: !dark })} />
      </div>
    </header>
  );
}

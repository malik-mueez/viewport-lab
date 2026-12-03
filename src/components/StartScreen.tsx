import { useStore } from "../lib/store";
import { buttonClass } from "./ui";

export function StartScreen() {
  const navigate = useStore((s) => s.navigate);
  const history = useStore((s) => s.history);
  const go = (u: string) => navigate(u);
  return (
    <div className="canvas-grid grid h-full place-items-center overflow-auto p-6">
      <div className="w-full max-w-lg rounded-2xl bg-white p-7 shadow-[0_0_0_1px_rgb(15_23_42/0.08),0_24px_60px_-30px_rgb(15_23_42/0.4)] dark:bg-[#161a22]">
        <h1 className="text-2xl font-semibold tracking-tight">See your site on every screen at once</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Type a URL in the bar above. Local apps like <code>localhost:3000</code> work too. Scrolling and clicking in one screen moves all of them, and each screen flags elements that spill past its edge.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className={buttonClass.primary} onClick={() => go(`${location.origin}/demo.html`)}>Try the demo page</button>
          <button className={buttonClass.secondary} onClick={() => go("http://localhost:3000")}>localhost:3000</button>
          <button className={buttonClass.secondary} onClick={() => go("http://localhost:5173")}>localhost:5173</button>
          <button className={buttonClass.secondary} onClick={() => go("https://example.com")}>example.com</button>
        </div>
        {history.length > 0 && (
          <div className="mt-6">
            <p className="mb-1.5 text-xs font-semibold text-slate-500">Recent</p>
            <ul className="space-y-0.5">
              {history.slice(0, 5).map((h) => (
                <li key={h}><button onClick={() => go(h)} className="w-full truncate rounded px-2 py-1 text-left text-sm text-accent hover:bg-slate-100 dark:hover:bg-slate-800">{h}</button></li>
              ))}
            </ul>
          </div>
        )}
        <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <dt className="font-semibold text-slate-800 dark:text-slate-200">R</dt><dd>Reload all screens</dd>
          <dt className="font-semibold text-slate-800 dark:text-slate-200">1 2 3</dt><dd>Devices, Compare, Breakpoints</dd>
          <dt className="font-semibold text-slate-800 dark:text-slate-200">+ / −</dt><dd>Zoom in Devices view</dd>
          <dt className="font-semibold text-slate-800 dark:text-slate-200">/</dt><dd>Focus the URL bar</dd>
        </dl>
      </div>
    </div>
  );
}

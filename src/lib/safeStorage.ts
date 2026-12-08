/*
 * In proxy mode every previewed site runs on the tool's own origin, so the sites' localStorage and
 * sessionStorage (saved under "__rdt:<device>:<site>:" keys by server/inject.mjs) share the tool's
 * ~5 MB quota. A heavy site, times several devices, fills it, and then the tool's own settings can't be
 * saved ("QuotaExceededError"). These helpers keep the tool working: site data is the first to go.
 */

const SITE_PREFIX = "__rdt:";

function stores(): Storage[] {
  const out: Storage[] = [];
  try { out.push(window.localStorage); } catch { /* blocked */ }
  try { out.push(window.sessionStorage); } catch { /* blocked */ }
  return out;
}

/** Characters used by previewed sites' saved data (roughly bytes / 2). */
export function siteStorageSize(): number {
  let n = 0;
  for (const s of stores()) {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(SITE_PREFIX)) n += k.length + (s.getItem(k)?.length ?? 0);
    }
  }
  return n;
}

/** Removes every previewed site's saved data. The tool's own settings stay. */
export function clearSiteStorage(): void {
  for (const s of stores()) {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(SITE_PREFIX)) keys.push(k); }
    keys.forEach((k) => s.removeItem(k));
  }
}

/** On start: if sites have piled up more than `limit` characters, clear them before they crowd out the tool. */
export function tidySiteStorage(limit = 1_500_000): void {
  try { if (siteStorageSize() > limit) clearSiteStorage(); } catch { /* storage blocked */ }
}

/** localStorage.setItem that never throws: when full, it clears site data and tries once more. */
export function safeSetItem(key: string, value: string): void {
  try { localStorage.setItem(key, value); return; } catch { /* full or blocked */ }
  try { clearSiteStorage(); localStorage.setItem(key, value); } catch (e) {
    console.warn("[viewport-lab] couldn't save settings:", e);
  }
}

/** Storage for zustand's persist middleware. */
export const toolStorage = {
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: safeSetItem,
  removeItem: (k: string) => { try { localStorage.removeItem(k); } catch { /* blocked */ } },
};

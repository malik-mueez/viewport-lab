/** A page's visible text, as the inspector reports it (inject.mjs → snapshot). */
export interface SnapItem {
  /** tag name */
  t: string;
  /** text, image name ("img: hero.jpg") or field label ("field: Email") */
  x: string;
  /** distance from the top of the page, in CSS px */
  y: number;
}
export interface Snapshot {
  items: SnapItem[];
  height: number;
  title: string;
}

export interface Difference {
  kind: "changed" | "removed" | "added";
  tag: string;
  /** index in A's / B's snapshot, used to scroll the frames to it */
  a?: number;
  b?: number;
  textA?: string;
  textB?: string;
  y: number;
}

/**
 * Compare two snapshots. Identical text is matched first (nearest position wins); what is left
 * in A is "removed", what is left in B is "added", and a removed + added pair with the same tag
 * at about the same place is reported once as "changed".
 */
export function diffSnapshots(A: Snapshot, B: Snapshot): Difference[] {
  const free = new Map<string, number[]>();
  B.items.forEach((it, i) => {
    const k = it.t + "|" + it.x;
    (free.get(k) ?? free.set(k, []).get(k)!).push(i);
  });
  const usedB = new Set<number>();
  const leftA: number[] = [];
  A.items.forEach((it, i) => {
    const list = free.get(it.t + "|" + it.x);
    if (!list?.length) return leftA.push(i);
    let best = 0;
    for (let j = 1; j < list.length; j++) if (Math.abs(B.items[list[j]].y - it.y) < Math.abs(B.items[list[best]].y - it.y)) best = j;
    usedB.add(list[best]);
    list.splice(best, 1);
  });
  const leftB = B.items.map((_, i) => i).filter((i) => !usedB.has(i));

  const out: Difference[] = [];
  const near = Math.max(150, 0.04 * Math.max(A.height, B.height));
  const pairedB = new Set<number>();
  for (const i of leftA) {
    const a = A.items[i];
    let pick = -1;
    for (const j of leftB) {
      if (pairedB.has(j) || B.items[j].t !== a.t) continue;
      const d = Math.abs(B.items[j].y - a.y);
      if (d <= near && (pick < 0 || d < Math.abs(B.items[pick].y - a.y))) pick = j;
    }
    if (pick >= 0) {
      pairedB.add(pick);
      out.push({ kind: "changed", tag: a.t, a: i, b: pick, textA: a.x, textB: B.items[pick].x, y: a.y });
    } else {
      out.push({ kind: "removed", tag: a.t, a: i, textA: a.x, y: a.y });
    }
  }
  for (const j of leftB) if (!pairedB.has(j)) out.push({ kind: "added", tag: B.items[j].t, b: j, textB: B.items[j].x, y: B.items[j].y });
  return out.sort((p, q) => p.y - q.y);
}

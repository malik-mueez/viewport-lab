import { useEffect, useRef, useState } from "react";

/**
 * Tracks an element's size. Uses the border box (scrollbars included) so a
 * scrollbar appearing or disappearing inside the element does not change the
 * reported size. Measuring the content box here caused a feedback loop: a fit
 * scale computed from the size would add a scrollbar, shrink the size, drop the
 * scale, remove the scrollbar, and repeat (zoom flickering up and down).
 */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const box = e.borderBoxSize?.[0];
      const width = Math.round(box ? box.inlineSize : el.offsetWidth);
      const height = Math.round(box ? box.blockSize : el.offsetHeight);
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

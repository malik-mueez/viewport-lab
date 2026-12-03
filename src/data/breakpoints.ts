export interface Breakpoint {
  name: string;
  px: number;
}

export interface BreakpointPreset {
  id: string;
  name: string;
  /** min-width breakpoints, ascending */
  points: Breakpoint[];
}

export const PRESETS: BreakpointPreset[] = [
  { id: "tailwind", name: "Tailwind CSS", points: [{ name: "sm", px: 640 }, { name: "md", px: 768 }, { name: "lg", px: 1024 }, { name: "xl", px: 1280 }, { name: "2xl", px: 1536 }] },
  { id: "bootstrap", name: "Bootstrap 5", points: [{ name: "sm", px: 576 }, { name: "md", px: 768 }, { name: "lg", px: 992 }, { name: "xl", px: 1200 }, { name: "xxl", px: 1400 }] },
  { id: "material", name: "Material 3", points: [{ name: "medium", px: 600 }, { name: "expanded", px: 840 }, { name: "large", px: 1200 }, { name: "xlarge", px: 1600 }] },
  { id: "chakra", name: "Chakra UI", points: [{ name: "sm", px: 480 }, { name: "md", px: 768 }, { name: "lg", px: 992 }, { name: "xl", px: 1280 }, { name: "2xl", px: 1536 }] },
  { id: "foundation", name: "Foundation", points: [{ name: "medium", px: 640 }, { name: "large", px: 1024 }, { name: "xlarge", px: 1200 }, { name: "xxlarge", px: 1440 }] },
];

/** Which named range a width falls into */
export function activeRange(points: Breakpoint[], width: number) {
  const sorted = [...points].sort((a, b) => a.px - b.px);
  let current: Breakpoint = { name: "base", px: 0 };
  let next: Breakpoint | undefined = sorted[0];
  for (let i = 0; i < sorted.length; i++) {
    if (width >= sorted[i].px) {
      current = sorted[i];
      next = sorted[i + 1];
    }
  }
  return { current, next, max: next ? next.px - 1 : Infinity };
}

/** Width of the docked column and relative heights of its open groups, remembered across restarts. */
export interface DockSizes {
  width: number | null;
  /** Flex weights (measured heights in px) per group id. */
  weights: Record<string, number>;
}

export const DOCK_SIZES_KEY = 'victoria.dockSizes';
export const DOCK_WIDTH_MIN = 220;
export const DOCK_WIDTH_MAX = 640;
export const GROUP_MIN_HEIGHT = 96;

const num = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

/** Parses what was stored; invalid values are dropped. */
export function parseDockSizes(raw: string | null): DockSizes {
  const out: DockSizes = { width: null, weights: {} };
  if (!raw) return out;
  try {
    const data = JSON.parse(raw) as { width?: unknown; weights?: Record<string, unknown> };
    if (num(data?.width, DOCK_WIDTH_MIN, DOCK_WIDTH_MAX)) out.width = data.width;
    for (const [id, w] of Object.entries(data?.weights ?? {})) if (num(w, 1, 10000)) out.weights[id] = w;
  } catch {
    // Corrupt entry: fall back to defaults.
  }
  return out;
}

export function loadDockSizes(): DockSizes {
  try {
    return parseDockSizes(localStorage.getItem(DOCK_SIZES_KEY));
  } catch {
    return { width: null, weights: {} };
  }
}

export function saveDockSizes(sizes: DockSizes): void {
  try {
    localStorage.setItem(DOCK_SIZES_KEY, JSON.stringify(sizes));
  } catch {
    // Storage can be unavailable; sizes then last for the session only.
  }
}

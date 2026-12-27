import { colorToHex, hexToColor, type Color } from '../../core';

const KEY = 'victoria.recentColors';
const LAST_KEY = 'victoria.lastColor';
const MAX = 12;

/** Recently used colours are a per-user interface preference (never document data). */
export function loadRecentColors(): Color[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list.map((h) => (typeof h === 'string' ? hexToColor(h) : null)).filter((c): c is Color => c !== null);
  } catch {
    return [];
  }
}

/** The colour used last, as it was chosen (a CMYK colour stays CMYK; the list above only keeps hex). */
export function loadLastColor(): Color {
  try {
    const color = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as Color | null;
    if (color && typeof color.model === 'string' && Array.isArray(color.values)) return color;
  } catch {
    // Unreadable: fall back below.
  }
  return loadRecentColors()[0] ?? { model: 'rgb', values: [0, 0, 0] };
}

const listeners = new Set<() => void>();
let version = 0;

export const subscribeRecentColors = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const recentColorsVersion = (): number => version;

export function rememberColor(color: Color): void {
  const hex = colorToHex(color);
  const next = [hex, ...loadRecentColors().map(colorToHex).filter((h) => h !== hex)].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    localStorage.setItem(LAST_KEY, JSON.stringify(color));
  } catch {
    // Storage unavailable: the list just does not persist.
  }
  version++;
  listeners.forEach((l) => l());
}

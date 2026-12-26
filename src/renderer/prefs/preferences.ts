import { create } from 'zustand';
import { TRACE_PRESETS, type ArtboardArrangeDirection, type ExportFormat, type ExportScope, type TracePresetId, type Units } from '../../core';
import type { BackgroundChoice, OutputSpec } from '../export/exporter';
import { DEFAULT_SHORTCUTS, isShortcutAction, isValidAccelerator, normalizeAccelerator, setShortcutOverrides } from '../app/shortcuts';

/** What the user can set in Edición › Preferencias (Ctrl+K). Kept per user, outside any document. */
export interface Preferences {
  /** Pen: over a selected path, a segment adds an anchor and an anchor deletes itself. */
  autoAddDelete: boolean;
  /** Pencil: 1 (few anchors, rough) to 5 (follows the stroke closely). */
  pencilFidelity: 1 | 2 | 3 | 4 | 5;
  /** Minutes between autosaves of a document that changed. */
  autosaveMinutes: number;
  /** Open with the start screen instead of an empty document. */
  startScreen: boolean;
  /** Archivo › Colocar links the picture to its file instead of embedding it. */
  placeLinked: boolean;
  /** Shortcuts the user changed (action → accelerator); everything else keeps its default. */
  shortcuts: Record<string, string>;
  /** The one-time notice about Alt+drag on Linux desktops has been shown. */
  linuxNoticeSeen: boolean;
  /** Artboard tool and panel: moving or copying an artboard takes the artwork on it along. */
  moveArtworkWithArtboard: boolean;
  /** Calco de imagen: the preset the Calcar button uses (the last one picked from its menu). */
  tracePreset: TracePresetId;
  /** Before the first save of an SVG document in a session, warn that the file is rewritten (and what is lost). */
  svgSaveNotice: boolean;
  /** Look for a new version a few seconds after start (Windows installer and AppImage only). */
  autoUpdate: boolean;
  /** Last values of Reorganizar mesas (columns 0 = pick from the count; spacing in pt). */
  arrange: ArrangeSettings;
  /** Last values used in Archivo › Exportar… and Exportar para pantallas…, so the dialogs open as they were left. */
  exportMemory: ExportMemory;
  /** Units new documents start with: the last ones picked on the start screen or in the document properties. */
  units: Units;
}

export interface ExportMemory {
  format: ExportFormat;
  scope: ExportScope;
  ppi: number;
  background: BackgroundChoice;
  includeBleed: boolean;
  jpgQuality: number;
  minifySvg: boolean;
  /** Prefix of the exported file names, by Space id. */
  prefixes: Record<string, string>;
  pdfSinglePdf: boolean;
  /** Resolution (ppi) of the pictures that stand for shadows, glows and blur in a PDF. */
  pdfEffectPpi: number;
  /** Exportar para pantallas: the formats list and "open the folder when done". */
  rows: OutputSpec[];
  openWhenDone: boolean;
}

const EXPORT_FORMATS: readonly ExportFormat[] = ['png', 'jpg', 'svg', 'pdf'];
const EXPORT_SCOPES: readonly ExportScope[] = ['active-artboard', 'space-artboards', 'all-spaces'];
const EXPORT_BACKGROUNDS: readonly BackgroundChoice[] = ['transparent', 'white', 'artboard'];
export const DEFAULT_EXPORT_MEMORY: ExportMemory = {
  format: 'png',
  scope: 'active-artboard',
  ppi: 72,
  background: 'transparent',
  includeBleed: false,
  jpgQuality: 90,
  minifySvg: false,
  prefixes: {},
  pdfSinglePdf: true,
  pdfEffectPpi: 150,
  rows: [{ format: 'png', ppi: 72, suffix: '' }],
  openWhenDone: true,
};

function sanitizeExportMemory(raw: unknown): ExportMemory {
  const d = DEFAULT_EXPORT_MEMORY;
  const e = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : fallback);
  const rows = Array.isArray(e.rows)
    ? e.rows.slice(0, 12).flatMap((r): OutputSpec[] => {
        const row = typeof r === 'object' && r !== null ? (r as Record<string, unknown>) : {};
        const format = EXPORT_FORMATS.find((f) => f === row.format);
        return format ? [{ format, ppi: num(row.ppi, 1, 1200, 72), suffix: typeof row.suffix === 'string' ? row.suffix.slice(0, 40) : '' }] : [];
      })
    : [];
  const prefixes: Record<string, string> = {};
  if (typeof e.prefixes === 'object' && e.prefixes !== null) {
    for (const [id, value] of Object.entries(e.prefixes).slice(0, 200)) if (typeof value === 'string' && value !== '') prefixes[id] = value.slice(0, 60);
  }
  return {
    format: EXPORT_FORMATS.find((f) => f === e.format) ?? d.format,
    scope: EXPORT_SCOPES.find((s) => s === e.scope) ?? d.scope,
    ppi: num(e.ppi, 1, 1200, d.ppi),
    background: EXPORT_BACKGROUNDS.find((b) => b === e.background) ?? d.background,
    includeBleed: typeof e.includeBleed === 'boolean' ? e.includeBleed : d.includeBleed,
    jpgQuality: num(e.jpgQuality, 1, 100, d.jpgQuality),
    minifySvg: typeof e.minifySvg === 'boolean' ? e.minifySvg : d.minifySvg,
    prefixes,
    pdfSinglePdf: typeof e.pdfSinglePdf === 'boolean' ? e.pdfSinglePdf : d.pdfSinglePdf,
    pdfEffectPpi: num(e.pdfEffectPpi, 72, 600, d.pdfEffectPpi),
    rows: rows.length > 0 ? rows : d.rows,
    openWhenDone: typeof e.openWhenDone === 'boolean' ? e.openWhenDone : d.openWhenDone,
  };
}

export interface ArrangeSettings {
  columns: number;
  spacing: number;
  direction: ArtboardArrangeDirection;
  moveArtwork: boolean;
}

const ARRANGE_DIRECTIONS: readonly ArtboardArrangeDirection[] = ['row', 'row-rtl', 'column'];
export const DEFAULT_ARRANGE: ArrangeSettings = { columns: 0, spacing: (20 * 72) / 25.4, direction: 'row', moveArtwork: true };

export const DEFAULT_PREFERENCES: Preferences = { autoAddDelete: true, pencilFidelity: 3, autosaveMinutes: 1, startScreen: true, placeLinked: false, shortcuts: {}, linuxNoticeSeen: false, moveArtworkWithArtboard: true, tracePreset: 'colors16', svgSaveNotice: true, autoUpdate: true, arrange: DEFAULT_ARRANGE, exportMemory: DEFAULT_EXPORT_MEMORY, units: 'mm' };
export const UNITS: readonly Units[] = ['px', 'mm', 'cm', 'pt', 'in'];

export const AUTOSAVE_MINUTES = { min: 1, max: 30 } as const;
const STORAGE_KEY = 'victoria.preferences';

/** Screen pixels a pencil stroke may stray from the fitted curve, by fidelity (3 is the original 2.5 px). */
const PENCIL_TOLERANCE_PX = [5, 3.5, 2.5, 1.75, 1] as const;
export const pencilTolerancePx = (fidelity: Preferences['pencilFidelity']): number => PENCIL_TOLERANCE_PX[fidelity - 1] ?? 2.5;

/** Anything read from storage is untrusted: unknown or out-of-range values fall back to the defaults. */
export function sanitizePreferences(raw: unknown): Preferences {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const fidelity = Number(source.pencilFidelity);
  const minutes = Number(source.autosaveMinutes);
  return {
    autoAddDelete: typeof source.autoAddDelete === 'boolean' ? source.autoAddDelete : DEFAULT_PREFERENCES.autoAddDelete,
    pencilFidelity: Number.isInteger(fidelity) && fidelity >= 1 && fidelity <= 5 ? (fidelity as Preferences['pencilFidelity']) : DEFAULT_PREFERENCES.pencilFidelity,
    autosaveMinutes: Number.isFinite(minutes) && minutes >= AUTOSAVE_MINUTES.min && minutes <= AUTOSAVE_MINUTES.max ? Math.round(minutes) : DEFAULT_PREFERENCES.autosaveMinutes,
    startScreen: typeof source.startScreen === 'boolean' ? source.startScreen : DEFAULT_PREFERENCES.startScreen,
    placeLinked: typeof source.placeLinked === 'boolean' ? source.placeLinked : DEFAULT_PREFERENCES.placeLinked,
    shortcuts: sanitizeShortcuts(source.shortcuts),
    linuxNoticeSeen: source.linuxNoticeSeen === true,
    moveArtworkWithArtboard: typeof source.moveArtworkWithArtboard === 'boolean' ? source.moveArtworkWithArtboard : DEFAULT_PREFERENCES.moveArtworkWithArtboard,
    tracePreset: typeof source.tracePreset === 'string' && Object.hasOwn(TRACE_PRESETS, source.tracePreset) ? (source.tracePreset as TracePresetId) : DEFAULT_PREFERENCES.tracePreset,
    svgSaveNotice: typeof source.svgSaveNotice === 'boolean' ? source.svgSaveNotice : DEFAULT_PREFERENCES.svgSaveNotice,
    autoUpdate: typeof source.autoUpdate === 'boolean' ? source.autoUpdate : DEFAULT_PREFERENCES.autoUpdate,
    arrange: sanitizeArrange(source.arrange),
    exportMemory: sanitizeExportMemory(source.exportMemory),
    units: UNITS.find((u) => u === source.units) ?? DEFAULT_PREFERENCES.units,
  };
}

function sanitizeArrange(raw: unknown): ArrangeSettings {
  const a = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const columns = Number(a.columns);
  const spacing = Number(a.spacing);
  return {
    columns: Number.isInteger(columns) && columns >= 0 && columns <= 999 ? columns : DEFAULT_ARRANGE.columns,
    spacing: Number.isFinite(spacing) && spacing >= 0 && spacing <= 100000 ? spacing : DEFAULT_ARRANGE.spacing,
    direction: ARRANGE_DIRECTIONS.find((d) => d === a.direction) ?? DEFAULT_ARRANGE.direction,
    moveArtwork: typeof a.moveArtwork === 'boolean' ? a.moveArtwork : DEFAULT_ARRANGE.moveArtwork,
  };
}

/**
 * Stored shortcut changes, cleaned: known actions, valid accelerators, and no two actions on one accelerator
 * (the changes involved in a clash are dropped, so they cannot leave a key doing two things).
 */
export function sanitizeShortcuts(raw: unknown): Record<string, string> {
  const wanted: Record<string, string> = {};
  if (typeof raw === 'object' && raw !== null) {
    for (const [action, accelerator] of Object.entries(raw as Record<string, unknown>)) {
      if (isShortcutAction(action) && typeof accelerator === 'string' && isValidAccelerator(accelerator)) wanted[action] = accelerator;
    }
  }
  for (;;) {
    const effective = { ...DEFAULT_SHORTCUTS, ...wanted } as Record<string, string>;
    const owners = new Map<string, string[]>();
    for (const [action, accelerator] of Object.entries(effective)) {
      const key = normalizeAccelerator(accelerator);
      owners.set(key, [...(owners.get(key) ?? []), action]);
    }
    const clashing = [...owners.values()].filter((actions) => actions.length > 1).flat();
    const drop = clashing.filter((action) => action in wanted);
    if (drop.length === 0) return wanted;
    for (const action of drop) delete wanted[action];
  }
}

function load(): Preferences {
  try {
    return sanitizePreferences(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

interface PreferencesState {
  prefs: Preferences;
  set(patch: Partial<Preferences>): void;
  reset(): void;
}

export const usePreferences = create<PreferencesState>((set, get) => {
  const save = (prefs: Preferences) => {
    set({ prefs });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be blocked; the preferences then last for the session.
    }
  };
  return {
    prefs: load(),
    set: (patch) => save(sanitizePreferences({ ...get().prefs, ...patch })),
    reset: () => save(DEFAULT_PREFERENCES),
  };
});

/** For code outside React (tools, the document manager). */
export const getPreferences = (): Preferences => usePreferences.getState().prefs;

// The shortcuts in force follow the preferences: now, and whenever they change.
setShortcutOverrides(getPreferences().shortcuts);
usePreferences.subscribe((state, previous) => {
  if (state.prefs.shortcuts !== previous.prefs.shortcuts) setShortcutOverrides(state.prefs.shortcuts);
});

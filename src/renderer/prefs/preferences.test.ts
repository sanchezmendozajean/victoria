import { describe, expect, it } from 'vitest';
import { AutosavePolicy } from '../../core';
import { DEFAULT_PREFERENCES, pencilTolerancePx, sanitizePreferences, sanitizeShortcuts } from './preferences';

describe('preferences', () => {
  it('keeps a valid unit and falls back to mm for an unknown one', () => {
    expect(sanitizePreferences({ units: 'in' }).units).toBe('in');
    expect(sanitizePreferences({ units: 'km' }).units).toBe('mm');
  });

  it('unknown or out-of-range stored values fall back to the defaults, valid ones are kept', () => {
    expect(sanitizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences('x')).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences({ autoAddDelete: 'yes', pencilFidelity: 9, autosaveMinutes: -3 })).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences({ autoAddDelete: false, pencilFidelity: 5, autosaveMinutes: 10.4 })).toEqual({ autoAddDelete: false, pencilFidelity: 5, autosaveMinutes: 10, startScreen: true, placeLinked: false, shortcuts: {}, linuxNoticeSeen: false, moveArtworkWithArtboard: true, tracePreset: 'colors16', svgSaveNotice: true, autoUpdate: true, arrange: DEFAULT_PREFERENCES.arrange, exportMemory: DEFAULT_PREFERENCES.exportMemory, units: 'mm' });
  });

  it('keeps valid export settings and cleans the rest', () => {
    const kept = sanitizePreferences({ exportMemory: { format: 'jpg', scope: 'all-spaces', ppi: 300, background: 'white', includeBleed: true, rows: [{ format: 'png', ppi: 144, suffix: '@2x' }] } }).exportMemory;
    expect(kept).toMatchObject({ format: 'jpg', scope: 'all-spaces', ppi: 300, background: 'white', includeBleed: true, rows: [{ format: 'png', ppi: 144, suffix: '@2x' }] });
    expect(sanitizePreferences({ exportMemory: { format: 'bmp', scope: 'x', ppi: 99999, background: 'red', rows: [{ format: 'zip' }] } }).exportMemory).toEqual(DEFAULT_PREFERENCES.exportMemory);
  });

  it('the trace preset must be a known one', () => {
    expect(sanitizePreferences({ tracePreset: 'lineart' }).tracePreset).toBe('lineart');
    expect(sanitizePreferences({ tracePreset: 'nope' }).tracePreset).toBe('colors16');
    expect(sanitizePreferences({ tracePreset: 'toString' }).tracePreset).toBe('colors16');
  });

  it('keeps valid artboard settings and cleans the rest', () => {
    expect(sanitizePreferences({ moveArtworkWithArtboard: false }).moveArtworkWithArtboard).toBe(false);
    expect(sanitizePreferences({ moveArtworkWithArtboard: 'no' }).moveArtworkWithArtboard).toBe(true);
    expect(sanitizePreferences({ arrange: { columns: 4, spacing: 12, direction: 'column', moveArtwork: false } }).arrange).toEqual({ columns: 4, spacing: 12, direction: 'column', moveArtwork: false });
    expect(sanitizePreferences({ arrange: { columns: -1, spacing: 'x', direction: 'diagonal', moveArtwork: 1 } }).arrange).toEqual(DEFAULT_PREFERENCES.arrange);
  });

  it('higher pencil fidelity means a smaller tolerance, and 3 is the original 2.5 px', () => {
    const tolerances = ([1, 2, 3, 4, 5] as const).map(pencilTolerancePx);
    expect(tolerances).toEqual([...tolerances].sort((a, b) => b - a));
    expect(pencilTolerancePx(3)).toBe(2.5);
  });

  it('the autosave interval can be changed after a policy was made', () => {
    const policy = new AutosavePolicy(0, 0);
    expect(policy.shouldSave(1, 120_000)).toBe(true);
    expect(policy.shouldSave(1, 120_000, 5 * 60_000)).toBe(false);
    expect(policy.shouldSave(1, 5 * 60_000, 5 * 60_000)).toBe(true);
  });
});

describe('stored shortcut changes', () => {
  it('keeps valid changes, drops unknown actions and invalid accelerators', () => {
    expect(sanitizeShortcuts({ 'tool.tool-pen': 'Shift+P', nope: 'K', 'file.save': 'bogus+', 'edit.undo': 7 })).toEqual({ 'tool.tool-pen': 'Shift+P' });
    expect(sanitizeShortcuts(null)).toEqual({});
  });

  it('drops the changes that would put two actions on one key, but lets two actions swap keys', () => {
    // Pen takes the Selection tool's V while Selection keeps it: a clash, so Pen's change goes.
    expect(sanitizeShortcuts({ 'tool.tool-pen': 'V' })).toEqual({});
    // Selection and Pen swap their keys: nothing clashes in the end.
    expect(sanitizeShortcuts({ 'tool.tool-select': 'P', 'tool.tool-pen': 'V' })).toEqual({ 'tool.tool-select': 'P', 'tool.tool-pen': 'V' });
    // The same key typed two ways is still one key.
    expect(sanitizeShortcuts({ 'tool.tool-pen': 'CmdOrCtrl+Shift+Q', 'tool.tool-lasso': 'Shift+CmdOrCtrl+Q' })).toEqual({});
  });
});

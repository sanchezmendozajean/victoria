import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { documentArgs } from './launchArgs';

describe('documentArgs', () => {
  const cwd = path.resolve('/work');
  it('keeps only document files, resolved against the working directory', () => {
    const abs = path.resolve('/docs/Tarjeta.vict');
    expect(documentArgs(['victoria.exe', '--flag', abs, 'notes.txt', 'a.SVG'], cwd)).toEqual([abs, path.resolve(cwd, 'a.SVG')]);
  });
  it('drops duplicates', () => {
    const abs = path.resolve('/docs/a.vict');
    expect(documentArgs([abs, abs], cwd)).toEqual([abs]);
  });
});

import { describe, expect, it } from 'vitest';
import { addSwatch, addSwatches, setPaintItem, type Swatch } from '../../../core';
import { createTestHost } from './fakeHost';

// The colour picker previews with one merged history step, "Agregar a Muestras" adds a step on top, and Cancel must drop
// the preview and the swatch steps and then put the swatches back (see ColorPickerDialog.cancel).
describe('colour picker · adding swatches while previewing', () => {
  const red = { type: 'solid' as const, color: { model: 'rgb' as const, values: [255, 0, 0] } };
  const green = { type: 'solid' as const, color: { model: 'rgb' as const, values: [0, 255, 0] } };
  const swatch = (id: string, name: string): Swatch => ({ id, name, color: { model: 'rgb', values: [0, 255, 0] }, global: false });
  const fillOf = (t: ReturnType<typeof createTestHost>, id: string) => {
    const node = t.space().layers[0]!.children.find((c) => c.id === id)!;
    const item = 'appearance' in node ? node.appearance.items.find((i) => i.kind === 'fill') : undefined;
    return item && item.kind === 'fill' && item.paint.type === 'solid' ? item.paint.color.values.join(',') : null;
  };

  it('cancel undoes the preview and keeps the swatch that was added', () => {
    const t = createTestHost();
    const r = t.rect(0, 0, 50, 50);
    const index = r.appearance.items.findIndex((i) => i.kind === 'fill');
    const original = fillOf(t, r.id);
    const start = t.session.historyLength;
    const swatches = t.session.document.resources.swatches.length;

    t.session.run(setPaintItem(t.spaceId(), r.id, index, { paint: green }, 'k1'));
    const added = swatch('s1', 'Muestra');
    t.session.run(addSwatch(added));
    t.session.run(setPaintItem(t.spaceId(), r.id, index, { paint: red }, 'k2')); // after adding, the preview continues under a new key
    expect(t.session.historyLength).toBeGreaterThan(start + 1);

    // What cancel() does.
    while (t.session.historyLength > start && t.session.rollback());
    t.session.run(addSwatches([added]));

    expect(fillOf(t, r.id)).toBe(original);
    expect(t.session.document.resources.swatches).toHaveLength(swatches + 1);
    expect(t.session.document.resources.swatches.some((s) => s.id === 's1')).toBe(true);
  });
});

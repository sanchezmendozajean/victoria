import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  addPaintItem,
  addSwatch,
  deepClone,
  clearOwnAppearance,
  duplicateAppearanceItem,
  duplicateModifier,
  getModifier,
  hexToColor,
  isGroupShape,
  locateNode,
  moveAppearanceItem,
  moveModifier,
  removeAppearanceItem,
  removeModifier,
  sortStops,
  setPaintItem,
  updateModifier,
  type AppearanceItem,
  type Gradient,
  type ModifierInstance,
  type ModifierTarget,
  type Node,
  type Resources,
} from '../../core';
import { applyModifiersToSelection, editModifier, modifierLabelKey, openModifier, selectionHasModifiers } from '../app/modifierActions';
import { MODIFIER_MENU } from '../app/modifierCatalog';
import { nodeIcon, nodeLabel } from '../app/nodeLabels';
import { Icon } from '../components/Icon';
import { MenuPopup, type Anchor, type MenuEntry } from '../components/Menu';
import { tip } from '../components/Tooltip';
import { cx } from '../components/cx';
import { t, type TranslationKey } from '../i18n';
import { NumberInput } from '../components/NumberInput';
import { useUi } from '../app/store';
import { solidColorOf } from './FillPanel';
import { PaintChip } from './kit';
import { usePanelContext } from './context';

/** The fx menu: every modifier of v1, by category, opening its dialog for the selection (on `target`). */
function fxEntries(target?: ModifierTarget): MenuEntry[] {
  return MODIFIER_MENU.map((category) => ({
    id: category.id,
    label: t(`menu.modifier.${category.id}` as TranslationKey),
    icon: category.icon,
    submenu: category.items.map((entry) => ({
      id: entry.id,
      label: t(entry.label),
      icon: entry.icon,
      kind: entry.kind,
      badge: entry.v2 ? 'v2' : undefined,
      disabled: entry.v2,
      ...(entry.v2 ? {} : { onSelect: () => openModifier(entry.id, target) }),
    })),
  }));
}

/** The fx button (Apariencia and Propiedades): opens the modifier menu under it. */
export function FxButton({ testId = 'appearance-fx', target }: { testId?: string; target?: ModifierTarget }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return (
    <>
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid={testId} {...tip(t('appearance.addFx'))} onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}>
        <Icon id="fx" size={16} />
      </button>
      {anchor && <MenuPopup entries={fxEntries(target)} anchor={{ rect: anchor, placement: 'right' }} onClose={() => setAnchor(null)} />}
    </>
  );
}

/** What is being dragged, and where a drop can land (a row, the "whole object" zone). */
type DragSource = { kind: 'paint'; index: number } | { kind: 'modifier'; id: string } | { kind: 'content' };
type DropSpot = { paint?: number | 'content'; target: ModifierTarget; position?: number };

/** What is selected in the list: a fill or stroke (by its position), a modifier (by id) or the "Contenido" row of a group. */
type Pick = { kind: 'paint'; index: number } | { kind: 'modifier'; id: string; target: ModifierTarget; position: number } | { kind: 'content' } | null;

/**
 * Apariencia (specs/06): fills and strokes from top to bottom, the modifiers of each nested under it, then the
 * the modifiers that act on the object as a whole (fills and strokes together) at the end. A group also has a
 * "Contenido" row: what is listed below it is painted behind the group's content, what is above it over it.
 * A modifier can be dragged onto a fill or stroke (to act on just that one) or onto the free space (to act on all).
 */
export function AppearancePanel() {
  const ctx = usePanelContext();
  const [pick, setPick] = useState<Pick>(null);
  const [over, setOver] = useState<string | null>(null);
  // Index of the fill or stroke being dragged: tells on which side of the target row it will land.
  const setActiveItem = useUi((s) => s.setActiveItem);
  const [paintFrom, setPaintFrom] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ index: number; anchor: Anchor } | null>(null);
  if (!ctx) return <div className="vc-pempty">{t('fill.noDocument')}</div>;
  if (ctx.ids.length === 0) return <div className="vc-pempty">{t('appearance.noSelection')}</div>;
  const node: Node | undefined = ctx.ids.length === 1 ? locateNode(ctx.space, ctx.ids[0] as string)?.node : undefined;
  const run = (command: Parameters<typeof ctx.session.run>[0]) => ctx.session.run(command);
  const spaceId = ctx.space.id;

  /** Where the fx button adds: to the selected fill or stroke, to the zone of the selected modifier, else to the whole object. */
  const fxTarget: ModifierTarget | undefined = pick?.kind === 'paint' ? { zone: 'item', index: pick.index } : pick?.kind === 'modifier' ? pick.target : undefined;

  const duplicateSelected = () => {
    if (!node || !pick) return;
    if (pick.kind === 'modifier') run(duplicateModifier(spaceId, node.id, pick.id, ctx!.session.ids()));
    else if (pick.kind === 'paint') run(duplicateAppearanceItem(spaceId, node.id, pick.index));
  };
  const deleteSelected = () => {
    if (!node || !pick) return;
    if (pick.kind === 'modifier') run(removeModifier(spaceId, node.id, pick.id));
    else if (pick.kind === 'paint') run(removeAppearanceItem(spaceId, node.id, pick.index));
    setPick(null);
  };

  const toolbar = (
    <div className="vc-appearance__toolbar">
      <FxButton target={fxTarget} />
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-add-stroke" {...tip(t('appearance.addStroke'))} onClick={() => run(addPaintItem(spaceId, ctx.ids, 'stroke', { type: 'solid', color: { model: 'rgb', values: [0, 0, 0] } }))}>
        <Icon id="add-stroke" size={16} />
      </button>
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-add-fill" {...tip(t('appearance.addFill'))} onClick={() => run(addPaintItem(spaceId, ctx.ids, 'fill', { type: 'solid', color: { model: 'rgb', values: [255, 255, 255] } }))}>
        <Icon id="add-fill" size={16} />
      </button>
      <span style={{ flex: 1 }} />
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-apply" {...tip(t('appearance.apply'))} disabled={!selectionHasModifiers()} onClick={() => applyModifiersToSelection()}>
        <Icon id="mod-apply" size={16} />
      </button>
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-clear" {...tip(t('appearance.clear'))} onClick={() => run(clearOwnAppearance(spaceId, ctx.ids))}>
        <Icon id="clear-appearance" size={16} />
      </button>
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-duplicate" {...tip(t('appearance.duplicate'))} disabled={!node || !pick || pick.kind === 'content'} onClick={() => duplicateSelected()}>
        <Icon id="duplicate-item" size={16} />
      </button>
      <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid="appearance-delete" {...tip(t('appearance.delete'))} disabled={!node || !pick || pick.kind === 'content'} onClick={() => deleteSelected()}>
        <Icon id="delete-item" size={16} />
      </button>
    </div>
  );

  if (!node) {
    return (
      <div className="vc-panelbody vc-appearance" data-testid="appearance-panel">
        <p className="vc-phint">{t('appearance.manySelected')}</p>
        <span style={{ flex: 1 }} />
        {toolbar}
      </div>
    );
  }

  const items = node.appearance.items;
  // Picking a fill or stroke also points Degradado (and the fill/stroke being edited) at it.
  const pickPaint = (index: number) => {
    setPick({ kind: 'paint', index });
    const picked = node.appearance.items[index];
    if (picked && picked.kind !== 'modifier') {
      useUi.getState().setActivePaint(picked.kind);
      setActiveItem({ nodeId: node.id, index });
    }
  };
  const showContent = node.type === 'group' && !isGroupShape(node);
  const contentAt = showContent ? Math.min(items.length, node.appearance.contentIndex ?? items.length) : 0;
  const paint = items.map((item, index) => ({ item, index })).filter((x): x is { item: Extract<AppearanceItem, { kind: 'fill' | 'stroke' }>; index: number } => x.item.kind !== 'modifier');
  const objectMods = items.flatMap((i) => (i.kind === 'modifier' ? [i.mod] : []));

  // Items are dragged with the pointer (not native drag and drop) so the cursor can be the closed hand while dragging.
  const beginDrag = (event: ReactPointerEvent, source: DragSource) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button,input,select,textarea')) return;
    const from = { x: event.clientX, y: event.clientY };
    let active = false;
    let key: string | null = null;
    const spotAt = (x: number, y: number): [string, DropSpot] | null => {
      const el = document.elementFromPoint(x, y)?.closest('[data-drop-key]') as HTMLElement | null;
      const k = el?.dataset.dropKey;
      const spot = el?.dataset.drop ? (JSON.parse(el.dataset.drop) as DropSpot) : undefined;
      return k && spot && (source.kind === 'modifier' || spot.paint !== undefined) ? [k, spot] : null;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', onKey, true);
      document.body.classList.remove('vc-grabbing');
      setOver(null);
      setPaintFrom(null);
    };
    const move = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return;
        active = true;
        document.body.classList.add('vc-grabbing');
        if (source.kind === 'paint') setPaintFrom(source.index);
      }
      key = spotAt(ev.clientX, ev.clientY)?.[0] ?? null;
      // A modifier dropped on a fill or stroke attaches to it (nested under it): highlight the row instead of a line.
      setOver(key && source.kind === 'modifier' && key.startsWith('p:') ? `into:${key}` : key);
    };
    const up = (ev: PointerEvent) => {
      const hit = active ? spotAt(ev.clientX, ev.clientY) : null;
      stop();
      if (!hit) return;
      const spot = hit[1];
      if (source.kind === 'content') {
        if (typeof spot.paint === 'number') run(moveAppearanceItem(spaceId, node!.id, 'content', spot.paint));
      } else if (source.kind === 'paint') {
        if (spot.paint === undefined || spot.paint === source.index) return;
        run(moveAppearanceItem(spaceId, node!.id, source.index, spot.paint));
        // In a group the rows shift around the "Contenido" marker: the selection is left empty rather than on the wrong row.
        if (typeof spot.paint === 'number' && !showContent) pickPaint(spot.paint);
        else setPick(null);
      } else run(moveModifier(spaceId, node!.id, source.id, spot.target, spot.position));
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      active = false;
      stop();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', onKey, true);
  };

  const modifierRow = (mod: ModifierInstance, target: ModifierTarget, position: number, count: number, nested: boolean) => {
    const def = getModifier(mod.modifierId);
    const key = modifierLabelKey(mod.modifierId);
    const selected = pick?.kind === 'modifier' && pick.id === mod.id;
    // Shadows and glows show their colour, to tell them apart in the list.
    const swatchColor = typeof mod.params.color === 'string' ? hexToColor(mod.params.color) : null;
    return (
      <div
        key={mod.id}
        className={cx('vc-appearance__row', nested && 'vc-appearance__row--nested', selected && 'is-selected', !mod.enabled && 'is-off', over === `m:${mod.id}` && 'is-drop-before')}
        role="listitem"
        data-testid="appearance-row"
        data-kind="modifier"
        data-zone={target.zone}
        data-drop-key={`m:${mod.id}`}
        data-drop={JSON.stringify({ target, position })}
        onPointerDown={(event) => beginDrag(event, { kind: 'modifier', id: mod.id })}
        onClick={() => setPick({ kind: 'modifier', id: mod.id, target, position })}
        onDoubleClick={() => editModifier(node.id, mod.id, mod.modifierId)}
      >
        <button type="button" className="vc-layerrow__btn" data-testid="appearance-eye" aria-pressed={mod.enabled} {...tip(t('appearance.toggle'))} onClick={(e) => { e.stopPropagation(); run(updateModifier(spaceId, node.id, mod.id, { enabled: !mod.enabled })); }}>
          <Icon id={mod.enabled ? 'visibility' : 'visibility-off'} size={14} />
        </button>
        <Icon id={def?.affectsGeometry === false ? 'mod-appearance' : 'mod-structural'} size={14} className="vc-field__icon" />
        <span className="vc-appearance__name" data-testid="appearance-name">{(key ? t(key) : mod.modifierId).replace(/…$/, '')}</span>
        {swatchColor && (
          <span data-testid="appearance-modifier-chip">
            <span className="vc-appearance__chip"><PaintChip paint={{ type: 'solid', color: swatchColor }} resources={ctx.resources as Resources} size={14} /></span>
          </span>
        )}
        <button type="button" className="vc-layerrow__btn" aria-label={t('appearance.edit')} {...tip(t('appearance.edit'))} onClick={(e) => { e.stopPropagation(); editModifier(node.id, mod.id, mod.modifierId); }}>
          <Icon id="fx" size={12} />
        </button>
      </div>
    );
  };

  const paintRow = (item: Extract<AppearanceItem, { kind: 'fill' | 'stroke' }>, index: number) => {
    const selected = pick?.kind === 'paint' && pick.index === index;
    return (
      <div
        key={`paint${index}`}
        className={cx('vc-appearance__row', selected && 'is-selected', item.visible === false && 'is-off', over === `into:p:${index}` && 'is-drop-into', over === `p:${index}` && (paintFrom !== null && paintFrom > index ? 'is-drop-after' : 'is-drop-before'))}
        role="listitem"
        data-testid="appearance-row"
        data-kind={item.kind}
        data-drop-key={`p:${index}`}
        data-drop={JSON.stringify({ paint: index, target: { zone: 'item', index } })}
        onPointerDown={(event) => beginDrag(event, { kind: 'paint', index })}
        onClick={() => pickPaint(index)}
        onContextMenu={(e) => {
          e.preventDefault();
          pickPaint(index);
          setMenu({ index, anchor: { rect: { left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY }, placement: 'below' } });
        }}
      >
        <button type="button" className="vc-layerrow__btn" data-testid="appearance-eye" aria-pressed={item.visible !== false} {...tip(t('appearance.toggle'))} onClick={(e) => { e.stopPropagation(); run(setPaintItem(spaceId, node.id, index, { visible: item.visible === false })); }}>
          <Icon id={item.visible === false ? 'visibility-off' : 'visibility'} size={14} />
        </button>
        <Icon id={item.kind === 'fill' ? 'fill' : 'stroke'} size={14} className="vc-field__icon" />
        <span className="vc-appearance__name">{item.kind === 'fill' ? t('appearance.fill') : t('appearance.stroke')}</span>
        <span
          className="vc-appearance__chip"
          data-testid="appearance-chip"
          onDoubleClick={(e) => {
            e.stopPropagation();
            const color = item.paint.type === 'none' ? undefined : solidColorOf(item.paint, ctx.resources as Resources);
            useUi.getState().openColorPicker(item.kind, e.currentTarget, { nodeId: node.id, index, color: color ?? { model: 'rgb', values: item.kind === 'fill' ? [255, 255, 255] : [0, 0, 0] } });
          }}
        >
          <PaintChip paint={item.paint} resources={ctx.resources as Resources} size={14} />
        </span>
        {item.kind === 'stroke' && (
          <NumberInput value={Math.round(item.stroke.width * 100) / 100} onCommit={(v) => run(setPaintItem(spaceId, node.id, index, { width: v }))} min={0} step={1} decimals={2} suffix="pt" width={64} testId="appearance-weight" tooltip={t('stroke.weight')} />
        )}
      </div>
    );
  };

  /** Context menu of a fill or stroke row. */
  const paintMenu = (index: number): MenuEntry[] => {
    const item = items[index];
    if (!item || item.kind === 'modifier') return [];
    const resources = ctx.resources as Resources;
    const paintOf = item.paint;
    const isGradient = paintOf.type === 'linear' || paintOf.type === 'radial';
    const gradient: Gradient | undefined = isGradient ? resources.gradients.find((g) => g.id === paintOf.gradientId) : undefined;
    const color = !isGradient && paintOf.type === 'solid' ? paintOf.color : null;
    const addable = isGradient ? !!gradient : !!color;
    const add = () => {
      const base = { id: ctx.session.ids(), name: t('swatches.newName', { n: resources.swatches.length + 1 }), global: false };
      if (gradient) {
        const first = sortStops(gradient.stops)[0];
        run(addSwatch({ ...base, color: deepClone(first?.color ?? { model: 'rgb', values: [0, 0, 0] }), gradient: { ...(deepClone(gradient) as Gradient), id: ctx.session.ids() } }));
      } else if (color) run(addSwatch({ ...base, color: deepClone(color) }));
    };
    return [
      {
        id: 'add-swatch',
        label: t(isGradient ? 'appearance.addGradientToSwatches' : 'appearance.addColorToSwatches'),
        icon: 'swatch-new',
        disabled: !addable,
        ...(paintOf.type === 'swatch' ? { tooltip: t('appearance.alreadySwatch') } : {}),
        onSelect: add,
      },
      { id: 'sep', type: 'separator' },
      { id: 'duplicate', label: t('appearance.duplicate'), icon: 'duplicate-item', onSelect: () => run(duplicateAppearanceItem(spaceId, node.id, index)) },
      { id: 'delete', label: t('appearance.delete'), icon: 'delete-item', danger: true, onSelect: () => { run(removeAppearanceItem(spaceId, node.id, index)); setPick(null); } },
    ];
  };

  const paintGroup = ({ item, index }: { item: Extract<AppearanceItem, { kind: 'fill' | 'stroke' }>; index: number }) => (
    <div key={`group${index}`}>
      {paintRow(item, index)}
      {(item.modifiers as ModifierInstance[]).map((mod, position, all) => modifierRow(mod, { zone: 'item', index }, position, all.length, true))}
    </div>
  );

  return (
    <div className="vc-panelbody vc-appearance" data-testid="appearance-panel">
      <div className="vc-propheader">
        <Icon id={nodeIcon(node)} size={16} />
        <span data-testid="appearance-title">{nodeLabel(node)}</span>
      </div>
      <div className="vc-appearance__list" role="list">
        {/* Top of the list = painted last, as in Illustrator; each fill or stroke carries its own modifiers. */}
        {[...paint].reverse().filter((x) => x.index >= contentAt).map(paintGroup)}
        {showContent && (
          <div
            className={cx('vc-appearance__row', pick?.kind === 'content' && 'is-selected', over === 'content' && 'is-drop-before')}
            role="listitem"
            data-testid="appearance-content"
            data-drop-key="content"
            data-drop={JSON.stringify({ paint: 'content', target: { zone: 'object' } })}
            onPointerDown={(event) => beginDrag(event, { kind: 'content' })}
            onClick={() => setPick({ kind: 'content' })}
          >
            <Icon id={nodeIcon(node)} size={14} className="vc-field__icon" />
            <span className="vc-appearance__name">{t('appearance.content')}</span>
          </div>
        )}
        {[...paint].reverse().filter((x) => x.index < contentAt).map(paintGroup)}
        {objectMods.map((mod, position) => modifierRow(mod, { zone: 'object' }, position, objectMods.length, false))}
        <div className="vc-appearance__rest" data-testid="appearance-rest" onClick={() => setPick(null)} data-drop-key="rest" data-drop={JSON.stringify({ target: { zone: 'object' } })} />
      </div>
      {toolbar}
      {menu && <MenuPopup entries={paintMenu(menu.index)} anchor={menu.anchor} onClose={() => setMenu(null)} minWidth={200} />}
    </div>
  );
}

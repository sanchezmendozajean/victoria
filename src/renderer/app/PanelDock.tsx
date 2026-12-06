import { Fragment, useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../components/Icon';
import { MenuPopup, type Anchor, type MenuEntry } from '../components/Menu';
import { cx } from '../components/cx';
import { tip } from '../components/Tooltip';
import { t } from '../i18n';
import type { PanelGroup } from '../panels/layout';
import { loadFloatSizes, saveFloatSizes, type FloatSizes } from '../panels/floatSizes';
import { DOCK_WIDTH_MAX, DOCK_WIDTH_MIN, GROUP_MIN_HEIGHT, loadDockSizes, saveDockSizes, type DockSizes } from '../panels/dockSizes';
import { PanelBody } from '../panels/PanelBody';
import { PANELS, type PanelId } from '../panels/registry';
import { useUi } from './store';
import './PanelDock.css';

const DRAG_TYPE = 'application/x-victoria-panel';

/** Groups with many tabs show only the icon on inactive tabs once labels would not fit (as in the mockup). */
function isCompact(group: PanelGroup): boolean {
  const chars = group.tabs.reduce((n, id) => n + t(PANELS[id].title).length, 0);
  return group.tabs.length >= 3 && chars > 26;
}

function draggedPanel(event: DragEvent): PanelId | null {
  const id = event.dataTransfer.getData(DRAG_TYPE);
  return id in PANELS ? (id as PanelId) : null;
}

const FLOAT_MIN = { w: 270, h: 120 };
/** Remembered per panel, between openings and restarts. */
let floatSizes: FloatSizes | null = null;
const sizesNow = (): FloatSizes => (floatSizes ??= loadFloatSizes());

let dockSizes: DockSizes | null = null;
const dockNow = (): DockSizes => (dockSizes ??= loadDockSizes());
const setDock = (next: DockSizes) => {
  dockSizes = next;
};

const hasPanel = (event: DragEvent) => event.dataTransfer.types.includes(DRAG_TYPE);

export function PanelDock() {
  const groups = useUi((s) => s.panels.groups);
  const strip = useUi((s) => s.panels.strip);
  const stripOpen = useUi((s) => s.stripOpen);
  const selectPanelTab = useUi((s) => s.selectPanelTab);
  const toggleGroup = useUi((s) => s.toggleGroup);
  const dockPanel = useUi((s) => s.dockPanel);
  const dockPanelAsGroup = useUi((s) => s.dockPanelAsGroup);
  const collapsePanel = useUi((s) => s.collapsePanel);
  const resetPanels = useUi((s) => s.resetPanels);
  const setStripOpen = useUi((s) => s.setStripOpen);

  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ group: PanelGroup; anchor: Anchor } | null>(null);
  const [, setSizesVersion] = useState(0);
  const floatRef = useRef<HTMLElement>(null);

  // The window hangs from the dock's left edge and top: its left and bottom sides (and the corner) are the ones that move.
  const startResize = (event: ReactPointerEvent<HTMLElement>, edges: { left?: boolean; bottom?: boolean }) => {
    const box = floatRef.current?.getBoundingClientRect();
    if (!box || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const from = { x: event.clientX, y: event.clientY, w: box.width, h: box.height };
    const resizing = stripOpen;
    const maxW = Math.max(FLOAT_MIN.w, box.right - 8);
    const maxH = Math.max(FLOAT_MIN.h, window.innerHeight - box.top - 8);
    const move = (e: PointerEvent) => {
      const w = edges.left ? from.w + (from.x - e.clientX) : from.w;
      const h = edges.bottom ? from.h + (e.clientY - from.y) : from.h;
      if (!resizing) return;
      floatSizes = { ...sizesNow(), [resizing]: { w: Math.round(Math.min(maxW, Math.max(FLOAT_MIN.w, w))), h: Math.round(Math.min(maxH, Math.max(FLOAT_MIN.h, h))) } };
      setSizesVersion((v) => v + 1);
    };
    const target = event.currentTarget;
    const end = () => {
      saveFloatSizes(sizesNow());
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  const columnRef = useRef<HTMLDivElement>(null);

  /** Generic pointer-capture drag: reports the delta from the start point. */
  const drag = (event: ReactPointerEvent<HTMLElement>, onMove: (dx: number, dy: number) => void) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const x0 = event.clientX;
    const y0 = event.clientY;
    const move = (e: PointerEvent) => {
      onMove(e.clientX - x0, e.clientY - y0);
      setSizesVersion((v) => v + 1);
    };
    const end = () => {
      saveDockSizes(dockNow());
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  // The column hangs from the window's right edge, so dragging its left edge leftwards widens it.
  const startColumnResize = (event: ReactPointerEvent<HTMLElement>) => {
    const w0 = columnRef.current?.getBoundingClientRect().width ?? 0;
    const max = Math.min(DOCK_WIDTH_MAX, Math.max(DOCK_WIDTH_MIN, window.innerWidth - 400));
    drag(event, (dx) => {
      setDock({ ...dockNow(), width: Math.round(Math.min(max, Math.max(DOCK_WIDTH_MIN, w0 - dx))) });
    });
  };

  // Moves the boundary between an open group and the next open one, keeping their combined height.
  const startGroupResize = (event: ReactPointerEvent<HTMLElement>, aboveId: string, belowId: string) => {
    const heights: Record<string, number> = {};
    columnRef.current?.querySelectorAll<HTMLElement>('.vc-group.is-open').forEach((el) => {
      if (el.dataset.group) heights[el.dataset.group] = el.getBoundingClientRect().height;
    });
    const a0 = heights[aboveId];
    const b0 = heights[belowId];
    if (a0 === undefined || b0 === undefined) return;
    // Freeze every open group at its current height so only the two neighbours change.
    setDock({ ...dockNow(), weights: { ...dockNow().weights, ...heights } });
    drag(event, (_dx, dy) => {
      const d = Math.min(b0 - GROUP_MIN_HEIGHT, Math.max(GROUP_MIN_HEIGHT - a0, dy));
      setDock({ ...dockNow(), weights: { ...dockNow().weights, [aboveId]: a0 + d, [belowId]: b0 - d } });
    });
  };

  // The floating window of a strip panel closes on any outside click.
  useEffect(() => {
    if (!stripOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      // Dialogs and popovers opened from the window (Reorganizar mesas, colour picker) are part of it.
      if (!target?.closest('.vc-floatpanel, .vc-dock__stripbutton, .vc-dialog__backdrop, .vc-popover, .vc-menu, .vc-fontpicker__popup')) setStripOpen(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [stripOpen, setStripOpen]);

  const startDrag = (event: DragEvent, panel: PanelId) => {
    event.dataTransfer.setData(DRAG_TYPE, panel);
    event.dataTransfer.effectAllowed = 'move';
  };

  const dropOnTabs = (event: DragEvent<HTMLElement>, group: PanelGroup) => {
    const panel = draggedPanel(event);
    setDropTarget(null);
    if (!panel) return;
    event.preventDefault();
    // Insert before the first tab whose centre is right of the pointer.
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-panel]'));
    const before = tabs.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return event.clientX < r.left + r.width / 2;
    });
    dockPanel(panel, group.id, before === -1 ? undefined : before);
  };

  const menuEntries = (group: PanelGroup): MenuEntry[] => [
    {
      id: 'collapse',
      label: t('dock.collapseToStrip'),
      icon: 'collapse-panel',
      onSelect: () => collapsePanel(group.active),
    },
    { id: 'reset', label: t('dock.reset'), icon: 'restore-backup', onSelect: resetPanels },
  ];

  const floating = stripOpen && strip.includes(stripOpen) ? stripOpen : null;

  return (
    <div className="vc-dock" data-testid="panel-dock">
      <div
        className={cx('vc-dock__strip', dropTarget === 'strip' && 'is-drop')}
        data-testid="panel-strip"
        onDragOver={(event) => {
          if (!hasPanel(event)) return;
          event.preventDefault();
          setDropTarget('strip');
        }}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(event) => {
          const panel = draggedPanel(event);
          setDropTarget(null);
          if (panel) {
            event.preventDefault();
            collapsePanel(panel);
          }
        }}
      >
        {strip.map((id) => (
          <button
            key={id}
            type="button"
            draggable
            className={cx('vc-dock__stripbutton', stripOpen === id && 'is-open')}
            data-panel={id}
            {...tip(t(PANELS[id].title))}
            onDragStart={(event) => startDrag(event, id)}
            onClick={() => setStripOpen(stripOpen === id ? null : id)}
          >
            <Icon id={PANELS[id].icon} size={16} />
          </button>
        ))}
      </div>

      <div
        ref={columnRef}
        className="vc-dock__column"
        data-testid="panel-column"
        style={dockNow().width ? { width: dockNow().width ?? undefined } : undefined}
      >
        <div className="vc-dock__grip" data-testid="dock-resize-width" onPointerDown={startColumnResize} />
        {groups.map((group, index) => {
          const compact = isCompact(group);
          const nextOpen = group.open ? groups.slice(index + 1).find((g) => g.open) : undefined;
          // Saved heights apply only while every open group has one; otherwise groups share the space equally.
          const weight = groups.every((g) => !g.open || dockNow().weights[g.id]) ? dockNow().weights[group.id] : undefined;
          return (
            <Fragment key={group.id}>
            <section
              className={cx('vc-group', group.open && 'is-open', dropTarget === group.id && 'is-drop')}
              data-testid="panel-group"
              data-group={group.id}
              style={group.open && weight ? { flex: `${weight} 1 0` } : undefined}
            >
              <div
                className="vc-group__tabs"
                role="tablist"
                onDragOver={(event) => {
                  if (!hasPanel(event)) return;
                  event.preventDefault();
                  setDropTarget(group.id);
                }}
                onDragLeave={() => setDropTarget(null)}
                onDrop={(event) => dropOnTabs(event, group)}
              >
                {group.tabs.map((id) => {
                  const active = id === group.active;
                  const title = t(PANELS[id].title);
                  const iconOnly = compact && !active;
                  return (
                    <div
                      key={id}
                      role="tab"
                      aria-selected={active}
                      draggable
                      data-panel={id}
                      className={cx('vc-group__tab', active && 'is-active', iconOnly && 'is-compact')}
                      {...(iconOnly ? tip(title) : {})}
                      onDragStart={(event) => startDrag(event, id)}
                      onClick={() => selectPanelTab(group.id, id)}
                      onDoubleClick={() => toggleGroup(group.id)}
                    >
                      <Icon id={PANELS[id].icon} size={14} />
                      {!iconOnly && title}
                    </div>
                  );
                })}
                <div className="vc-group__spacer" />
                <button
                  type="button"
                  className="vc-group__button"
                  {...tip(t('dock.panelMenu'))}
                  onClick={(event) => {
                    const r = event.currentTarget.getBoundingClientRect();
                    setMenu({
                      group,
                      anchor: { rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, placement: 'below' },
                    });
                  }}
                >
                  <Icon id="panel-menu" size={14} />
                </button>
                <button
                  type="button"
                  className="vc-group__button"
                  data-testid="group-toggle"
                  {...tip(group.open ? t('dock.collapseGroup') : t('dock.expandGroup'))}
                  onClick={() => toggleGroup(group.id)}
                >
                  <Icon id={group.open ? 'chevron-up' : 'chevron-down'} size={14} />
                </button>
              </div>
              {group.open && (
                <div className="vc-group__body" data-testid={`panel-body-${group.active}`}>
                  <PanelBody id={group.active} />
                </div>
              )}
            </section>
            {nextOpen && (
              <div
                className="vc-dock__splitter"
                role="separator"
                aria-orientation="horizontal"
                data-testid="group-resize"
                onPointerDown={(e) => startGroupResize(e, group.id, nextOpen.id)}
              />
            )}
            </Fragment>
          );
        })}
      </div>

      {floating && (
        <aside ref={floatRef} className="vc-floatpanel" data-testid="panel-float" aria-label={t(PANELS[floating].title)} style={sizesNow()[floating] ? { width: sizesNow()[floating]?.w, height: sizesNow()[floating]?.h } : undefined}>
          <div className="vc-floatpanel__grip vc-floatpanel__grip--left" data-testid="float-resize-left" onPointerDown={(e) => startResize(e, { left: true })} />
          <div className="vc-floatpanel__grip vc-floatpanel__grip--bottom" data-testid="float-resize-bottom" onPointerDown={(e) => startResize(e, { bottom: true })} />
          <div className="vc-floatpanel__grip vc-floatpanel__grip--corner" data-testid="float-resize-corner" onPointerDown={(e) => startResize(e, { left: true, bottom: true })} />
          <header className="vc-floatpanel__header">
            <Icon id={PANELS[floating].icon} size={14} />
            <span>{t(PANELS[floating].title)}</span>
            <div className="vc-group__spacer" />
            <button
              type="button"
              className="vc-group__button"
              {...tip(t('dock.dock'))}
              onClick={() => dockPanelAsGroup(floating, groups.length)}
            >
              <Icon id="restore" size={14} />
            </button>
            <button type="button" className="vc-group__button" {...tip(t('dock.close'))} onClick={() => setStripOpen(null)}>
              <Icon id="close" size={14} />
            </button>
          </header>
          <div className="vc-floatpanel__body">
            <PanelBody id={floating} />
          </div>
        </aside>
      )}

      {menu && <MenuPopup entries={menuEntries(menu.group)} anchor={menu.anchor} onClose={() => setMenu(null)} minWidth={200} />}
    </div>
  );
}

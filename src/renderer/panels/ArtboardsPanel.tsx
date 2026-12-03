import { useState } from 'react';
import { sendArtboardToSpaceOf } from '../documents/spaceActions';
import { MenuPopup, type Anchor, type MenuEntry } from '../components/Menu';
import { getActiveSpace, setUnits, type Units } from '../../core';
import { activeArtboardOf, deleteArtboardOf, duplicateArtboardOf, fitToArtwork, fitToSelection, moveArtboardTo, newArtboardIn, renameArtboardOf } from '../app/artboardActions';
import { useUi } from '../app/store';
import { canvasApi } from '../canvas/api';
import { formatLength } from '../canvas/units';
import { cx } from '../components/cx';
import { Icon } from '../components/Icon';
import { tip } from '../components/Tooltip';
import { useDocuments } from '../documents';
import { t } from '../i18n';
import { usePreferences } from '../prefs/preferences';
import { Choice } from './kit';

const DRAG_TYPE = 'application/x-victoria-artboard';

/** Mesas de trabajo (specs/04 · Panel Mesas de trabajo): numbered list of the active Space with name and size, plus the artboard actions. */
const UNITS: readonly Units[] = ['px', 'mm', 'cm', 'pt', 'in'];

export function ArtboardsPanel() {
  const documents = useDocuments();
  const activeMap = useUi((s) => s.activeArtboard);
  const setActive = useUi((s) => s.setActiveArtboard);
  const openArrange = useUi((s) => s.openArrangeDialog);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ boardId: string; anchor: Anchor } | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const withArt = usePreferences((s) => s.prefs.moveArtworkWithArtboard);
  const setPrefs = usePreferences((s) => s.set);
  const session = documents.active?.session;
  if (!session) return null;
  const space = getActiveSpace(session.document);
  const units = session.document.meta.units;
  // `activeMap` is read so the panel repaints when the active artboard changes.
  const current = space.artboards.find((a) => a.id === activeMap[space.id]) ?? activeArtboardOf(space);
  const hasSelection = session.selection.spaceId === space.id && session.selection.ids.length > 0;
  const many = space.artboards.length > 1;
  const others = session.document.spaces.filter((s) => s.id !== space.id);

  /** "Enviar a un Espacio": move or copy the artboard to another Space, or to a new one. */
  const sendEntries = (board: { id: string }): MenuEntry[] => {
    const targets = (mode: 'copy' | 'move'): MenuEntry[] => [
      ...others.map((s) => ({ id: `${mode}-${s.id}`, label: s.name, icon: 'space-move-to' as const, onSelect: () => sendArtboardToSpaceOf(session, board.id, s.id, mode) })),
      ...(others.length > 0 ? [{ type: 'separator' as const, id: `${mode}-sep` }] : []),
      { id: `${mode}-new`, label: t('space.moveToNew'), icon: 'space-add' as const, onSelect: () => sendArtboardToSpaceOf(session, board.id, 'new', mode) },
    ];
    return [
      { id: 'send-move', label: t('artboards.sendMove'), icon: 'space-move-to', disabled: !many, submenu: targets('move') },
      { id: 'send-copy', label: t('artboards.sendCopy'), icon: 'artboard-duplicate', submenu: targets('copy') },
    ];
  };

  /** Right-click menu of an artboard row. */
  const menuEntries = (boardId: string): MenuEntry[] => [
    { id: 'duplicate', label: t('artboards.menu.duplicate'), icon: 'artboard-duplicate', onSelect: () => duplicateArtboardOf(session, boardId) },
    { type: 'separator', id: 'sep-send' },
    ...sendEntries({ id: boardId }),
    { type: 'separator', id: 'sep-fit' },
    { id: 'fit-art', label: t('artboards.fitArt'), icon: 'artboard-fit-art', onSelect: () => fitToArtwork(session, boardId) },
    { id: 'fit-selection', label: t('artboards.fitSelection'), icon: 'artboard-fit-selection', disabled: !hasSelection, onSelect: () => fitToSelection(session, boardId) },
  ];

  const button = (testId: string, icon: Parameters<typeof Icon>[0]['id'], tooltip: string, disabled: boolean, onClick: () => void) => (
    <button type="button" className="vc-pbutton vc-pbutton--icon" data-testid={testId} {...tip(tooltip)} disabled={disabled} onClick={onClick}>
      <Icon id={icon} size={16} />
    </button>
  );

  return (
    <div className="vc-panelbody vc-artboards" data-testid="artboards-panel">
      {/* The document units, also in Propiedades: the sizes below and every field follow them. */}
      <div className="vc-artboards__units">
        <Icon id="rulers" size={14} className="vc-field__icon" />
        <span className="vc-plabel">{t('properties.units')}</span>
        <Choice value={units} label={t('properties.units')} testId="artboards-units" width={72} options={UNITS.map((u) => ({ id: u, label: u }))} onChange={(u) => session.run(setUnits(u))} />
      </div>
      <div
        className="vc-artboards__list"
        role="list"
        // Dropping on the empty space below the rows sends the artboard to the end of the list.
        onDragOver={(e) => {
          const last = space.artboards[space.artboards.length - 1];
          if (e.target !== e.currentTarget || !last || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          if (over?.id !== last.id || !over.after) setOver({ id: last.id, after: true });
        }}
        onDrop={(e) => {
          const dragged = e.dataTransfer.getData(DRAG_TYPE);
          setOver(null);
          if (e.target !== e.currentTarget || !dragged) return;
          e.preventDefault();
          moveArtboardTo(session, dragged, space.artboards.length - 1);
        }}
      >
        {space.artboards.map((board, i) => (
          <div
            key={board.id}
            role="listitem"
            className={cx('vc-artboardrow', board.id === current?.id && 'is-active', dragging === board.id && 'is-dragging', over?.id === board.id && (over.after ? 'is-over-after' : 'is-over-before'))}
            data-testid="artboards-row"
            draggable={renaming !== board.id}
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, board.id);
              e.dataTransfer.effectAllowed = 'move';
              setDragging(board.id);
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              const after = e.clientY > r.top + r.height / 2;
              if (over?.id !== board.id || over.after !== after) setOver({ id: board.id, after });
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              const dragged = e.dataTransfer.getData(DRAG_TYPE);
              setOver(null);
              if (!dragged) return;
              e.preventDefault();
              e.stopPropagation();
              const from = space.artboards.findIndex((a) => a.id === dragged);
              const r = e.currentTarget.getBoundingClientRect();
              const slot = i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
              // Removing the dragged board first shifts everything after it one place up.
              if (from >= 0) moveArtboardTo(session, dragged, from < slot ? slot - 1 : slot);
            }}
            onDragEnd={() => {
              setOver(null);
              setDragging(null);
            }}
            onClick={() => {
              setActive(space.id, board.id);
              canvasApi.current?.revealRect({ minX: board.x, minY: board.y, maxX: board.x + board.w, maxY: board.y + board.h });
            }}
            onDoubleClick={() => setRenaming(board.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setActive(space.id, board.id);
              setMenu({ boardId: board.id, anchor: { rect: { left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY }, placement: 'below' } });
            }}
          >
            <span className="vc-artboardrow__index" data-testid="artboards-index">{i + 1}</span>
            <Icon id={board.w > board.h ? 'artboard-landscape' : 'artboard-portrait'} size={14} className="vc-field__icon" />
            {renaming === board.id ? (
              <input
                className="vc-spacetab__input"
                data-testid="artboards-rename"
                autoFocus
                defaultValue={board.name}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    renameArtboardOf(session, board.id, e.currentTarget.value);
                    setRenaming(null);
                  } else if (e.key === 'Escape') setRenaming(null);
                }}
                onBlur={(e) => {
                  if (renaming === board.id) renameArtboardOf(session, board.id, e.currentTarget.value);
                  setRenaming(null);
                }}
              />
            ) : (
              <span className="vc-artboardrow__name" data-testid="artboards-name">{board.name}</span>
            )}
            <span className="vc-artboardrow__size" data-testid="artboards-size">
              {formatLength(board.w, units)} × {formatLength(board.h, units)}
            </span>
          </div>
        ))}
      </div>
      <div className="vc-artboards__toolbar">
        {button('artboards-new', 'artboard-new', t('artboards.new'), false, () => newArtboardIn(session))}
        {button('artboards-arrange', 'artboard-rearrange', t('artboards.arrange'), !many, openArrange)}
        <button
          type="button"
          className={cx('vc-pbutton', 'vc-pbutton--icon', withArt && 'is-pressed')}
          aria-pressed={withArt}
          data-testid="artboards-move-art"
          {...tip(t('control.artboardMoveArt'))}
          onClick={() => setPrefs({ moveArtworkWithArtboard: !withArt })}
        >
          <Icon id="artboard-move-art" size={16} />
        </button>
        <span style={{ flex: 1 }} />
        {button('artboards-delete', 'artboard-delete', t('artboards.delete'), !many, () => current && deleteArtboardOf(session, current.id))}
      </div>
      {menu && <MenuPopup entries={menuEntries(menu.boardId)} anchor={menu.anchor} onClose={() => setMenu(null)} />}
    </div>
  );
}

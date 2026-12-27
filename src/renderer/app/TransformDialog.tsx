import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getActiveSpace,
  isIdentity,
  multiply,
  reflectAbout,
  rectCenter,
  rotateAbout,
  scaleAbout,
  toRadians,
  translation,
  type Matrix,
  type Vec2,
} from '../../core';
import { formatLength, unitToPt } from '../canvas/units';
import { NumberInput } from '../components/NumberInput';
import { useDocuments } from '../documents';
import { t } from '../i18n';
import { topLevelIds } from '../tools/shared';
import type { TransformKind } from '../tools/types';
import { applyTransform, nextTransformKey, transformBounds } from './selectionActions';
import { useUi } from './store';
import '../components/DialogHost.css';
import './TransformDialog.css';
import { DialogTitle } from '../components/DialogTitle';
import { Icon } from '../components/Icon';
import { CheckRow } from '../panels/kit';

/** Rotar…, Escala…, Reflejar… and Mover… with live preview, Copiar, Cancelar and Aceptar (specs/03 · Rotar, Reflejar, Escala). */
export function TransformDialog() {
  const dialog = useUi((s) => s.transformDialog);
  const documents = useDocuments();
  const session = documents.active?.session;
  if (!dialog || !session) return null;
  const space = getActiveSpace(session.document);
  const ids = topLevelIds(space, session.selection.spaceId === space.id ? session.selection.ids : []);
  if (ids.length === 0) return null;
  return <TransformForm key={`${dialog.kind}:${session.document.meta.id}`} kind={dialog.kind} origin={dialog.origin} ids={ids} />;
}

interface FormProps {
  kind: TransformKind;
  origin: Vec2 | null;
  ids: string[];
}

function TransformForm({ kind, origin, ids: currentIds }: FormProps) {
  // The previews move the selection onto their copies: the targets are the objects selected when the dialog opened.
  const [ids] = useState(currentIds);
  const documents = useDocuments();
  const close = useUi((s) => s.closeTransformDialog);
  const setLast = useUi((s) => s.setLastTransform);
  const session = documents.active!.session;
  const units = session.document.meta.units;

  const [angle, setAngle] = useState(kind === 'reflect' ? 0 : 0);
  const [uniform, setUniform] = useState(true);
  const [percent, setPercent] = useState(100);
  const [percentH, setPercentH] = useState(100);
  const [percentV, setPercentV] = useState(100);
  const [axis, setAxis] = useState<'h' | 'v' | 'angle'>('h');
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  // The direction is kept apart from dx/dy: with a distance of 0 it would be lost, and the angle field would do nothing.
  const [dir, setDir] = useState(0);
  // Rotación: turns the objects about their centre before they are moved.
  const [rotation, setRotation] = useState(0);
  const [preview, setPreview] = useState(true);
  const [duplicate, setDuplicate] = useState(false);
  const [copies, setCopies] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  // The origin is fixed for the lifetime of the dialog: the selection centre unless a tool set one.
  const center = useMemo<Vec2>(() => {
    const box = transformBounds(getActiveSpace(session.document), session.selection, ids);
    return origin ?? (box ? rectCenter(box) : { x: 0, y: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const matrix: Matrix = useMemo(() => {
    switch (kind) {
      case 'rotate':
        return rotateAbout(toRadians(-angle), center); // counter-clockwise is positive, as in Illustrator
      case 'scale':
        return uniform ? scaleAbout(percent / 100, percent / 100, center) : scaleAbout(percentH / 100, percentV / 100, center);
      case 'reflect':
        return reflectAbout(axis === 'h' ? 0 : axis === 'v' ? Math.PI / 2 : toRadians(-angle), center);
      case 'move':
        return multiply(translation(unitToPt(dx, units), unitToPt(dy, units)), rotateAbout(toRadians(-rotation), center));
    }
  }, [kind, angle, uniform, percent, percentH, percentV, axis, dx, dy, rotation, center, units]);

  // Number of provisional history steps the preview has on the document (one per copy when duplicating).
  const applied = useRef(0);
  const committed = useRef(false);

  const dropPreview = () => {
    while (applied.current > 0) {
      session.rollback();
      applied.current--;
    }
  };

  // Duplicar: the originals stay and each copy is the previous one moved by the same step.
  const applySteps = () => {
    const space = getActiveSpace(session.document);
    if (!duplicate) {
      applyTransform(session, space, ids, matrix, false, nextTransformKey());
      applied.current = 1;
      return;
    }
    let source = ids;
    for (let i = 0; i < Math.max(1, Math.round(copies)); i++) {
      source = applyTransform(session, getActiveSpace(session.document), source, matrix, true, nextTransformKey());
      applied.current++;
    }
  };

  // Live preview: every change replaces the previous provisional steps.
  useEffect(() => {
    dropPreview();
    if (preview && !isIdentity(matrix)) applySteps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matrix, preview, duplicate, copies]);

  // Closing for any other reason must not leave the preview behind.
  useEffect(
    () => () => {
      if (!committed.current) dropPreview();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const accept = () => {
    if (applied.current === 0 && !isIdentity(matrix)) applySteps();
    committed.current = true;
    setLast({ matrix, copy: duplicate });
    close();
  };

  const copy = () => {
    dropPreview();
    applyTransform(session, getActiveSpace(session.document), ids, matrix, true, nextTransformKey());
    committed.current = true;
    setLast({ matrix, copy: true });
    close();
  };

  const cancel = () => {
    dropPreview();
    close();
  };

  const distance = Math.hypot(dx, dy);
  const moveAngle = distance === 0 ? dir : (Math.atan2(-dy, dx) * 180) / Math.PI;
  const sizeText = formatLength(1, units);
  // Keeps the distance and turns the vector to the given angle (counter-clockwise, as in Illustrator).
  const setVector = (x: number, y: number) => {
    setDx(x);
    setDy(y);
    if (x !== 0 || y !== 0) setDir((Math.atan2(-y, x) * 180) / Math.PI);
  };
  const setMoveAngle = (v: number) => {
    setDir(v);
    const a = (v * Math.PI) / 180;
    setDx(distance * Math.cos(a));
    setDy(-distance * Math.sin(a));
  };

  return (
    <div className="vc-dialog__backdrop vc-dialog__backdrop--clear" data-testid="transform-dialog">
      <form
        className="vc-dialog vc-dialog--movable vc-transform"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
        onPointerDown={(event) => {
          const target = event.target as HTMLElement;
          if (!target.closest('.vc-dialog__header') || target.closest('button')) return;
          const start = { x: event.clientX - offset.x, y: event.clientY - offset.y };
          const move = (e: PointerEvent) => setOffset({ x: e.clientX - start.x, y: e.clientY - start.y });
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
        role="dialog"
        aria-label={t(`transform.${kind}`)}
        onSubmit={(event) => {
          event.preventDefault();
          accept();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          }
        }}
      >
        <DialogTitle icon="transform" onClose={cancel}>{t(`transform.${kind}`)}</DialogTitle>

        {kind === 'rotate' && (
          <div className="vc-form__row">
            <label>{t('transform.angle')}</label>
            <NumberInput value={angle} onCommit={setAngle} suffix="°" step={1} decimals={3} width={96} testId="rotate-angle" tooltip={t('transform.angle')} />
          </div>
        )}

        {kind === 'scale' && (
          <>
            <label className="vc-form__radio">
              <input type="radio" name="scale-mode" checked={uniform} onChange={() => setUniform(true)} />
              {t('transform.uniform')}
            </label>
            <div className="vc-form__row vc-form__indent">
              <label>{t('transform.scale')}</label>
              <NumberInput value={percent} onCommit={setPercent} suffix="%" step={1} min={0.01} decimals={3} width={96} testId="scale-uniform" tooltip={t('transform.scale')} />
            </div>
            <label className="vc-form__radio">
              <input type="radio" name="scale-mode" checked={!uniform} onChange={() => setUniform(false)} />
              {t('transform.nonUniform')}
            </label>
            <div className="vc-form__row vc-form__indent">
              <label>{t('transform.horizontal')}</label>
              <NumberInput value={percentH} onCommit={setPercentH} suffix="%" step={1} decimals={3} width={96} testId="scale-h" tooltip={t('transform.horizontal')} />
            </div>
            <div className="vc-form__row vc-form__indent">
              <label>{t('transform.vertical')}</label>
              <NumberInput value={percentV} onCommit={setPercentV} suffix="%" step={1} decimals={3} width={96} testId="scale-v" tooltip={t('transform.vertical')} />
            </div>
          </>
        )}

        {kind === 'reflect' && (
          <>
            <label className="vc-form__radio">
              <input type="radio" name="axis" checked={axis === 'h'} onChange={() => setAxis('h')} />
              {t('transform.axisHorizontal')}
            </label>
            <label className="vc-form__radio">
              <input type="radio" name="axis" checked={axis === 'v'} onChange={() => setAxis('v')} />
              {t('transform.axisVertical')}
            </label>
            <label className="vc-form__radio">
              <input type="radio" name="axis" checked={axis === 'angle'} onChange={() => setAxis('angle')} />
              {t('transform.axisAngle')}
            </label>
            <div className="vc-form__row vc-form__indent">
              <label>{t('transform.angle')}</label>
              <NumberInput value={angle} onCommit={(v) => { setAngle(v); setAxis('angle'); }} suffix="°" step={1} width={96} testId="reflect-angle" tooltip={t('transform.angle')} />
            </div>
          </>
        )}

        {kind === 'move' && (
          <>
            <fieldset className="vc-transform__group">
              <legend>{t('transform.position')}</legend>
              <div className="vc-form__row">
                <label>{t('transform.horizontal')}</label>
                <NumberInput value={dx} onCommit={(v) => setVector(v, dy)} suffix={units} lengthUnit={units} step={1} decimals={3} width={110} testId="move-h" tooltip={t('transform.horizontal')} />
              </div>
              <div className="vc-form__row">
                <label>{t('transform.vertical')}</label>
                <NumberInput value={dy} onCommit={(v) => setVector(dx, v)} suffix={units} lengthUnit={units} step={1} decimals={3} width={110} testId="move-v" tooltip={t('transform.vertical')} />
              </div>
              <hr className="vc-transform__rule" />
              <div className="vc-form__row">
                <label>{t('transform.distance')}</label>
                <NumberInput
                  value={distance}
                  onCommit={(v) => {
                    const a = (moveAngle * Math.PI) / 180;
                    setDx(v * Math.cos(a));
                    setDy(-v * Math.sin(a));
                  }}
                  suffix={units}
                  lengthUnit={units}
                  min={0}
                  decimals={3}
                  width={110}
                  testId="move-distance"
                  tooltip={t('transform.distance')}
                />
              </div>
              <div className="vc-form__row">
                <label>{t('transform.angle')}</label>
                <span className="vc-transform__angle">
                  <AngleDial value={moveAngle} onChange={setMoveAngle} />
                  <NumberInput value={moveAngle} onCommit={setMoveAngle} suffix="°" decimals={3} width={80} testId="move-angle" tooltip={t('transform.angle')} />
                </span>
              </div>
              <span className="vc-form__hint">{t('transform.unitHint', { unit: sizeText })}</span>
            </fieldset>
            <fieldset className="vc-transform__group">
              <legend>{t('transform.rotation')}</legend>
              <div className="vc-form__row">
                <label>{t('transform.angle')}</label>
                <span className="vc-transform__angle">
                  <AngleDial value={rotation} onChange={setRotation} testId="rotate-dial" />
                  <NumberInput value={rotation} onCommit={setRotation} suffix="°" step={1} decimals={3} width={80} testId="move-rotation" tooltip={t('transform.rotation')} />
                </span>
              </div>
            </fieldset>
            <fieldset className="vc-transform__group">
              <legend>{t('transform.options')}</legend>
              {/* Documents have no pattern fills yet: both options are shown as in Illustrator, locked. */}
              <CheckRow checked label={t('transform.objects')} disabled onChange={() => undefined} />
              <CheckRow checked={false} label={t('transform.patterns')} disabled onChange={() => undefined} />
            </fieldset>
          </>
        )}

        <div className="vc-transform__options">
          <CheckRow checked={preview} label={t('transform.preview')} testId="transform-preview" onChange={setPreview} />
          {kind !== 'reflect' && (
            <div className="vc-transform__duplicate">
              <CheckRow checked={duplicate} label={t('transform.duplicate')} testId="transform-duplicate" onChange={setDuplicate} />
              <span className="vc-transform__spacer" />
              <label className={duplicate ? '' : 'is-disabled'}>{t('transform.copies')}</label>
              <NumberInput value={copies} onCommit={(v) => setCopies(Math.max(1, Math.round(v)))} step={1} min={1} max={999} decimals={0} width={70} disabled={!duplicate} testId="transform-copies" tooltip={t('transform.copies')} />
            </div>
          )}
        </div>
        <div className="vc-dialog__buttons vc-transform__footer">
          <span className="vc-transform__spacer" />
          <button type="button" className="vc-dialog__button" data-testid="transform-copy" onClick={copy}>
            <Icon id="copy" size={14} />
            {t('transform.copy')}
          </button>
          <button type="button" className="vc-dialog__button" data-testid="transform-cancel" onClick={cancel}>
            <Icon id="close" size={14} />
            {t('dialog.cancel')}
          </button>
          <button type="submit" className="vc-dialog__button vc-dialog__button--primary" data-testid="transform-ok">
            <Icon id="check" size={14} />
            {t('dialog.ok')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Circular angle picker: drag the handle round the circle (0° to the right, counter-clockwise positive). */
function AngleDial({ value, onChange, testId = 'move-dial' }: { value: number; onChange(degrees: number): void; testId?: string }) {
  const R = 15;
  const rad = (value * Math.PI) / 180;
  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const deg = (Math.atan2(box.top + box.height / 2 - event.clientY, event.clientX - (box.left + box.width / 2)) * 180) / Math.PI;
    onChange(Math.round(deg * 100) / 100);
  };
  return (
    <svg
      className="vc-transform__dial"
      width={36}
      height={36}
      viewBox="-18 -18 36 36"
      role="slider"
      aria-label={t('transform.angle')}
      aria-valuenow={Math.round(value)}
      data-testid={testId}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event);
      }}
    >
      <circle r={R} fill="none" stroke="currentColor" strokeWidth={2} />
      <line x1={0} y1={0} x2={R * Math.cos(rad)} y2={-R * Math.sin(rad)} stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
}

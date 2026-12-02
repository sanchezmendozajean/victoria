import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { addSwatch, addSwatches, COLOR_CHANNELS, editGradients, setPaintItem, sortStops, type Gradient, colorToCss, colorToHex, convertColor, deepClone, hexToColor, toWebSafe, type Appearance, type Color, type Paint, type DocumentSession, type Swatch } from '../../core';
import { canvasApi } from '../canvas/api';
import { Icon } from '../components/Icon';
import { NumberInput } from '../components/NumberInput';
import { tip } from '../components/Tooltip';
import { channelGradient, solidColorOf } from '../panels/FillPanel';
import { CheckRow, Choice, Row, Slider } from '../panels/kit';
import { usePaintLook } from '../panels/PaintWidget';
import { loadRecentColors, recentColorsVersion, rememberColor, subscribeRecentColors } from '../panels/recentColors';
import { t } from '../i18n';
import { applyPaint as applyLookPaint, nextPaintKey } from './paintActions';
import { useUi } from './store';
import '../components/DialogHost.css';
import './ColorPickerDialog.css';
import { DialogTitle } from '../components/DialogTitle';

/** Full colour picker (specs/06 · Selector de color completo): saturation/brightness square, hue bar, fields, web-only colours. */
export function ColorPickerDialog() {
  const picker = useUi((s) => s.colorPicker);
  const { look, resources, ctx } = usePaintLook();
  if (!picker) return null;
  const target = picker.target;
  const paint = look[target];
  const original = picker.custom ? picker.custom.color : picker.stop ? picker.stop.color : picker.item ? picker.item.color : !paint.mixed ? solidColorOf(paint.value, resources) : null;
  return <PickerForm key={`${target}:${picker.item?.nodeId ?? ''}:${picker.item?.index ?? ''}:${picker.stop?.index ?? ''}${picker.custom ? ':custom' : ''}`} custom={picker.custom} item={picker.item} stop={picker.stop} gradientIds={ctx?.ids} anchor={picker.anchor} target={target} original={original ?? { model: 'rgb', values: [0, 0, 0] }} hasSelection={!picker.custom && (!!picker.item || (!!ctx && ctx.leaves.length > 0))} session={ctx?.session} swatches={resources.swatches} />;
}

type Anchor = { left: number; top: number; right: number; bottom: number };
const POPOVER_W = 400;
const POPOVER_H = 520;

/** Beside the anchor when it fits (the panels live on the right, so usually to its left), kept inside the window. */
function placeBeside(anchor: Anchor): { left: number; top: number } {
  const room = window.innerWidth;
  let left = anchor.right + 8;
  if (left + POPOVER_W > room - 8) left = anchor.left - POPOVER_W - 8;
  left = Math.max(8, Math.min(left, room - POPOVER_W - 8));
  const top = Math.max(8, Math.min(anchor.top - 8, window.innerHeight - POPOVER_H - 8));
  return { left, top };
}

function PickerForm({ target, original, hasSelection, session, anchor, item, stop, gradientIds, custom, swatches }: { swatches: readonly Swatch[]; custom: { color: Color; onChange(color: Color): void } | undefined; item: { nodeId: string; index: number } | undefined; stop: { index: number; item?: number } | undefined; gradientIds: string[] | undefined; target: 'fill' | 'stroke'; original: Color; hasSelection: boolean; session: DocumentSession | undefined; anchor: Anchor }) {
  const close = useUi((s) => s.closeColorPicker);
  const initial = convertColor(original, 'hsb');
  const [hsb, setHsb] = useState<[number, number, number]>([initial.values[0] ?? 0, initial.values[1] ?? 0, initial.values[2] ?? 0]);
  const [model, setModel] = useState<Color['model']>('rgb');
  const [webOnly, setWebOnly] = useState(false);
  // CMYK is not recoverable from RGB (K can trade with C, M and Y): after typing CMYK the typed values stay on screen.
  const [typedCmyk, setTypedCmyk] = useState<number[] | null>(null);
  const key = useRef(nextPaintKey());
  const applied = useRef(false);
  const savedLook = useRef<Appearance>(deepClone(useUi.getState().newLook) as Appearance);
  // "Agregar a Muestras": the swatches added from here, and where the history stood when the picker opened (see `cancel`).
  const added = useRef<Swatch[]>([]);
  const startLength = useRef(session?.historyLength ?? 0);
  const [justAdded, setJustAdded] = useState(false);

  // Pointed at one item of the Appearance list the paint goes there; otherwise to the selection and the next objects.
  const applyPaint = (to: 'fill' | 'stroke', paint: Paint, mergeKey: string) => {
    if (custom) {
      // Another colour field: report the colour, the paint of the selection stays as it is.
      if (paint.type === 'solid') custom.onChange(paint.color);
      return;
    }
    const space = session?.document.spaces.find((sp) => sp.id === session.document.activeSpaceId);
    if (stop && session && space && gradientIds && paint.type === 'solid') {
      // Recolouring a gradient stop: keep the stop's own opacity, take only the colour.
      const color = paint.color;
      session.run(
        editGradients(space.id, gradientIds, stop.item ?? useUi.getState().activePaint, ((g: Gradient) => {
          const hit = sortStops(g.stops)[stop.index];
          if (!hit) return;
          hit.color = color;
          g.stops = sortStops(g.stops);
        }) as Parameters<typeof editGradients>[3], session.ids, mergeKey),
      );
    } else if (item && session && space) session.run(setPaintItem(space.id, item.nodeId, item.index, { paint }, mergeKey));
    else applyLookPaint(to, paint, mergeKey);
  };
  const colorOf = (v: [number, number, number]): Color => {
    const c: Color = { model: 'hsb', values: v, ...(original.alpha === undefined ? {} : { alpha: original.alpha }) };
    return webOnly ? toWebSafe(c) : c;
  };
  const color = colorOf(hsb);
  // What the colour is before snapping to the web palette, to compare it with its web version.
  const real: Color = { model: 'hsb', values: hsb, ...(original.alpha === undefined ? {} : { alpha: original.alpha }) };

  const set = (next: [number, number, number]) => {
    setTypedCmyk(null);
    setHsb(next);
    applied.current = true;
    applyPaint(target, { type: 'solid', color: colorOf(next) }, key.current);
  };
  const setFromColor = (c: Color) => {
    const h = convertColor(c, 'hsb');
    // Keep the hue when the colour has none (gray): HSB loses it at s = 0.
    set([h.values[2] === 0 || h.values[1] === 0 ? hsb[0] : (h.values[0] ?? 0), h.values[1] ?? 0, h.values[2] ?? 0]);
  };

  const accept = () => {
    rememberColor(color);
    close();
  };
  const cancel = () => {
    if (applied.current && !custom) useUi.getState().setNewLook(savedLook.current);
    if (applied.current && custom) custom.onChange(original);
    if (session && (applied.current || added.current.length > 0)) {
      // Drop everything the picker wrote (the live preview, and the swatches that were added on top of it), then put back the
      // swatches: cancelling undoes the colour, not a swatch that was added on purpose.
      if (hasSelection || added.current.length > 0) while (session.historyLength > startLength.current && session.rollback());
      if (added.current.length > 0) session.run(addSwatches(added.current));
    }
    close();
  };

  // Swatches of the document and recently used colours: a click takes that colour, live like any other change.
  // The picker opens on the tab used last: a person who works from swatches keeps landing there.
  const tab = useUi((s) => s.colorPickerTab);
  const setTab = useUi((s) => s.setColorPickerTab);
  const [swatchGroup, setSwatchGroup] = useState('');
  useSyncExternalStore(subscribeRecentColors, recentColorsVersion);
  const recents = loadRecentColors();
  const groups = [...new Set(swatches.map((sw) => sw.group).filter((g): g is string => !!g))];
  const listed = swatchGroup === '' ? swatches : swatches.filter((sw) => (sw.group ?? '') === (swatchGroup === '__none__' ? '' : swatchGroup));
  const pickSwatch = (sw: Swatch) => {
    setFromColor(sw.color);
    // A global swatch keeps its link when the picker edits the paint of the selection (not a gradient stop, nor another colour field).
    if (sw.global && !custom && !stop) applyPaint(target, { type: 'swatch', swatchId: sw.id }, key.current);
  };

  /** Adds the colour being edited to the document's swatches; the picker stays open. */
  const addToSwatches = () => {
    if (!session) return;
    const hex = colorToHex(color);
    const have = session.document.resources.swatches;
    if (!added.current.some((sw) => colorToHex(sw.color) === hex)) {
      const swatch: Swatch = { id: session.ids(), name: t('swatches.newName', { n: have.length + added.current.length + 1 }), color, global: false };
      added.current.push(swatch);
      session.run(addSwatch(swatch));
      // The live preview's history entry is no longer the last one: the next change starts a new one.
      key.current = nextPaintKey();
    }
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1500);
  };

  const samplingRef = useRef(false);
  const root = useRef<HTMLFormElement>(null);
  // A popover, not a modal: a click anywhere else keeps what was picked and closes it.
  const acceptRef = useRef(accept);
  const cancelRef = useRef(cancel);
  useEffect(() => {
    acceptRef.current = accept;
    cancelRef.current = cancel;
  });
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (samplingRef.current) return; // the eyedropper owns this click
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) acceptRef.current();
    };
    // Escape cancels wherever the focus is (the fields stop key events from bubbling).
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !samplingRef.current) {
        event.stopPropagation();
        cancelRef.current();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  // Eyedropper: while on, a click over the canvas takes the colour it shows (objects and bitmaps); Esc or a click elsewhere ends it.
  const [sampling, setSampling] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const setFromColorRef = useRef(setFromColor);
  useEffect(() => {
    setFromColorRef.current = setFromColor;
  });
  useEffect(() => {
    if (!sampling) return;
    samplingRef.current = true;
    const onCanvas = (e: PointerEvent) => e.target instanceof Element && !!e.target.closest('.vc-canvas__surface');
    const onMove = (e: PointerEvent) => setHover(onCanvas(e) ? (canvasApi.current?.sampleColorAt(e.clientX, e.clientY) ?? null) : null);
    const onDown = (e: PointerEvent) => {
      // Keep the canvas tools and the popover's click-away from seeing this click.
      e.preventDefault();
      e.stopPropagation();
      if (onCanvas(e)) {
        const hex = canvasApi.current?.sampleColorAt(e.clientX, e.clientY);
        const c = hex ? hexToColor(hex) : null;
        if (c) setFromColorRef.current(c);
      }
      setSampling(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.stopImmediatePropagation();
      setSampling(false);
    };
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    document.body.style.cursor = 'crosshair';
    return () => {
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      document.body.style.cursor = '';
      samplingRef.current = false;
      setHover(null);
    };
  }, [sampling]);

  const square = useRef<HTMLDivElement>(null);
  const hueBar = useRef<HTMLDivElement>(null);
  const dragSquare = (event: React.PointerEvent) => {
    const r = square.current?.getBoundingClientRect();
    if (!r) return;
    const s = Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)) * 100;
    const b = (1 - Math.min(1, Math.max(0, (event.clientY - r.top) / r.height))) * 100;
    set([hsb[0], s, b]);
  };
  const dragHue = (event: React.PointerEvent) => {
    const r = hueBar.current?.getBoundingClientRect();
    if (!r) return;
    set([Math.min(1, Math.max(0, (event.clientY - r.top) / r.height)) * 360, hsb[1], hsb[2]]);
  };
  // The sliders show the colour in the chosen model; CMYK keeps what was typed (K trades with C, M and Y).
  const shown: Color = model === 'cmyk' && typedCmyk ? { model: 'cmyk', values: typedCmyk } : convertColor(color, model);
  const setChannel = (index: number, value: number) => {
    const values = [...shown.values];
    values[index] = value;
    setFromColor({ model, values });
    if (model === 'cmyk') setTypedCmyk(values);
  };

  return (
    <>
      <form
        ref={root}
        data-testid="color-picker"
        style={placeBeside(anchor)}
        className="vc-dialog vc-picker vc-popover"
        role="dialog"
        aria-label={t('picker.title')}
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
        <DialogTitle icon="paint-color" onClose={cancel}>{t('picker.title')}</DialogTitle>
        <div className="vc-picker__tabs" role="tablist">
          {(['color', 'swatches'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={`vc-picker__tab${tab === id ? ' is-active' : ''}`} data-testid={`picker-tab-${id}`} onClick={() => setTab(id)}>
              {t(id === 'color' ? 'picker.tabColor' : 'picker.swatches')}
            </button>
          ))}
        </div>
        {tab === 'color' && (
        <>
        <div className="vc-picker__body">
          <div
            ref={square}
            className="vc-picker__square"
            data-testid="picker-square"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${colorToCss({ model: 'hsb', values: [hsb[0], 100, 100] })})` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragSquare(e);
            }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && dragSquare(e)}
          >
            <span className="vc-picker__marker" style={{ left: `${hsb[1]}%`, top: `${100 - hsb[2]}%` }} />
          </div>
          <div
            ref={hueBar}
            className="vc-picker__hue"
            data-testid="picker-hue"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragHue(e);
            }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && dragHue(e)}
          >
            <span className="vc-picker__huemarker" style={{ top: `${(hsb[0] / 360) * 100}%` }} />
          </div>
          <div className="vc-picker__side">
            <CheckRow checked={webOnly} onChange={(v) => { setWebOnly(v); if (v) applyPaint(target, { type: 'solid', color: toWebSafe(colorOf(hsb)) }, key.current); }} label={t('picker.webOnly')} testId="picker-web" />
            <div className="vc-picker__compare" aria-label={t('picker.webReal')}>
              <div className="vc-picker__half">
                <span className="vc-picker__swatch" style={{ background: colorToCss(toWebSafe(real)) }} data-testid="picker-web-swatch" />
                <span className="vc-picker__caption">{t('picker.web')}</span>
              </div>
              <div className="vc-picker__half">
                <span className="vc-picker__swatch" style={{ background: colorToCss(real) }} data-testid="picker-real-swatch" />
                <span className="vc-picker__caption">{t('picker.real')}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="vc-picker__channels">
          <Row>
            <Choice
              value={model}
              label={t('fill.model')}
              testId="picker-model"
              width={110}
              options={[
                { id: 'rgb', label: 'RGB' },
                { id: 'hsb', label: 'HSB' },
                { id: 'cmyk', label: 'CMYK' },
                { id: 'gray', label: t('fill.gray') },
              ]}
              onChange={(m) => {
                setModel(m);
                setTypedCmyk(null);
              }}
            />
            <button
              type="button"
              className={`vc-pbutton vc-pbutton--icon${sampling ? ' is-active' : ''}`}
              {...tip(t('picker.eyedropper'))}
              aria-pressed={sampling}
              data-testid="picker-eyedropper"
              onClick={() => setSampling((on) => !on)}
            >
              <Icon id="eyedropper" size={16} />
            </button>
            {sampling && hover && <span className="vc-picker__swatch" style={{ background: hover, width: 24, height: 20 }} data-testid="picker-eyedropper-preview" />}
            <span style={{ flex: 1 }} />
            <HexInput value={colorToHex(color)} onCommit={(hex) => setFromColor(hex)} />
          </Row>
          {COLOR_CHANNELS[model].map((channel, i) => {
            const value = shown.values[i] ?? 0;
            return (
              <Row key={`${model}${channel.id}${i}`}>
                <span className="vc-plabel" style={{ width: 14 }}>{channel.id}</span>
                <Slider
                  label={channel.id}
                  testId={`picker-slider-${channel.id}`}
                  value={value}
                  min={0}
                  max={channel.max}
                  background={channelGradient(shown, i)}
                  onChange={(v) => setChannel(i, v)}
                />
                <NumberInput value={Math.round(value * 10) / 10} onCommit={(v) => setChannel(i, v)} min={0} max={channel.max} decimals={model === 'rgb' ? 0 : 1} width={52} testId={`picker-field-${channel.id}`} tooltip={channel.id} />
              </Row>
            );
          })}
        </div>
        </>
        )}
        {tab === 'swatches' && (
          <div className="vc-picker__library" data-testid="picker-library">
            <div className="vc-picker__libhead">
              <span className="vc-picker__swatch vc-picker__current" style={{ background: colorToCss(color) }} aria-label={t('picker.real')} />
              <span className="vc-picker__caption">{colorToHex(color)}</span>
              <span style={{ flex: 1 }} />
              {(groups.length > 1 || (groups.length > 0 && swatches.some((sw) => !sw.group))) && (
                <Choice
                  value={swatchGroup}
                  label={t('swatches.group')}
                  testId="picker-swatch-group"
                  width={130}
                  options={[
                    { id: '', label: t('swatches.all') },
                    ...groups.map((g) => ({ id: g, label: g })),
                    ...(swatches.some((sw) => !sw.group) ? [{ id: '__none__', label: t('swatches.ungrouped') }] : []),
                  ]}
                  onChange={(v) => setSwatchGroup(String(v))}
                />
              )}
            </div>
            <div className="vc-picker__libscroll">
              <span className="vc-picker__caption">{t('picker.swatches')}</span>
              {listed.length > 0 ? (
                <div className="vc-picker__chips" data-testid="picker-swatches">
                  {listed.map((sw) => (
                    <button key={sw.id} type="button" className="vc-picker__chip" style={{ background: colorToCss(sw.color) }} aria-label={sw.name} {...tip(sw.name)} data-testid="picker-swatch" onClick={() => pickSwatch(sw)} />
                  ))}
                </div>
              ) : (
                <span className="vc-picker__empty">{t('picker.noSwatches')}</span>
              )}
              {recents.length > 0 && (
                <>
                  <span className="vc-picker__caption">{t('picker.recent')}</span>
                  <div className="vc-picker__chips" data-testid="picker-recents">
                    {recents.map((c, i) => (
                      <button key={`${colorToHex(c)}${i}`} type="button" className="vc-picker__chip" style={{ background: colorToCss(c) }} aria-label={colorToHex(c)} {...tip(colorToHex(c))} data-testid="picker-recent" onClick={() => setFromColor(c)} />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        <div className="vc-dialog__buttons">
          <button type="button" className="vc-dialog__button" style={{ marginRight: 'auto' }} disabled={!session} {...tip(t('picker.addToSwatchesTip'))} data-testid="picker-add-swatch" onClick={addToSwatches}>
            <Icon id={justAdded ? 'check' : 'swatch-new'} size={14} />
            {justAdded ? t('picker.addedToSwatches') : t('picker.addToSwatches')}
          </button>
          <button type="button" className="vc-dialog__button" data-testid="picker-cancel" onClick={cancel}>
            <Icon id="close" size={14} />
            {t('dialog.cancel')}
          </button>
          <button type="submit" className="vc-dialog__button vc-dialog__button--primary" data-testid="picker-ok">
            <Icon id="check" size={14} />
            {t('dialog.ok')}
          </button>
        </div>
      </form>
    </>
  );
}

function HexInput({ value, onCommit }: { value: string; onCommit(color: Color): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = (text: string) => {
    setDraft(null);
    const c = hexToColor(text);
    if (c) onCommit(c);
  };
  return (
    <div className="vc-field" style={{ width: 84 }}>
      <input
        className="vc-field__input"
        data-testid="picker-hex"
        aria-label="HEX"
        value={(draft ?? value).replace('#', '')}
        maxLength={7}
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== null && finish(draft)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(draft ?? value);
          }
        }}
      />
    </div>
  );
}

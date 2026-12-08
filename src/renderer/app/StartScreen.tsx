import { useEffect, useState } from 'react';
import { findPreset, type Units } from '../../core';
import { formatLength } from '../canvas/units';
import { UNITS, usePreferences } from '../prefs/preferences';
import type { RecentFile } from '../../shared/ipc';
import { Icon } from '../components/Icon';
import { useThumbnail } from './useThumbnail';
import { manager } from '../documents';
import { useUi } from './store';
import { t } from '../i18n';
import './StartScreen.css';

/** Presets offered as cards (ids of `core/model/presets`). */
const CARDS = [
  { id: 'A4', icon: 'file-text' },
  { id: 'Carta', icon: 'file-text' },
  { id: 'Icono 24', icon: 'artboard-new' },
  { id: 'Instagram', icon: 'image' },
] as const;

/** Preset size in the units the user picked ("210 × 297 mm"). */
const sizeText = (preset: string, units: Units): string => {
  const p = findPreset(preset);
  if (!p) return '';
  const num = (pt: number) => formatLength(pt, units).replace(` ${units}`, '');
  return `${num(p.w)} × ${num(p.h)} ${units}`;
};

/** The preview saved in the document, or a plain file icon while it loads or when it has none. */
function RecentPreview({ path }: { path: string }) {
  const url = useThumbnail(path);
  return url ? <img className="vc-start__thumb" data-testid="start-thumb" src={url} alt="" /> : <Icon id="file" size={16} />;
}

/** Shown when no document is open (specs/10 · pantalla de inicio): new document from a preset, open, and the recent ones. */
export function StartScreen() {
  const units = usePreferences((st) => st.prefs.units);
  const setPrefs = usePreferences((st) => st.set);
  const [recent, setRecent] = useState<RecentFile[]>([]);
  useEffect(() => {
    let alive = true;
    void window.victoria.listRecentFiles().then((list) => alive && setRecent(list));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="vc-start" data-testid="start-screen">
      <div className="vc-start__inner">
        <h1 className="vc-start__title">{t('start.title')}</h1>
        <section>
          <div className="vc-start__row">
            <h2 className="vc-start__heading">{t('start.new')}</h2>
            <label className="vc-start__units">
              <span>{t('properties.units')}</span>
              <select data-testid="start-units" aria-label={t('properties.units')} value={units} onChange={(e) => {
                  setPrefs({ units: e.target.value as Units });
                  e.target.blur(); // do not keep the focus ring after picking
                }}>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="vc-start__cards">
            {CARDS.map((card) => (
              <button key={card.id} type="button" className="vc-start__card" data-testid={`start-new-${card.id}`} onClick={() => manager.newDocument(card.id)}>
                <Icon id={card.icon as 'new'} size={28} />
                <span className="vc-start__card-name">{t(`start.preset.${card.id}` as 'start.preset.A4')}</span>
                <span className="vc-start__card-size">{sizeText(card.id, units)}</span>
              </button>
            ))}
            <button type="button" className="vc-start__card" data-testid="start-new-custom" onClick={() => useUi.getState().openCustomDocumentDialog()}>
              <Icon id="document-setup" size={28} />
              <span className="vc-start__card-name">{t('start.custom')}</span>
              <span className="vc-start__card-size">{t('start.customHint')}</span>
            </button>
          </div>
        </section>
        <section>
          <div className="vc-start__row">
            <h2 className="vc-start__heading">{t('start.recent')}</h2>
            <button type="button" className="vc-start__open" data-testid="start-open" onClick={() => void manager.open()}>
              <Icon id="open" size={14} /> {t('start.open')}
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="vc-start__empty" data-testid="start-no-recent">{t('start.noRecent')}</p>
          ) : (
            <ul className="vc-start__recent" data-testid="start-recent">
              {recent.map((file) => (
                <li key={file.path}>
                  <button type="button" className="vc-start__file" data-testid="start-recent-item" title={file.path} onClick={() => void manager.openRecent(file.path)}>
                    <RecentPreview path={file.path} />
                    <span className="vc-start__file-text">
                      <span className="vc-start__file-name">{file.name}</span>
                      <span className="vc-start__file-path" data-testid="start-recent-path">{file.path}</span>
                    </span>
                    <span className="vc-start__file-date">{new Date(file.modified).toLocaleDateString('es')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

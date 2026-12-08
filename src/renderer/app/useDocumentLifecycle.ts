import { useEffect } from 'react';
import { manager } from '../documents';
import { t } from '../i18n';
import { getPreferences } from '../prefs/preferences';
import { askUser } from './dialogs';
import { useUi } from './store';

const AUTOSAVE_TICK_MS = 5000;
let started = false;

/** First document, recovery of unsaved work, periodic autosave and the flush on window close. */
async function start(): Promise<void> {
  const found = await manager.findRecoverable();
  if (found.length > 0) {
    const answer = await askUser({
      title: t('recovery.title'),
      message: t('recovery.message'),
      items: found.map((f) => t('recovery.item', { name: f.name, date: new Date(f.modified).toLocaleString('es') })),
      buttons: [
        { id: 'discard', label: t('dialog.discard') },
        { id: 'recover', label: t('dialog.recover'), variant: 'primary' },
      ],
    });
    for (const entry of found) {
      if (answer === 'recover') await manager.recover(entry.docId);
      else await manager.discardRecoverable(entry.docId);
    }
  }
  // Files the system asked to open at launch (double click on a .vict) win over the blank first document.
  for (const file of await window.victoria.takePendingOpen()) await manager.openOpened(file);
  if (manager.documents.length === 0 && !getPreferences().startScreen) manager.newDocument();
}

/** Document extensions a drop opens as a tab (the canvas leaves these to this handler and places only pictures). */
const DOCUMENT_DROP = /\.(vict|eps|epsf|ai)$/i;
const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');

/** Window-level drop: a document file dropped on the start screen, the tabs or any other panel opens as a tab. */
function onDragOver(event: DragEvent): void {
  if (hasFiles(event)) event.preventDefault(); // also keeps Chromium from navigating to the dropped file
}
function onDrop(event: DragEvent): void {
  if (!hasFiles(event)) return;
  event.preventDefault();
  for (const file of Array.from(event.dataTransfer?.files ?? [])) {
    const path = window.victoria.pathForFile(file);
    if (path && DOCUMENT_DROP.test(path)) void manager.openPath(path);
  }
}

export function useDocumentLifecycle(): void {
  useEffect(() => {
    if (!started) {
      started = true; // React StrictMode runs effects twice in development
      void start();
    }
    const timer = window.setInterval(() => void manager.tickAutosave(), AUTOSAVE_TICK_MS);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    const offExternal = window.victoria.onOpenExternal((file) => void manager.openOpened(file));
    const offClose = window.victoria.onBeforeClose(async () => {
      // End-to-end runs close the app with unsaved documents and nobody to answer.
      if (!useUi.getState().platform.testing && !(await manager.confirmExit())) return false;
      await manager.flushAutosaves();
      return true;
    });
    return () => {
      window.clearInterval(timer);
      offClose();
      offExternal();
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
}

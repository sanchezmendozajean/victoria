import {
  AutosavePolicy,
  createArtboard,
  createDocument,
  DocumentSession,
  ImageStore,
  peekVict,
  randomIds,
  documentFromDrawings,
  brokenLinks,
  hashesToEmbed,
  canEditSvgInPlace,
  svgGuard,
  writeDocumentSvg,
  imageNodes,
  sniffImage,
  importSvg,
  readEps,
  readVict,
  writeVict,
  type Document,
  type EpsWarning,
  type ImportedDrawing,
  type PdfPageImport,
  type SvgGate,
  type IdGenerator,
  type Selection,
  type Units,
} from '../../core';
import { getPreferences } from '../prefs/preferences';
import type { AutosaveEntry, DialogLabels, OpenedFile, SaveRequest, SaveResult } from '../../shared/ipc';

/** The slice of `window.victoria` the manager needs; tests pass a fake. */
export interface FilesPort {
  openFile(labels: DialogLabels): Promise<OpenedFile | null>;
  saveFile(request: SaveRequest): Promise<SaveResult | null>;
  autosaveWrite(docId: string, bytes: Uint8Array): Promise<void>;
  autosaveDiscard(docId: string): Promise<void>;
  autosaveList(): Promise<AutosaveEntry[]>;
  autosaveRead(docId: string): Promise<Uint8Array | null>;
  /** The file a linked image points at (null when it cannot be read). */
  readLinkedImage?(path: string): Promise<Uint8Array | null>;
  /** A document file by path (dropped on the window). */
  openPath?(path: string): Promise<OpenedFile | null>;
  /** A document of the recent list. */
  openRecent?(path: string): Promise<OpenedFile | null>;
  /** Shows a saved document in the system file manager. */
  showInFolder?(path: string): Promise<boolean>;
}

/** What the manager needs to read a PDF: pdf.js lives outside it (it is large, and needs a browser). */
export interface PdfReader {
  read(bytes: Uint8Array, ids: IdGenerator): Promise<{ pages: PdfPageImport[]; pageCount: number }>;
}

export type CloseChoice = 'save' | 'discard' | 'cancel';

/** Everything that talks to the user: dialogs live in the UI layer, not here. */
export interface Prompts {
  askSaveBeforeClose(name: string): Promise<CloseChoice>;
  /** Before the first save of an SVG document in a session: false cancels the save. */
  confirmSvgSave?(name: string): Promise<boolean>;
  reportError(message: string): Promise<void>;
}

/** User-visible default names (the core has no i18n). */
export interface Names {
  untitled(n: number): string;
  space(n: number): string;
  artboard(n: number): string;
  layer(n: number): string;
  openFailed(reason: string): string;
  /** Notice after opening an EPS: what was left out (already joined, e.g. "texto, imágenes"). */
  epsSkipped(items: string): string;
  epsItem(code: EpsWarning['code']): string;
  /** Notice after importing an SVG or PDF: what was left out (already joined). */
  importSkipped?(items: string): string;
  /** Same, for an SVG that could not be edited in its own file and opened as a copy. */
  svgOpenedAsCopy?(items: string): string;
  brokenLinks?(count: number): string;
  importItem?(code: string): string;
  /** Suggested file name of a copy ("Cartel copia"). */
  copyOf?(name: string): string;
  saveFailed: string;
  openLabels: DialogLabels;
  saveLabels: DialogLabels;
  /** Labels of the dialog that saves an SVG; defaults to `saveLabels`. */
  saveSvgLabels?: DialogLabels;
}

export interface ManagerDeps {
  /** A small PNG of the document to store inside the file (the start screen shows it). */
  thumbnail?(session: DocumentSession): Promise<Uint8Array | null>;
  /** Milliseconds between autosaves; defaults to the policy's own interval. */
  autosaveIntervalMs?(): number;
  files: FilesPort;
  prompts: Prompts;
  names: Names;
  appVersion: string;
  /** Tells the person why an SVG-mode document refused a command (what an SVG file cannot hold). */
  svgBlocked?(gate: SvgGate): void;
  /** Loads what writing the document as SVG needs (the fonts of its text, its images) before it is laid out. */
  prepareSvg?(session: DocumentSession): Promise<void>;
  /** Opens PDF files; without it a PDF cannot be opened. */
  pdf?: PdfReader;
  ids?: IdGenerator;
  /** ms clock; injectable for tests. */
  clock?: () => number;
}

export interface OpenDocument {
  /** Stable key of the tab and of its autosave file (not the document's own meta.id). */
  id: string;
  session: DocumentSession;
  /** Absolute path of its file (the .vict, or the .svg it edits), or null while the document has never been saved. */
  path: string | null;
  /** SVG documents: write the text as outlines instead of live text (set from Archivo, lasts for the session). */
  svgTextAsOutlines: boolean;
  /** SVG documents: the person already accepted that saving rewrites the file, in this session. */
  svgSaveConfirmed: boolean;
  /** 'svg' while the document edits an SVG in its own file (specs/02 · Modo SVG); Guardar then writes SVG. */
  format: 'vict' | 'svg';
  policy: AutosavePolicy;
  /** True while an autosave file exists for this document. */
  hasAutosave: boolean;
}

export interface Recoverable {
  docId: string;
  name: string;
  modified: number;
}

const lastSelections = new WeakMap<DocumentSession, Selection>();

/** The last non-empty selection of a document (Selección › Volver a seleccionar). */
export const lastSelectionOf = (session: DocumentSession): Selection | undefined => lastSelections.get(session);

const fileName = (file: string) => file.split(/[\\/]/).pop() ?? file;

export function displayName(doc: OpenDocument): string {
  return doc.path ? fileName(doc.path) : `${doc.session.document.meta.name}.vict`;
}

/**
 * Open documents, the active one, saving, closing and autosave. Framework-free so it can be tested
 * in Node; the React side subscribes through `subscribe`/`version`.
 */
export class DocumentManager {
  private docs_: OpenDocument[] = [];
  private activeId_: string | null = null;
  private version_ = 0;
  private readonly listeners = new Set<() => void>();
  private readonly ids: IdGenerator;
  private readonly clock: () => number;

  constructor(private readonly deps: ManagerDeps) {
    this.ids = deps.ids ?? randomIds;
    this.clock = deps.clock ?? (() => Date.now());
  }

  // ── State for the UI ──

  get documents(): readonly OpenDocument[] {
    return this.docs_;
  }
  get active(): OpenDocument | null {
    return this.docs_.find((d) => d.id === this.activeId_) ?? null;
  }
  get version(): number {
    return this.version_;
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getVersion = (): number => this.version_;

  private changed(): void {
    this.version_++;
    for (const listener of this.listeners) listener();
  }

  // ── Creating and opening ──

  private adopt(session: DocumentSession, path: string | null, autosaveId = this.ids(), hasAutosave = false, format: OpenDocument['format'] = 'vict'): OpenDocument {
    const doc: OpenDocument = {
      id: autosaveId,
      session,
      path,
      format,
      svgTextAsOutlines: false,
      svgSaveConfirmed: false,
      policy: new AutosavePolicy(session.revision, this.clock()),
      hasAutosave,
    };
    session.subscribe(() => {
      if (session.selection.ids.length > 0) lastSelections.set(session, session.selection);
      this.changed();
    });
    if (format === 'svg') session.setGuard(svgGuard((gate) => this.deps.svgBlocked?.(gate)));
    this.docs_ = [...this.docs_, doc];
    this.activeId_ = doc.id;
    this.changed();
    return doc;
  }

  private nextUntitled(): number {
    const used = new Set(this.docs_.map((d) => d.session.document.meta.name));
    let n = 1;
    while (used.has(this.deps.names.untitled(n))) n++;
    return n;
  }

  /**
   * A new document with one artboard of the given preset (A4 by default), or of a custom size in points; a custom
   * size also sets the units the document works in.
   */
  newDocument(preset?: string, custom?: { w: number; h: number; units: Units }): OpenDocument {
    const { names } = this.deps;
    const ids = this.ids;
    const document = createDocument({
      name: names.untitled(this.nextUntitled()),
      spaceName: names.space(1),
      artboardName: names.artboard(1),
      layerName: names.layer(1),
      ...(preset ? { preset } : {}),
      ids,
      now: new Date(this.clock()).toISOString(),
    });
    const board = document.spaces[0]?.artboards[0];
    if (custom && board) {
      board.w = custom.w;
      board.h = custom.h;
      delete board.preset;
      document.meta.units = custom.units;
    } else {
      document.meta.units = getPreferences().units;
    }
    return this.adopt(new DocumentSession(document, { ids }), null);
  }

  /** Opens the dialog, reads and validates. Already-open files are just activated. */
  async open(): Promise<OpenDocument | null> {
    const picked = await this.deps.files.openFile(this.deps.names.openLabels).catch((e: unknown) => this.fail(this.deps.names.openFailed(String(e))));
    return picked ? this.openPicked(picked) : null;
  }

  /** Opens a document from the recent list (the start screen). */
  async openRecent(file: string): Promise<OpenDocument | null> {
    const picked = await this.deps.files.openRecent?.(file).catch(() => null);
    if (!picked) return this.fail(this.deps.names.openFailed(file));
    return this.openPicked(picked);
  }

  /** Opens a file the system handed over (file association) or that was dropped on the window. */
  openOpened(picked: OpenedFile): Promise<OpenDocument | null> {
    return this.openPicked(picked);
  }

  /** Opens a document by path (a dropped file). */
  async openPath(file: string): Promise<OpenDocument | null> {
    const picked = await this.deps.files.openPath?.(file).catch(() => null);
    if (!picked) return this.fail(this.deps.names.openFailed(file));
    return this.openPicked(picked);
  }

  /** Shows the file of a document (the active one by default) in the file manager; nothing happens if it was never saved. */
  async showInFolder(id = this.activeId_): Promise<void> {
    const path = this.docs_.find((d) => d.id === id)?.path;
    if (path) await this.deps.files.showInFolder?.(path).catch(() => false);
  }

  private async openPicked(picked: { path: string; bytes: Uint8Array }): Promise<OpenDocument | null> {
    const existing = this.docs_.find((d) => d.path === picked.path);
    if (existing) {
      this.activate(existing.id);
      return existing;
    }
    try {
      if (/\.epsf?$/i.test(picked.path)) return await this.importEps(picked);
      if (/\.svg$/i.test(picked.path)) return await this.importSvgFile(picked);
      if (/\.(pdf|ai)$/i.test(picked.path)) return await this.importPdfFile(picked);
      const { document, images } = readVict(picked.bytes);
      await this.loadLinked(document, images);
      const opened = this.adopt(new DocumentSession(document, { ids: this.ids, images: new ImageStore(images) }), picked.path);
      await this.reportBrokenLinks(document, images);
      return opened;
    } catch (error) {
      await this.deps.prompts.reportError(this.deps.names.openFailed(error instanceof Error ? error.message : String(error)));
      return null;
    }
  }

  /**
   * Linked images are not inside the .vict: their files are read from disk now. A missing file leaves the
   * image without bytes (a broken link, drawn as a placeholder); a changed one shows its current pixels.
   */
  private async loadLinked(document: Document, images: Record<string, Uint8Array>): Promise<void> {
    const read = this.deps.files.readLinkedImage;
    if (!read) return;
    const tried = new Set<string>();
    for (const { node } of imageNodes(document)) {
      if (node.embedded || !node.linkedPath || images[node.resourceId] || tried.has(node.resourceId)) continue;
      tried.add(node.resourceId);
      const bytes = await read(node.linkedPath).catch(() => null);
      const info = bytes ? sniffImage(bytes) : null;
      if (!bytes || !info) continue;
      images[node.resourceId] = bytes;
      document.resources.images[node.resourceId] = { width: info.width, height: info.height, format: info.format };
    }
  }

  /** Linked images that could not be read are drawn as placeholders; say so once, when the document opens. */
  private async reportBrokenLinks(document: Document, images: Record<string, Uint8Array>): Promise<void> {
    const broken = brokenLinks(document, (hash) => !!images[hash]);
    if (broken.length > 0 && this.deps.names.brokenLinks) await this.deps.prompts.reportError(this.deps.names.brokenLinks(broken.length));
  }

  /** An EPS opens as a new, unsaved document; its artboard is the page size from the XMP when there is one, else the bounding box. */
  private async importEps(picked: { path: string; bytes: Uint8Array }): Promise<OpenDocument> {
    const { names } = this.deps;
    const result = readEps(picked.bytes, this.ids);
    const base = picked.path.split(/[\\/]/).pop() ?? picked.path;
    const document = createDocument({
      name: base.replace(/\.[^.]+$/, ''),
      spaceName: names.space(1),
      artboardName: names.artboard(1),
      layerName: names.layer(1),
      ids: this.ids,
      now: new Date(this.clock()).toISOString(),
    });
    const space = document.spaces[0];
    const board = space?.artboards[0];
    const layer = space?.layers[0];
    if (!space || !board || !layer) throw new Error('Invalid new document');
    board.w = result.width;
    board.h = result.height;
    delete board.preset;
    // An Illustrator file with several artboards keeps each one, at its place and with its name.
    const boards = result.artboards ?? [];
    if (boards.length > 0) {
      space.artboards = boards.map((b, i) => createArtboard(this.ids, { name: b.name || names.artboard(i + 1), x: b.x, y: b.y, w: b.width, h: b.height }));
    }
    layer.children = result.nodes as typeof layer.children;
    document.resources.gradients.push(...result.gradients);
    const opened = this.adopt(new DocumentSession(document, { ids: this.ids }), null);
    const skipped = [...new Set(result.warnings.map((w) => names.epsItem(w.code)))];
    if (skipped.length > 0) await this.deps.prompts.reportError(names.epsSkipped(skipped.join(', ')));
    return opened;
  }

  private baseName(file: string): string {
    return (file.split(/[\\/]/).pop() ?? file).replace(/\.[^.]+$/, '');
  }

  /** Imported drawings open as a new, unsaved document; what had to be left out is reported afterwards. */
  private async adoptDrawings(picked: { path: string }, drawings: ImportedDrawing[], warningCodes: string[], inPlace = false, notice?: (items: string) => string): Promise<OpenDocument> {
    const { names } = this.deps;
    const { document, images } = documentFromDrawings(
      drawings,
      { name: this.baseName(picked.path), space: names.space, artboard: names.artboard, layer: names.layer },
      this.ids,
      new Date(this.clock()).toISOString(),
    );
    const session = new DocumentSession(document, { ids: this.ids, images });
    const opened = inPlace ? this.adopt(session, picked.path, this.ids(), false, 'svg') : this.adopt(session, null);
    const skipped = [...new Set(warningCodes.map((code) => names.importItem?.(code) ?? code))];
    const say = notice ?? names.importSkipped;
    if (skipped.length > 0 && say) await this.deps.prompts.reportError(say(skipped.join(', ')));
    return opened;
  }

  /**
   * An SVG opens as a document with one artboard of the size of the drawing. When nothing had to be left out it is edited in
   * its own file (Guardar writes the SVG); otherwise it opens as a new, unsaved document and the file is not touched.
   */
  private async importSvgFile(picked: { path: string; bytes: Uint8Array }): Promise<OpenDocument> {
    const result = importSvg(picked.bytes, this.ids);
    return this.adoptDrawings(picked, [result], result.warnings.map((w) => w.code), canEditSvgInPlace(result), this.deps.names.svgOpenedAsCopy);
  }

  /** A PDF opens as a document with a Space for every page (up to the limit of the reader). */
  private async importPdfFile(picked: { path: string; bytes: Uint8Array }): Promise<OpenDocument> {
    if (!this.deps.pdf) throw new Error('PDF import is not available');
    const { pages, pageCount } = await this.deps.pdf.read(picked.bytes, this.ids);
    const codes: string[] = pages.flatMap((p) => p.warnings.map((w) => w.code));
    if (pageCount > pages.length) codes.push('pages');
    return this.adoptDrawings(picked, pages, codes);
  }

  private async fail(message: string): Promise<null> {
    await this.deps.prompts.reportError(message);
    return null;
  }

  activate(id: string): void {
    if (this.activeId_ === id || !this.docs_.some((d) => d.id === id)) return;
    this.activeId_ = id;
    this.changed();
  }

  // ── Saving ──

  async save(id = this.activeId_): Promise<boolean> {
    return this.write(id, false);
  }

  async saveAs(id = this.activeId_): Promise<boolean> {
    return this.write(id, true);
  }

  /** The .vict of a document: its images travel inside, but only the ones it still lists as resources. */
  private serialize(doc: OpenDocument, thumbnail?: Uint8Array | null): Uint8Array {
    const { document, images } = doc.session;
    return writeVict({ document, app: this.deps.appVersion, images: images.toRecord(hashesToEmbed(document)), ...(thumbnail ? { thumbnail } : {}) });
  }

  private async write(id: string | null, forceDialog: boolean): Promise<boolean> {
    const doc = this.docs_.find((d) => d.id === id);
    if (!doc) return false;
    const { files, names } = this.deps;
    // The first save over an SVG file in a session says what the rewrite loses; the person may decline.
    if (doc.format === 'svg' && !forceDialog && !doc.svgSaveConfirmed && this.deps.prompts.confirmSvgSave) {
      if (!(await this.deps.prompts.confirmSvgSave(displayName(doc)))) return false;
      doc.svgSaveConfirmed = true;
    }
    try {
      // The preview is decoration: a document that cannot be drawn is still saved.
      const thumbnail = await this.deps.thumbnail?.(doc.session).catch(() => null);
      const svg = doc.format === 'svg';
      const bytes = svg ? await this.serializeSvg(doc) : this.serialize(doc, thumbnail);
      const result = await files.saveFile({
        path: forceDialog ? null : doc.path,
        suggestedName: svg && !doc.path ? `${doc.session.document.meta.name}.svg` : displayName(doc),
        bytes,
        labels: svg ? (names.saveSvgLabels ?? names.saveLabels) : names.saveLabels,
        ...(svg ? { format: 'svg' as const } : {}),
      });
      if (!result) return false;
      doc.path = result.path;
      doc.session.markSaved(); // emits → UI refresh
      doc.policy.markSaved(doc.session.revision, this.clock());
      await this.dropAutosave(doc);
      this.changed();
      return true;
    } catch (error) {
      await this.deps.prompts.reportError(`${names.saveFailed} ${error instanceof Error ? error.message : ''}`.trim());
      return false;
    }
  }

  /** Archivo › Guardar el texto como contornos: whether this SVG document is written with its text converted to curves. */
  setSvgTextAsOutlines(value: boolean, id = this.activeId_): void {
    const doc = this.docs_.find((d) => d.id === id);
    if (!doc || doc.format !== 'svg' || doc.svgTextAsOutlines === value) return;
    doc.svgTextAsOutlines = value;
    this.changed();
  }

  /** The SVG that replaces the file of an SVG document. */
  private async serializeSvg(doc: OpenDocument): Promise<Uint8Array> {
    await this.deps.prepareSvg?.(doc.session);
    return new TextEncoder().encode(writeDocumentSvg(doc.session.document, doc.session.images, { textAsOutlines: doc.svgTextAsOutlines }).svg);
  }

  /**
   * Archivo › Guardar como documento Victoria…: writes the full .vict and turns the document into one, with every feature
   * unlocked. The SVG it came from is left as it was. For a document that is already a .vict it is just Guardar como.
   */
  async saveAsVict(id = this.activeId_): Promise<boolean> {
    const doc = this.docs_.find((d) => d.id === id);
    if (!doc) return false;
    if (doc.format === 'vict') return this.saveAs(id);
    const { files, names } = this.deps;
    try {
      const result = await files.saveFile({ path: null, suggestedName: `${doc.session.document.meta.name}.vict`, bytes: this.serialize(doc), labels: names.saveLabels });
      if (!result) return false;
      doc.path = result.path;
      doc.format = 'vict';
      doc.session.setGuard(null);
      doc.session.markSaved();
      doc.policy.markSaved(doc.session.revision, this.clock());
      await this.dropAutosave(doc);
      this.changed();
      return true;
    } catch (error) {
      await this.deps.prompts.reportError(`${names.saveFailed} ${error instanceof Error ? error.message : ''}`.trim());
      return false;
    }
  }

  /** Archivo › Guardar una copia…: writes the document to another file and leaves this one exactly as it was (path, unsaved changes, autosave). */
  async saveCopy(id = this.activeId_): Promise<boolean> {
    const doc = this.docs_.find((d) => d.id === id);
    if (!doc) return false;
    const { files, names } = this.deps;
    try {
      const name = doc.session.document.meta.name;
      const result = await files.saveFile({
        path: null,
        suggestedName: `${names.copyOf ? names.copyOf(name) : `${name} copy`}.vict`,
        bytes: this.serialize(doc),
        labels: names.saveLabels,
      });
      return result !== null;
    } catch (error) {
      await this.deps.prompts.reportError(`${names.saveFailed} ${error instanceof Error ? error.message : ''}`.trim());
      return false;
    }
  }

  // ── Closing ──

  /** Returns false when the user cancels. The last document is replaced by a fresh one. */
  async close(id = this.activeId_): Promise<boolean> {
    const doc = this.docs_.find((d) => d.id === id);
    if (!doc) return false;
    if (doc.session.dirty) {
      const choice = await this.deps.prompts.askSaveBeforeClose(displayName(doc));
      if (choice === 'cancel') return false;
      if (choice === 'save' && !(await this.save(doc.id))) return false;
    }
    await this.dropAutosave(doc);
    const index = this.docs_.findIndex((d) => d.id === doc.id);
    this.docs_ = this.docs_.filter((d) => d.id !== doc.id);
    if (this.activeId_ === doc.id) this.activeId_ = (this.docs_[Math.min(index, this.docs_.length - 1)] ?? null)?.id ?? null;
    // Closing the last document leaves the start screen, not an empty page.
    this.changed();
    return true;
  }

  /**
   * The window is closing: asks about every document with unsaved changes (showing it first).
   * Returns false when the user cancels, so the app stays open.
   */
  async confirmExit(): Promise<boolean> {
    const discarded: OpenDocument[] = [];
    for (const doc of [...this.docs_]) {
      if (!doc.session.dirty) continue;
      this.activate(doc.id);
      const choice = await this.deps.prompts.askSaveBeforeClose(displayName(doc));
      if (choice === 'cancel') return false;
      if (choice === 'save' && !(await this.save(doc.id))) return false;
      if (choice === 'discard') discarded.push(doc);
    }
    // Only now is the exit certain: discarded work leaves no autosave, and the final flush skips it.
    for (const doc of discarded) await this.dropAutosave(doc);
    this.docs_ = this.docs_.filter((d) => !discarded.includes(d));
    return true;
  }

  // ── Autosave and recovery ──

  private async dropAutosave(doc: OpenDocument): Promise<void> {
    if (!doc.hasAutosave) return;
    await this.deps.files.autosaveDiscard(doc.id).catch(() => undefined);
    doc.hasAutosave = false;
  }

  private async writeAutosave(doc: OpenDocument): Promise<void> {
    const bytes = this.serialize(doc);
    await this.deps.files.autosaveWrite(doc.id, bytes);
    doc.hasAutosave = true;
    doc.policy.markSaved(doc.session.revision, this.clock());
  }

  /** Called every few seconds: autosaves changed documents every 60 s and removes stale files. */
  async tickAutosave(): Promise<void> {
    for (const doc of this.docs_) {
      try {
        if (!doc.session.dirty) await this.dropAutosave(doc);
        else if (doc.policy.shouldSave(doc.session.revision, this.clock(), this.deps.autosaveIntervalMs?.())) await this.writeAutosave(doc);
      } catch {
        // A failed autosave is retried on the next tick; it must never interrupt the user.
      }
    }
  }

  /** Window is closing: unsaved work goes to the autosave folder now, clean documents leave no trace. */
  async flushAutosaves(): Promise<void> {
    await Promise.all(
      this.docs_.map(async (doc) => {
        try {
          if (doc.session.dirty) await this.writeAutosave(doc);
          else await this.dropAutosave(doc);
        } catch {
          // Nothing more can be done while closing.
        }
      }),
    );
  }

  /** Autosave files left by a previous session. Unreadable ones are removed. */
  async findRecoverable(): Promise<Recoverable[]> {
    const { files } = this.deps;
    const found: Recoverable[] = [];
    for (const entry of await files.autosaveList().catch(() => [] as AutosaveEntry[])) {
      const bytes = await files.autosaveRead(entry.docId).catch(() => null);
      const info = bytes ? peekVict(bytes) : null;
      if (info) found.push({ docId: entry.docId, name: info.name, modified: entry.modified });
      else await files.autosaveDiscard(entry.docId).catch(() => undefined);
    }
    return found;
  }

  /** Opens a recovered document as unsaved (it keeps its autosave file until saved or discarded). */
  async recover(docId: string): Promise<OpenDocument | null> {
    const bytes = await this.deps.files.autosaveRead(docId).catch(() => null);
    if (!bytes) return null;
    try {
      const { document, images } = readVict(bytes);
      await this.loadLinked(document, images);
      const session = new DocumentSession(document, { ids: this.ids, images: new ImageStore(images) });
      session.markUnsaved();
      return this.adopt(session, null, docId, true);
    } catch {
      await this.deps.files.autosaveDiscard(docId).catch(() => undefined);
      return null;
    }
  }

  async discardRecoverable(docId: string): Promise<void> {
    await this.deps.files.autosaveDiscard(docId).catch(() => undefined);
  }
}

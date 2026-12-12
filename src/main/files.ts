import { app, dialog, shell, type BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AutosaveEntry, DialogLabels, ExportFile, ExportSaveRequest, ExportWriteResult, OpenedFile, RecentFile, SaveRequest, SaveResult } from '../shared/ipc';
import { unzipSync } from 'fflate';
import { isDocumentPath } from './launchArgs';
import { existingDir, loadLastDir, saveLastDir } from './lastDir';
import { pushRecent, sanitizeRecent } from './recentList';

const EXTENSION = 'vict';
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;

/** Paths the user picked in a native dialog; the renderer may only save to these without asking again. */
const granted = new Set<string>();

// ── Recent documents ──

const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

async function readRecent(): Promise<string[]> {
  try {
    return sanitizeRecent(JSON.parse(await readFile(recentFile(), 'utf8')));
  } catch {
    return [];
  }
}

/** Remembers a document the user opened or saved, so the start screen can offer it again. */
async function rememberRecent(file: string): Promise<void> {
  if (path.extname(file).toLowerCase() !== '.vict') return;
  try {
    await writeFileAtomic(recentFile(), new TextEncoder().encode(JSON.stringify(pushRecent(await readRecent(), file))));
  } catch {
    // The list is a convenience: failing to store it must not fail the open or the save.
  }
}

/** The recent documents that still exist, newest first. */
export async function listRecent(): Promise<RecentFile[]> {
  const out: RecentFile[] = [];
  for (const file of await readRecent()) {
    try {
      const info = await stat(file);
      if (info.isFile()) out.push({ path: file, name: path.basename(file, path.extname(file)), modified: info.mtimeMs });
    } catch {
      // Moved or deleted since: not offered.
    }
  }
  return out;
}

// ── Last folder: every file dialog opens where the previous one ended, also after restarting ──

const lastDirFile = () => path.join(app.getPath('userData'), 'last-folder.json');
/** undefined = not read from disk yet. */
let lastDir: string | null | undefined;

/** Where a file dialog should start: the last folder used, or `fallback` when there is none or it no longer exists. */
async function startDir(fallback: string): Promise<string> {
  if (lastDir === undefined) lastDir = await loadLastDir(lastDirFile());
  return existingDir(lastDir, fallback);
}

/** Remembers the folder of a file or folder the user just picked or saved. */
async function rememberDir(dir: string): Promise<void> {
  if (!path.isAbsolute(dir) || dir === lastDir) return;
  lastDir = dir;
  await saveLastDir(lastDirFile(), dir);
}

const THUMBNAIL_ENTRY = 'thumbnail.png';

/** The preview picture saved inside a recent document (null when it has none, or the path is not on the list). */
export async function recentThumbnail(file: unknown): Promise<Uint8Array | null> {
  if (typeof file !== 'string' || !(await readRecent()).includes(file)) return null;
  try {
    if ((await stat(file)).size > MAX_FILE_BYTES) return null;
    // Only the preview is inflated; the rest of the archive is skipped.
    const entries = unzipSync(new Uint8Array(await readFile(file)), { filter: (entry) => entry.name === THUMBNAIL_ENTRY });
    return entries[THUMBNAIL_ENTRY] ?? null;
  } catch {
    return null;
  }
}

/** Opens a document from the recent list; any other path is refused (the renderer cannot read arbitrary files). */
export async function openRecent(file: unknown): Promise<OpenedFile | null> {
  if (typeof file !== 'string' || !(await readRecent()).includes(file)) return null;
  try {
    if ((await stat(file)).size > MAX_FILE_BYTES) return null;
    const bytes = new Uint8Array(await readFile(file));
    granted.add(file);
    await rememberRecent(file);
    await rememberDir(path.dirname(file));
    return { path: file, bytes };
  } catch {
    return null;
  }
}

/** Temp file + rename, so a crash never leaves a half-written document (specs/02). */
export async function writeFileAtomic(target: string, bytes: Uint8Array): Promise<void> {
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, bytes);
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

function isLabels(v: unknown): v is DialogLabels {
  if (typeof v !== 'object' || v === null) return false;
  const labels = v as Partial<DialogLabels>;
  return typeof labels.title === 'string' && typeof labels.filterName === 'string';
}

const withExtension = (file: string, ext: string = EXTENSION) => (path.extname(file).toLowerCase() === `.${ext}` ? file : `${file}.${ext}`);

export async function openFile(win: BrowserWindow, labels: unknown): Promise<OpenedFile | null> {
  if (!isLabels(labels)) throw new Error('Invalid dialog labels');
  const result = await dialog.showOpenDialog(win, {
    title: labels.title,
    defaultPath: await startDir(app.getPath('documents')),
    properties: ['openFile'],
    filters: [{ name: labels.filterName, extensions: [EXTENSION] }, ...(labels.importFilterName ? [{ name: labels.importFilterName, extensions: ['eps', 'epsf', 'svg', 'pdf', 'ai'] }] : [])],
  });
  const file = result.filePaths[0];
  if (result.canceled || !file) return null;
  if ((await stat(file)).size > MAX_FILE_BYTES) throw new Error('File too large');
  granted.add(file);
  await rememberRecent(file);
  await rememberDir(path.dirname(file));
  return { path: file, bytes: new Uint8Array(await readFile(file)) };
}

/** Opens a document named by the system (file association, command line) or dropped on the window. Anything else is refused. */
export async function openByPath(file: unknown): Promise<OpenedFile | null> {
  if (typeof file !== 'string' || !isDocumentPath(file)) return null;
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
    const bytes = new Uint8Array(await readFile(file));
    granted.add(file);
    await rememberRecent(file);
    await rememberDir(path.dirname(file));
    return { path: file, bytes };
  } catch {
    return null;
  }
}

const IMAGE_EXTENSIONS =['png', 'jpg', 'jpeg', 'webp', 'svg', 'pdf'];
const MAX_IMAGE_BYTES = 512 * 1024 * 1024;

/** Several images at once; paths are not granted for saving (they are only read). */
export async function openImages(win: BrowserWindow, labels: unknown): Promise<OpenedFile[]> {
  if (!isLabels(labels)) throw new Error('Invalid dialog labels');
  const result = await dialog.showOpenDialog(win, {
    title: labels.title,
    defaultPath: await startDir(app.getPath('pictures')),
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: labels.filterName, extensions: IMAGE_EXTENSIONS }],
  });
  if (result.canceled) return [];
  if (result.filePaths[0]) await rememberDir(path.dirname(result.filePaths[0]));
  const opened: OpenedFile[] = [];
  for (const file of result.filePaths) {
    if ((await stat(file)).size > MAX_IMAGE_BYTES) continue;
    opened.push({ path: file, bytes: new Uint8Array(await readFile(file)) });
  }
  return opened;
}

const LINKED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/**
 * The file a linked image points at. A document can name any path, so only absolute paths of
 * picture files of a sane size are read; the renderer still checks that the bytes are a picture.
 */
export async function readLinkedImage(file: unknown): Promise<Uint8Array | null> {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !LINKED_EXTENSIONS.has(path.extname(file).toLowerCase())) return null;
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_IMAGE_BYTES) return null;
    return new Uint8Array(await readFile(file));
  } catch {
    return null;
  }
}

export async function saveFile(win: BrowserWindow, request: SaveRequest): Promise<SaveResult | null> {
  if (!request || !isLabels(request.labels) || typeof request.suggestedName !== 'string' || !(request.bytes instanceof Uint8Array)) {
    throw new Error('Invalid save request');
  }
  if (request.format !== undefined && request.format !== 'vict' && request.format !== 'svg') throw new Error('Invalid save request');
  const ext = request.format ?? EXTENSION;
  let target = request.path !== null && granted.has(request.path) ? request.path : null;
  if (!target) {
    const safeName = path.basename(request.suggestedName) || `Documento.${ext}`;
    // A document that already has a file starts in its own folder; a new one in the last folder used.
    const own = request.path && path.isAbsolute(request.path) ? await existingDir(path.dirname(request.path), '') : '';
    const result = await dialog.showSaveDialog(win, {
      title: request.labels.title,
      defaultPath: path.join(own || (await startDir(app.getPath('documents'))), withExtension(safeName, ext)),
      filters: [{ name: request.labels.filterName, extensions: [ext] }],
    });
    if (result.canceled || !result.filePath) return null;
    target = withExtension(result.filePath, ext);
    granted.add(target);
  }
  await writeFileAtomic(target, request.bytes);
  await rememberRecent(target);
  await rememberDir(path.dirname(target));
  return { path: target };
}

// ── Export ──

/** Folders the user picked for exporting; the renderer may only write into these. */
const exportFolders = new Set<string>();
const EXTENSION_NAME = /^[a-z0-9]{1,8}$/;
const FORBIDDEN_IN_NAMES = '<>:"/\\|?*';
/** A plain file name: no folders, no hidden files, nothing the file system treats specially. */
const isPlainName = (name: unknown): name is string =>
  typeof name === 'string' &&
  name.length > 0 &&
  name.length <= 255 &&
  name === path.basename(name) &&
  !name.startsWith('.') &&
  ![...name].some((ch) => FORBIDDEN_IN_NAMES.includes(ch) || ch.charCodeAt(0) < 32);


export async function exportSave(win: BrowserWindow, request: ExportSaveRequest): Promise<SaveResult | null> {
  if (!request || typeof request.title !== "string" || typeof request.filterName !== "string" || !EXTENSION_NAME.test(request.extension) || !(request.bytes instanceof Uint8Array)) {
    throw new Error("Invalid export request");
  }
  const safeName = path.basename(String(request.suggestedName)) || `Sin título.${request.extension}`;
  const result = await dialog.showSaveDialog(win, {
    title: request.title,
    defaultPath: path.join(await startDir(app.getPath("documents")), safeName),
    filters: [{ name: request.filterName, extensions: [request.extension] }],
  });
  if (result.canceled || !result.filePath) return null;
  const target = path.extname(result.filePath).toLowerCase() === `.${request.extension}` ? result.filePath : `${result.filePath}.${request.extension}`;
  await rememberDir(path.dirname(target));
  await writeFileAtomic(target, request.bytes);
  return { path: target };
}

/** Asks where to save the PDF of a print job; null when the user cancels. */
export async function printPdfPath(win: BrowserWindow, title: string, suggestedName: string): Promise<string | null> {
  const safeName = path.basename(suggestedName).replace(/.pdf$/i, '') || 'Sin título';
  const result = await dialog.showSaveDialog(win, { title, defaultPath: path.join(await startDir(app.getPath('documents')), `${safeName}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (result.canceled || !result.filePath) return null;
  const target = path.extname(result.filePath).toLowerCase() === '.pdf' ? result.filePath : `${result.filePath}.pdf`;
  await rememberDir(path.dirname(target));
  return target;
}

export async function exportChooseFolder(win: BrowserWindow, title: unknown): Promise<string | null> {
  if (typeof title !== "string") throw new Error("Invalid dialog title");
  const result = await dialog.showOpenDialog(win, { title, defaultPath: await startDir(app.getPath("documents")), properties: ["openDirectory", "createDirectory"] });
  const folder = result.filePaths[0];
  if (result.canceled || !folder) return null;
  exportFolders.add(folder);
  await rememberDir(folder);
  return folder;
}

export async function exportExisting(folder: unknown, names: unknown): Promise<string[]> {
  if (typeof folder !== "string" || !exportFolders.has(folder)) throw new Error("Folder not chosen by the user");
  if (!Array.isArray(names)) throw new Error("Invalid export names");
  const found: string[] = [];
  for (const name of names) {
    if (!isPlainName(name)) continue;
    if (await stat(path.join(folder, name)).then((s) => s.isFile(), () => false)) found.push(name);
  }
  return found;
}

export async function exportWrite(folder: unknown, files: unknown): Promise<ExportWriteResult> {
  if (typeof folder !== "string" || !exportFolders.has(folder)) throw new Error("Folder not chosen by the user");
  if (!Array.isArray(files)) throw new Error("Invalid export files");
  const out: ExportWriteResult = { written: [], failed: [] };
  for (const file of files as ExportFile[]) {
    if (!file || !isPlainName(file.name) || !(file.bytes instanceof Uint8Array)) {
      out.failed.push({ name: String(file?.name), reason: "invalid name" });
      continue;
    }
    try {
      const target = path.join(folder, file.name);
      await writeFileAtomic(target, file.bytes);
      out.written.push(target);
    } catch (error) {
      out.failed.push({ name: file.name, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return out;
}

/** Shows a document in the system file manager with the file selected. Only an existing absolute path is accepted. */
export async function showInFolder(file: unknown): Promise<boolean> {
  if (typeof file !== 'string' || !path.isAbsolute(file)) return false;
  if (!(await stat(file).then((s) => s.isFile(), () => false))) return false;
  shell.showItemInFolder(file);
  return true;
}

export async function exportOpenFolder(folder: unknown): Promise<void> {
  if (typeof folder !== "string" || !exportFolders.has(folder)) throw new Error("Folder not chosen by the user");
  await shell.openPath(folder);
}

// ── Autosave: <userData>/autosave/<docId>.vict ──

const autosaveDir = () => path.join(app.getPath('userData'), 'autosave');

function autosavePath(docId: unknown): string {
  if (typeof docId !== 'string' || !DOC_ID.test(docId)) throw new Error('Invalid document id');
  return path.join(autosaveDir(), `${docId}.${EXTENSION}`);
}

export async function autosaveWrite(docId: unknown, bytes: unknown): Promise<void> {
  if (!(bytes instanceof Uint8Array)) throw new Error('Invalid autosave data');
  const target = autosavePath(docId);
  await mkdir(autosaveDir(), { recursive: true });
  await writeFileAtomic(target, bytes);
}

export async function autosaveDiscard(docId: unknown): Promise<void> {
  await unlink(autosavePath(docId)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

export async function autosaveList(): Promise<AutosaveEntry[]> {
  const entries = await readdir(autosaveDir()).catch(() => [] as string[]);
  const out: AutosaveEntry[] = [];
  for (const name of entries) {
    const docId = path.basename(name, `.${EXTENSION}`);
    if (!name.endsWith(`.${EXTENSION}`) || !DOC_ID.test(docId)) continue;
    const info = await stat(path.join(autosaveDir(), name)).catch(() => null);
    if (info) out.push({ docId, modified: info.mtimeMs });
  }
  return out.sort((a, b) => b.modified - a.modified);
}

export async function autosaveRead(docId: unknown): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(autosavePath(docId)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

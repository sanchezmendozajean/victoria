import { app, BrowserWindow, screen, session } from 'electron';
import path from 'node:path';
import { autoUpdater } from 'electron-updater';
import type { OpenedFile, OverlayColors, PlatformInfo, WindowChrome } from '../shared/ipc';
import { IPC } from '../shared/ipc';
import { openByPath } from './files';
import { documentArgs } from './launchArgs';
import { broadcastWindowState, registerIpc } from './ipc';
import { installApplicationMenu } from './menu';
import { getPlatform } from './platform';
import { createUpdater, updateSupport, type UpdaterBackend } from './updater';

app.setName('Victoria');
// Tests run beside a real session: a separate userData also gives them their own single-instance lock.
if (!app.isPackaged && process.env.VICTORIA_USER_DATA) app.setPath('userData', process.env.VICTORIA_USER_DATA);
const platform = getPlatform();

// Wayland when available, X11 otherwise (specs/01 · Multiplataforma).
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform-hint', 'auto');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
// Dark tokens (--bg-app, --icon); the renderer re-sends the real values for the active theme on mount.
const INITIAL_COLORS: OverlayColors = { background: '#1E1F22', symbol: '#C9CBCE' };
// Until Preferences exist (Phase 12), Linux users opt in to the OS title bar with this variable.
// VICTORIA_CHROME forces a style in dev/tests so every layout can be checked on any OS.
function resolveChrome(): WindowChrome {
  const forced = process.env.VICTORIA_CHROME;
  if (!app.isPackaged && (forced === 'custom' || forced === 'system' || forced === 'native-overlay')) return forced;
  if (process.platform !== 'win32' && process.env.VICTORIA_SYSTEM_TITLEBAR === '1') return 'system';
  return platform.windowChrome;
}
const chrome = resolveChrome();

let mainWindow: BrowserWindow | null = null;

// Automatic updates (specs/01 · Actualizaciones). electron-updater is only loaded when this copy can update itself.
const unsupportedUpdates = updateSupport({ platform: process.platform, packaged: app.isPackaged, env: process.env });
const updater = createUpdater({
  backend: unsupportedUpdates ? null : (autoUpdater as unknown as UpdaterBackend),
  unsupported: unsupportedUpdates,
  onState: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.updateState, state);
  },
});

/** Window and taskbar icon: the multi-size .ico on Windows, the .png elsewhere. Packaged: extraResources; dev: build/. */
function appIconPath(): string {
  const file = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  return app.isPackaged ? path.join(process.resourcesPath, file) : path.join(app.getAppPath(), 'build', file);
}

function createWindow(): BrowserWindow {
  const work = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1440, work.width),
    height: Math.min(900, work.height),
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Victoria',
    icon: appIconPath(),
    backgroundColor: INITIAL_COLORS.background,
    ...platform.frameOptions(chrome, INITIAL_COLORS),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Closing waits for the renderer to flush its autosaves ("nunca perder trabajo"), with a safety timeout.
  let closeApproved = false;
  let closeRequested = false;
  let closeTimer: NodeJS.Timeout | undefined;
  const approveClose = () => {
    closeApproved = true;
    if (!win.isDestroyed()) win.close();
  };
  win.on('close', (event) => {
    if (closeApproved || win.webContents.isLoading() || win.webContents.isCrashed()) return;
    event.preventDefault();
    if (closeRequested) return;
    closeRequested = true;
    win.webContents.send(IPC.beforeClose);
    closeTimer = setTimeout(approveClose, 4000);
  });
  win.webContents.ipc.on(IPC.closeAck, () => clearTimeout(closeTimer));
  win.webContents.ipc.on(IPC.closeReady, approveClose);
  win.webContents.ipc.on(IPC.closeCancel, () => {
    clearTimeout(closeTimer);
    closeRequested = false;
    updater.cancelInstall(); // the person kept the window open: the update waits for the next close
  });
  const notify = () => broadcastWindowState(win);
  // F12 / Ctrl+Shift+I / Ctrl+Alt+I toggle the developer tools (the app has no native menu to carry the accelerator).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const chord = input.control && (input.shift || input.alt) && input.key.toLowerCase() === 'i';
    if (input.key === 'F12' || chord) {
      event.preventDefault();
      win.webContents.toggleDevTools();
    }
  });
  win.on('maximize', notify);
  win.on('unmaximize', notify);
  win.on('enter-full-screen', notify);
  win.on('leave-full-screen', notify);
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    updater.windowClosed(); // installs and relaunches when the person asked to restart for an update
  });

  if (DEV_URL) {
    void win.loadURL(DEV_URL);
    if (process.env.VICTORIA_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'detach' });
  } else {
    void win.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
  return win;
}

function hardenSession(): void {
  // No web permissions are needed by the app.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (!DEV_URL || !url.startsWith(DEV_URL)) event.preventDefault();
    });
  });
}

// Documents the system asks to open (double click on a .vict). Until the renderer listens they wait here.
let pendingOpen: string[] = documentArgs(process.argv.slice(1), process.cwd());
let rendererListening = false;

async function takePendingOpen(): Promise<OpenedFile[]> {
  rendererListening = true;
  const wanted = pendingOpen;
  pendingOpen = [];
  return (await Promise.all(wanted.map((file) => openByPath(file)))).filter((f): f is OpenedFile => f !== null);
}

async function deliverOpen(list: string[]): Promise<void> {
  if (!rendererListening) {
    pendingOpen = [...pendingOpen, ...list.filter((f) => !pendingOpen.includes(f))];
    return;
  }
  for (const file of list) {
    const opened = await openByPath(file);
    if (opened && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.externalOpen, opened);
  }
}

// macOS passes the file through this event instead of the command line.
app.on('open-file', (event, file) => {
  event.preventDefault();
  void deliverOpen(documentArgs([file], process.cwd()));
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    void deliverOpen(documentArgs(argv.slice(1), workingDirectory));
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    hardenSession();
    installApplicationMenu();
    platform.registerFileAssociation();

    const info: PlatformInfo = {
      os: process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux',
      chrome: chrome === 'native-overlay' && process.platform !== 'win32' ? 'custom' : chrome,
      ...(process.env.XDG_CURRENT_DESKTOP ? { desktop: process.env.XDG_CURRENT_DESKTOP } : {}),
      testing: !app.isPackaged && !!process.env.VICTORIA_USER_DATA,
    };
    registerIpc({ platform, info, updater, getWindow: () => mainWindow, takePendingOpen });
    mainWindow = createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

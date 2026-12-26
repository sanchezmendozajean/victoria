import { execFile } from 'node:child_process';
import path from 'node:path';
import { scanFontDirectories } from '../fonts';
import type { Platform } from './types';
import { listSystemPrinters } from './common';
import { printJob } from '../print';

export const win32: Platform = {
  windowChrome: 'native-overlay',

  // C:\Windows\Fonts and the per-user folder (%LOCALAPPDATA%\Microsoft\Windows\Fonts).
  listFonts: () =>
    scanFontDirectories([path.join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts'), path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'Windows', 'Fonts')]),

  listPrinters: listSystemPrinters,

  // The driver's own "Printing Preferences" window.
  openPrinterPreferences: (printer) =>
    new Promise((resolve, reject) => {
      execFile('rundll32', ['printui.dll,PrintUIEntry', '/e', '/n', printer], (error) => (error ? reject(error) : resolve()));
    }),

  // The pages become the same PDF as "Exportar" and SumatraPDF sends it to the printer (webContents.print draws a light
  // line where two shapes touch).
  print: (job) =>
    printJob(job, {
      printPdf: async (file, o) => {
        // CommonJS module: depending on the loader its exports are named or under `default`.
        const mod = await import('pdf-to-printer');
        const print = mod.print ?? (mod as unknown as { default?: Pick<typeof mod, 'print'> }).default?.print;
        if (typeof print !== 'function') throw new Error('pdf-to-printer could not be loaded');
        await print(file, { ...(o.printer ? { printer: o.printer } : {}), copies: o.copies, monochrome: !o.color, scale: 'shrink' });
      },
    }),

  // The NSIS installer registers .vict (electron-builder fileAssociations); nothing to do at runtime.
  registerFileAssociation: () => undefined,

  frameOptions(chrome, colors) {
    if (chrome === 'system') return { frame: true };
    if (chrome === 'custom') return { frame: false };
    return {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: colors.background, symbolColor: colors.symbol, height: 31 },
    };
  },

  applyOverlayColors(win, colors) {
    win.setTitleBarOverlay({ color: colors.background, symbolColor: colors.symbol, height: 31 });
  },
};

import path from 'node:path';

/** Documents Victoria can open from the command line, a file association or a drop. */
export const DOCUMENT_EXTENSIONS = ['.vict', '.eps', '.epsf', '.svg', '.pdf', '.ai'];

export const isDocumentPath = (file: string): boolean => path.isAbsolute(file) && DOCUMENT_EXTENSIONS.includes(path.extname(file).toLowerCase());

/** The document files named in a process command line (the OS passes them when a file is opened with Victoria). */
export function documentArgs(argv: readonly string[], cwd: string): string[] {
  const out: string[] = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith('--')) continue;
    const file = path.resolve(cwd, arg);
    if (isDocumentPath(file) && !out.includes(file)) out.push(file);
  }
  return out;
}

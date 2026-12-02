import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../i18n';
import { Icon, type IconId } from './Icon';
import { tip } from './Tooltip';

const CONTROLS = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';

/**
 * The first control a person would type in or change: the first enabled, visible field of the dialog body, in document order.
 * The header (close button) and the footer buttons are not "the first control": a dialog with only buttons has none.
 */
export function firstDialogControl(dialog: Element): HTMLElement | null {
  for (const element of dialog.querySelectorAll<HTMLElement>(CONTROLS)) {
    if (element.closest('.vc-dialog__header, .vc-dialog__buttons') || element.tabIndex < 0 || element.getClientRects().length === 0) continue;
    return element;
  }
  return null;
}

/** Header bar shared by every dialog (same look as Imprimir): icon, title and an optional close button. */
export function DialogTitle({ icon, children, onClose }: { icon: IconId; children: ReactNode; onClose?: () => void }) {
  const header = useRef<HTMLElement>(null);
  // Every dialog opens with its first control focused, ready to type (specs/10 · Diálogo). A popover (the colour picker) is not
  // a form to fill in: it keeps the focus where it was. A dialog that already focused something itself (autoFocus) is left alone.
  useEffect(() => {
    const dialog = header.current?.closest('.vc-dialog');
    if (!dialog || dialog.classList.contains('vc-popover')) return;
    if (document.activeElement && document.activeElement !== document.body && dialog.contains(document.activeElement)) return;
    firstDialogControl(dialog)?.focus();
  }, []);
  return (
    <header ref={header} className="vc-dialog__header">
      <Icon id={icon} size={16} />
      <h2 className="vc-dialog__title">{children}</h2>
      <span className="vc-dialog__spacer" />
      {onClose && (
        <button type="button" className="vc-dialog__close" data-testid="dialog-close" {...tip(t('dialog.close'))} onClick={onClose}>
          <Icon id="close" size={14} />
        </button>
      )}
    </header>
  );
}

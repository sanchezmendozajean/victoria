import { colorToHex, hexToColor, type Color } from '../../core';
import { useUi } from '../app/store';
import './controls.css';

const BLACK: Color = { model: 'rgb', values: [0, 0, 0] };

/**
 * A colour field: a chip that opens the app's own colour picker (the same one as for fill and stroke), never the browser's.
 * `value` and `onChange` are `#rrggbb` text; the picker reports every change live and the original value on cancel.
 */
export function ColorField({ value, onChange, label, testId, disabled }: { value: string; onChange(hex: string): void; label: string; testId?: string; disabled?: boolean }) {
  const open = useUi((s) => s.openColorPickerFor);
  return (
    <button
      type="button"
      className="vc-colorfield"
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      style={{ background: value }}
      onClick={(event) => open(event.currentTarget, hexToColor(value) ?? BLACK, (color) => onChange(colorToHex(color)))}
    />
  );
}

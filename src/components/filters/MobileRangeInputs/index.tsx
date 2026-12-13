import { useId } from 'react';

// ─── Mobile range inputs — better on touch than a popover of two fields ────────

/** A range rule's From and To inputs in the mobile sheet; each edits one bound. The held range is
 *  each input's placeholder and never limits what can be entered. */
export function MobileRangeInputs({
  label,
  min,
  max,
  heldRange,
  onMinChange,
  onMaxChange,
}: {
  /** The rule's label, naming the pair for assistive technology. */
  label: string;
  min: number | undefined;
  max: number | undefined;
  heldRange: { min: number; max: number } | null | undefined;
  onMinChange: (v: number | undefined) => void;
  onMaxChange: (v: number | undefined) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className="flex items-end gap-3">
      <BoundInput
        id={`${id}-from`}
        caption="From"
        value={min}
        placeholder={heldRange ? String(heldRange.min) : 'Min'}
        onChange={onMinChange}
      />
      <span className="text-text-muted pb-3">–</span>
      <BoundInput
        id={`${id}-to`}
        caption="To"
        value={max}
        placeholder={heldRange ? String(heldRange.max) : 'Max'}
        onChange={onMaxChange}
      />
    </div>
  );
}

function BoundInput({
  id,
  caption,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  caption: string;
  value: number | undefined;
  placeholder: string;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <div className="flex-1">
      <label htmlFor={id} className="block text-xs text-text-muted mb-1.5">
        {caption}
      </label>
      <input
        id={id}
        type="number"
        placeholder={placeholder}
        value={value !== undefined ? value : ''}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          onChange(Number.isNaN(v) ? undefined : v);
        }}
        className="w-full px-3 py-2.5 rounded-md text-sm max-sm:text-base max-sm:min-h-[44px] bg-surface-bg border border-border-input text-text-primary placeholder:text-text-muted"
      />
    </div>
  );
}

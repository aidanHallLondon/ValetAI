import React, { useId } from "react";

export interface SegmentedRadioOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  showLabel?: boolean;
  title?: string;
  badgeCount?: number;
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedRadioGroupProps<T extends string> {
  options: Array<SegmentedRadioOption<T>>;
  value: T;
  onChange: (next: T) => void;
  legend: string;
  name?: string;
  className?: string;
}

/**
 * Renders a native segmented radio group with optional icon-only segments.
 */
export function SegmentedRadioGroup<T extends string>({
  options,
  value,
  onChange,
  legend,
  name,
  className = "",
}: SegmentedRadioGroupProps<T>) {
  const generatedId = useId();
  const groupName = name || `segmented-radio-${generatedId}`;

  return (
    <fieldset className={`segmented-radio-group ${className}`.trim()}>
      <legend className="visually-hidden">{legend}</legend>
      {options.map((opt) => {
        const optionId = `${groupName}-${opt.value}`;
        const isIconOnly = opt.showLabel === false;
        const accessibleName = opt.ariaLabel || opt.label;
        const tooltip =
          opt.title ||
          (opt.badgeCount !== undefined && opt.badgeCount > 0
            ? `${opt.label} (${opt.badgeCount})`
            : opt.label);

        return (
          <div key={opt.value} className="segmented-radio-option" title={tooltip}>
            <input
              type="radio"
              id={optionId}
              name={groupName}
              value={opt.value}
              checked={value === opt.value}
              disabled={opt.disabled}
              onChange={() => {
                if (!opt.disabled) onChange(opt.value);
              }}
              className="segmented-radio-input visually-hidden"
            />
            <label
              htmlFor={optionId}
              className={`segmented-radio-label ${isIconOnly ? "is-icon-only" : ""} ${
                opt.disabled ? "is-disabled" : ""
              }`.trim()}
              aria-disabled={opt.disabled || undefined}
              title={tooltip}
            >
              {opt.icon && (
                <span className="segmented-radio-icon" aria-hidden="true">
                  {opt.icon}
                </span>
              )}
              {isIconOnly ? (
                <span className="visually-hidden">{accessibleName}</span>
              ) : (
                <span className="segmented-radio-text">{opt.label}</span>
              )}
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}

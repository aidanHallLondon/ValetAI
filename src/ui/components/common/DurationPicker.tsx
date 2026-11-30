import React, { useEffect, useId, useRef, useState } from "react";
import {
  AGE_PRESET_DAYS,
  AGE_UNIT_DAYS,
  MAX_ARTICLE_AGE_DAYS,
  MIN_ARTICLE_AGE_DAYS,
  clampMaxArticleAgeDays,
  daysToSmartDuration,
  durationToDays,
  formatAgeDuration,
  formatAgeDurationCompact,
  stepMaxArticleAgeDays,
  type AgeDurationUnit,
} from "../../../utils/articleAge";

export interface DurationPickerProps {
  days: number;
  onChange: (nextDays: number) => void;
  minDays?: number;
  maxDays?: number;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  id?: string;
  className?: string;
}

const DURATION_UNITS: Array<{ value: AgeDurationUnit; label: string }> = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "months", label: "Months" },
  { value: "years", label: "Years" },
];

/**
 * Renders a smart duration selector storing days and normalizing larger units.
 */
export function DurationPicker({
  days,
  onChange,
  minDays = MIN_ARTICLE_AGE_DAYS,
  maxDays = MAX_ARTICLE_AGE_DAYS,
  disabled = false,
  label = "Max Article Age",
  helperText,
  id,
  className = "",
}: DurationPickerProps) {
  const generatedId = useId();
  const controlId = id || `duration-picker-${generatedId}`;

  const clampWithinBounds = (raw: number): number => {
    const safe = clampMaxArticleAgeDays(raw);
    return Math.min(maxDays, Math.max(minDays, safe));
  };

  const clampedDays = clampWithinBounds(days);
  const smart = daysToSmartDuration(clampedDays);

  const [draftValue, setDraftValue] = useState<string>(() => String(smart.value));
  const [selectedUnit, setSelectedUnit] = useState<AgeDurationUnit>(() => smart.unit);
  const prevDaysRef = useRef<number>(clampedDays);

  useEffect(() => {
    if (prevDaysRef.current !== clampedDays) {
      prevDaysRef.current = clampedDays;
      const nextSmart = daysToSmartDuration(clampedDays);
      setDraftValue(String(nextSmart.value));
      setSelectedUnit(nextSmart.unit);
    }
  }, [clampedDays]);

  const commitValue = (rawInput: string, unit: AgeDurationUnit) => {
    const parsed = Number(rawInput);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setDraftValue(String(smart.value));
      setSelectedUnit(smart.unit);
      return;
    }
    const nextDays = clampWithinBounds(durationToDays(parsed, unit));
    const normalized = daysToSmartDuration(nextDays);
    setDraftValue(String(normalized.value));
    setSelectedUnit(normalized.unit);
    if (nextDays !== clampedDays) {
      onChange(nextDays);
    }
  };

  const handleStep = (direction: 1 | -1) => {
    if (disabled) return;
    const stepped = clampWithinBounds(stepMaxArticleAgeDays(clampedDays, direction));
    if (stepped !== clampedDays) {
      onChange(stepped);
    }
  };

  const handleUnitChange = (nextUnit: AgeDurationUnit) => {
    if (disabled) return;
    const nextValue = Math.max(1, Math.round(clampedDays / AGE_UNIT_DAYS[nextUnit]));
    const nextDays = clampWithinBounds(durationToDays(nextValue, nextUnit));
    setSelectedUnit(nextUnit);
    setDraftValue(String(nextValue));
    if (nextDays !== clampedDays) {
      onChange(nextDays);
    }
  };

  const handlePresetClick = (presetDays: number) => {
    if (disabled) return;
    const bounded = clampWithinBounds(presetDays);
    if (bounded !== clampedDays) {
      onChange(bounded);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitValue(draftValue, selectedUnit);
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setDraftValue(String(smart.value));
      setSelectedUnit(smart.unit);
      e.currentTarget.blur();
    }
  };

  return (
    <div className={`duration-picker ${className}`.trim()}>
      <div className="duration-picker-header">
        <label htmlFor={controlId} className="duration-picker-label">
          {label}
        </label>
        <div className="duration-picker-readout" aria-live="polite">
          <span className="duration-picker-readout-badge">{smart.label}</span>
          {smart.unit !== "days" && (
            <span className="duration-picker-days-hint">({clampedDays} days)</span>
          )}
        </div>
      </div>

      <div className="duration-picker-body">
        <div className="duration-picker-controls">
          <button
            type="button"
            className="secondary-btn duration-picker-step-btn"
            onClick={() => handleStep(-1)}
            disabled={disabled || clampedDays <= minDays}
            aria-label="Decrease max article age"
            title="Decrease max age"
          >
            −
          </button>
          <input
            id={controlId}
            type="number"
            min={1}
            max={maxDays}
            step={1}
            value={draftValue}
            disabled={disabled}
            onChange={(e) => setDraftValue(e.target.value)}
            onBlur={() => commitValue(draftValue, selectedUnit)}
            onKeyDown={handleKeyDown}
            className="duration-picker-input"
            aria-label="Duration amount"
          />
          <select
            value={selectedUnit}
            disabled={disabled}
            onChange={(e) => handleUnitChange(e.target.value as AgeDurationUnit)}
            className="duration-picker-select"
            aria-label="Duration unit"
          >
            {DURATION_UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="secondary-btn duration-picker-step-btn"
            onClick={() => handleStep(1)}
            disabled={disabled || clampedDays >= maxDays}
            aria-label="Increase max article age"
            title="Increase max age"
          >
            +
          </button>
        </div>

        <div className="duration-picker-presets" role="group" aria-label="Quick max age presets">
          {AGE_PRESET_DAYS.filter((p) => p >= minDays && p <= maxDays).map((presetDays) => (
            <button
              key={presetDays}
              type="button"
              disabled={disabled}
              onClick={() => handlePresetClick(presetDays)}
              className={`duration-picker-preset-btn ${
                clampedDays === presetDays ? "is-active" : ""
              }`}
              title={`Keep articles from last ${formatAgeDuration(presetDays)}`}
              aria-pressed={clampedDays === presetDays}
            >
              {formatAgeDurationCompact(presetDays)}
            </button>
          ))}
        </div>
      </div>

      {helperText && <p className="duration-picker-helper">{helperText}</p>}
    </div>
  );
}

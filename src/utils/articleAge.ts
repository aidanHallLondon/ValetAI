export type AgeDurationUnit = "days" | "weeks" | "months" | "years";

export const AGE_UNIT_DAYS: Record<AgeDurationUnit, number> = {
  days: 1,
  weeks: 7,
  months: 30,
  years: 365,
};

export const MIN_ARTICLE_AGE_DAYS = 1;
export const MAX_ARTICLE_AGE_DAYS = 3650;
export const DEFAULT_MAX_ARTICLE_AGE_DAYS = 30;

export const AGE_DURATION_STOPS = [
  1, 2, 3, 5, 7, 14, 21, 30, 60, 90, 180, 365, 730, 1095, 1825, 3650,
] as const;

export const AGE_PRESET_DAYS = [1, 3, 7, 14, 30, 90, 365] as const;

export interface SmartDuration {
  value: number;
  unit: AgeDurationUnit;
  days: number;
  label: string;
}

/**
 * Clamps a day count between the minimum and maximum article age bounds.
 */
export function clampMaxArticleAgeDays(
  days: unknown,
  fallback: number = DEFAULT_MAX_ARTICLE_AGE_DAYS
): number {
  const safeFallback =
    typeof fallback === "number" && Number.isFinite(fallback)
      ? Math.min(MAX_ARTICLE_AGE_DAYS, Math.max(MIN_ARTICLE_AGE_DAYS, Math.round(fallback)))
      : DEFAULT_MAX_ARTICLE_AGE_DAYS;

  const num =
    typeof days === "number"
      ? days
      : typeof days === "string" && days.trim() !== ""
      ? Number(days)
      : NaN;

  if (!Number.isFinite(num)) {
    return safeFallback;
  }

  return Math.min(MAX_ARTICLE_AGE_DAYS, Math.max(MIN_ARTICLE_AGE_DAYS, Math.round(num)));
}

/**
 * Converts total days into the cleanest integer unit of years, months, weeks, or days.
 */
export function daysToSmartDuration(totalDays: number): SmartDuration {
  const days = clampMaxArticleAgeDays(totalDays);

  let value = days;
  let unit: AgeDurationUnit = "days";

  if (days % AGE_UNIT_DAYS.years === 0) {
    value = days / AGE_UNIT_DAYS.years;
    unit = "years";
  } else if (days % AGE_UNIT_DAYS.months === 0) {
    value = days / AGE_UNIT_DAYS.months;
    unit = "months";
  } else if (days % AGE_UNIT_DAYS.weeks === 0) {
    value = days / AGE_UNIT_DAYS.weeks;
    unit = "weeks";
  }

  const unitLabel = value === 1 ? unit.slice(0, -1) : unit;
  return {
    value,
    unit,
    days,
    label: `${value} ${unitLabel}`,
  };
}

/**
 * Formats total days as a readable unit string such as "2 weeks".
 */
export function formatAgeDuration(totalDays: number): string {
  return daysToSmartDuration(totalDays).label;
}

/**
 * Formats total days as a short badge label such as "1mo".
 */
export function formatAgeDurationCompact(totalDays: number): string {
  const { value, unit } = daysToSmartDuration(totalDays);
  switch (unit) {
    case "years":
      return `${value}y`;
    case "months":
      return `${value}mo`;
    case "weeks":
      return `${value}w`;
    default:
      return `${value}d`;
  }
}

/**
 * Converts a value and duration unit back into clamped integer days.
 */
export function durationToDays(value: number, unit: AgeDurationUnit): number {
  const safeVal = Number.isFinite(value) ? Math.max(1, Math.round(value)) : 1;
  return clampMaxArticleAgeDays(safeVal * AGE_UNIT_DAYS[unit]);
}

/**
 * Steps the day count up or down to the next standard duration stop.
 */
export function stepMaxArticleAgeDays(currentDays: number, direction: 1 | -1): number {
  const clamped = clampMaxArticleAgeDays(currentDays);
  if (direction > 0) {
    for (const stop of AGE_DURATION_STOPS) {
      if (stop > clamped) return stop;
    }
    return MAX_ARTICLE_AGE_DAYS;
  }

  for (let i = AGE_DURATION_STOPS.length - 1; i >= 0; i--) {
    if (AGE_DURATION_STOPS[i] < clamped) return AGE_DURATION_STOPS[i];
  }
  return MIN_ARTICLE_AGE_DAYS;
}

/**
 * Checks whether an article timestamp falls within the allowed max age window.
 */
export function isArticleWithinMaxAge(
  publishedAt: string | null | undefined,
  maxAgeDays: number,
  nowMs: number = Date.now()
): boolean {
  if (!publishedAt) return true;
  const parsedMs = Date.parse(publishedAt);
  if (Number.isNaN(parsedMs)) return true;

  const clampedDays = clampMaxArticleAgeDays(maxAgeDays);
  const cutoffMs = nowMs - clampedDays * 86_400_000;
  return parsedMs >= cutoffMs;
}

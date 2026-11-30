/**
 * Formats an ISO date string into a relative time description.
 */
export function formatHumanAge(dateInput: string | null | undefined): string {
  if (!dateInput) return "Recently";

  // Ensure UTC parsing for SQLite format "YYYY-MM-DD HH:MM:SS"
  let parsedDate: Date;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateInput)) {
    parsedDate = new Date(dateInput.replace(" ", "T") + "Z");
  } else {
    parsedDate = new Date(dateInput);
  }

  const now = new Date();
  const diffMs = now.getTime() - parsedDate.getTime();

  if (isNaN(diffMs) || diffMs < 0) {
    return "Just now";
  }

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  const years = Math.floor(days / 365);
  const remainingMonths = Math.floor((days % 365) / 30);
  if (remainingMonths > 0) {
    return `${years}y ${remainingMonths}mo ago`;
  }
  return `${years}y ago`;
}

/**
 * Formats a timestamp into a short month and time string.
 */
export function formatDateTime(dateInput: string | null | undefined): string {
  if (!dateInput) return "Recently";

  let parsedDate: Date;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateInput)) {
    parsedDate = new Date(dateInput.replace(" ", "T") + "Z");
  } else {
    parsedDate = new Date(dateInput);
  }

  if (isNaN(parsedDate.getTime())) return "Recently";

  return parsedDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Parses an ISO or bare SQLite UTC timestamp into epoch milliseconds.
 */
export function parseUtcTimestampMs(value: string | null | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(" ", "T")}Z`
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Compares two content records so the most recently read appears first.
 */
export function compareReadOrderDesc(
  a: {
    id: number;
    read_at?: string | null;
    updated_at?: string | null;
    published_at?: string | null;
    created_at?: string | null;
  },
  b: {
    id: number;
    read_at?: string | null;
    updated_at?: string | null;
    published_at?: string | null;
    created_at?: string | null;
  }
): number {
  const timeA = parseUtcTimestampMs(a.read_at || a.updated_at || a.published_at || a.created_at);
  const timeB = parseUtcTimestampMs(b.read_at || b.updated_at || b.published_at || b.created_at);
  if (timeB !== timeA) {
    return timeB - timeA;
  }
  return b.id - a.id;
}


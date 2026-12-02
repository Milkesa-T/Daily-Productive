/**
 * Shared UTC <-> Local timezone helpers.
 *
 * Contract:
 * - Backend always stores UTC and returns ISO strings ending with 'Z'.
 * - Browser <input type="datetime-local"> and UI displays always use the user's
 *   local wall-clock time so "16:30" entered in the UI syncs to "16:30" on
 *   Google Calendar and the user's phone.
 */

export function ensureUtcIso(isoString: string): string {
  if (!isoString) return "";
  if (isoString.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(isoString)) {
    return isoString;
  }
  return `${isoString}Z`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Formats a UTC ISO string (or Date) into "YYYY-MM-DDTHH:mm" in the browser's
 * local timezone for <input type="datetime-local">.
 */
export function toLocalInputValue(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(ensureUtcIso(value));
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Returns "YYYY-MM-DDTHH:mm" in local time offsetMinutes from now.
 */
export function defaultLocalInputValue(offsetMinutes: number = 60): string {
  return toLocalInputValue(new Date(Date.now() + offsetMinutes * 60_000));
}

/**
 * Converts a <input type="datetime-local"> value ("YYYY-MM-DDTHH:mm")
 * interpreted in the user's local timezone into a strict UTC ISO-8601 string ("...Z").
 */
export function localInputToUtcIso(localValue: string): string {
  if (!localValue) return "";
  const [datePart, timePart] = localValue.split("T");
  if (!datePart || !timePart) {
    return new Date(localValue).toISOString();
  }
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const localDate = new Date(y, m - 1, d, hh, mm || 0, 0, 0);
  return localDate.toISOString();
}

/**
 * Human-readable local timezone label like "GMT+3" or "UTC".
 */
export function getLocalTimezoneLabel(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  if (offsetMin === 0) return "GMT";
  const sign = offsetMin > 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hrs = Math.floor(absMin / 60);
  const mins = absMin % 60;
  return mins === 0 ? `GMT${sign}${hrs}` : `GMT${sign}${hrs}:${pad2(mins)}`;
}

/**
 * Formats a UTC ISO string in the user's local timezone and checks if it's in the past.
 */
export function formatLocalDateTime(isoString: string): {
  formatted: string;
  isPast: boolean;
  tzLabel: string;
} {
  const tzLabel = getLocalTimezoneLabel();
  if (!isoString) return { formatted: "", isPast: false, tzLabel };

  const date = new Date(ensureUtcIso(isoString));
  if (Number.isNaN(date.getTime())) {
    return { formatted: isoString, isPast: false, tzLabel };
  }

  const isPast = date.getTime() < Date.now();
  const formatted = `${date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })} (${tzLabel})`;

  return { formatted, isPast, tzLabel };
}

/**
 * Compact local date/time format for task rows.
 */
export function formatShortLocalDateTime(isoString: string): string {
  if (!isoString) return "";
  const date = new Date(ensureUtcIso(isoString));
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * ICT (UTC+7) timezone helpers — Cambodia / Laos (Asia/Phnom_Penh, Asia/Vientiane).
 * All timestamps are stored in UTC; display + export happen in ICT (NFR-04).
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const ICT_TIMEZONE = "Asia/Phnom_Penh";
export const ICT_LABEL = "ICT (UTC+7)";

/** Format a UTC instant as ICT wall-clock: '2026-12-02 14:35'. */
export function formatICT(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(d, ICT_TIMEZONE, "yyyy-MM-dd HH:mm");
}

/** Format a UTC instant as ICT including seconds: '2026-12-02 14:35:07'. */
export function formatICTSeconds(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(d, ICT_TIMEZONE, "yyyy-MM-dd HH:mm:ss");
}

/** Format date only: '02 Dec 2026'. */
export function formatICTDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return formatInTimeZone(d, ICT_TIMEZONE, "dd MMM yyyy");
}

/**
 * Convert an ICT wall-clock string ('2026-12-02T14:30' from <input type=datetime-local>)
 * into the corresponding UTC Date.
 */
export function ictWallClockToUtc(value: string): Date {
  return fromZonedTime(value, ICT_TIMEZONE);
}

/** Current time as an ICT wall-clock string suitable for datetime-local inputs. */
export function nowIctWallClock(): string {
  return formatInTimeZone(new Date(), ICT_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
}

/**
 * Build an inclusive UTC range covering a full ICT day for date filters.
 * Returns null when the input is empty.
 */
export function ictDayStartUtc(dateStr: string): Date | null {
  if (!dateStr) return null;
  return fromZonedTime(`${dateStr}T00:00:00`, ICT_TIMEZONE);
}

export function ictDayEndUtc(dateStr: string): Date | null {
  if (!dateStr) return null;
  return fromZonedTime(`${dateStr}T23:59:59.999`, ICT_TIMEZONE);
}

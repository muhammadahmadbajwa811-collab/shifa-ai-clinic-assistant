import type { ClinicDateInfo } from "./types";

const DAY_NAMES_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const MONTH_NAMES_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Single source of truth for the clinic demo date & time.
 * Organizers can change CLINIC_TODAY in .env without modifying any code.
 */
export function getClinicTodayIso(): string {
  const raw = (process.env.CLINIC_TODAY || "2026-12-15").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  return "2026-12-15";
}

export function getClinicNowTime(): string {
  const raw = (process.env.CLINIC_NOW_TIME || "09:00").trim();
  if (/^\d{2}:\d{2}$/.test(raw)) {
    return raw;
  }
  return "09:00";
}

export function getClinicTimezone(): string {
  return (process.env.CLINIC_TIMEZONE || "Asia/Karachi").trim();
}

export function isValidIsoDate(dateIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseIsoToUtcDate(dateIso: string): Date {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function utcDateToIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const dt = parseIsoToUtcDate(dateIso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return utcDateToIso(dt);
}

/** Returns 0 (Sunday) through 6 (Saturday), strictly UTC-safe (no timezone drift). */
export function getDayOfWeek(dateIso: string): number {
  return parseIsoToUtcDate(dateIso).getUTCDay();
}

export function getDayNameFull(dateIso: string): string {
  return DAY_NAMES_FULL[getDayOfWeek(dateIso)];
}

export function getDayNameShort(dateIso: string): string {
  return DAY_NAMES_SHORT[getDayOfWeek(dateIso)];
}

/** e.g. "Tue 15 Dec 2026" */
export function formatShortDate(dateIso: string): string {
  const dt = parseIsoToUtcDate(dateIso);
  const dow = DAY_NAMES_SHORT[dt.getUTCDay()];
  const day = dt.getUTCDate();
  const mon = MONTH_NAMES_SHORT[dt.getUTCMonth()];
  const year = dt.getUTCFullYear();
  return `${dow} ${day} ${mon} ${year}`;
}

/** e.g. "Friday 18 December 2026" */
export function formatFullDate(dateIso: string): string {
  const dt = parseIsoToUtcDate(dateIso);
  const dow = DAY_NAMES_FULL[dt.getUTCDay()];
  const day = dt.getUTCDate();
  const mon = MONTH_NAMES_FULL[dt.getUTCMonth()];
  const year = dt.getUTCFullYear();
  return `${dow} ${day} ${mon} ${year}`;
}

/** e.g. "Friday 18 December 2026 at 11:00" — required by Assistant rules */
export function formatFullDateTime(dateIso: string, timeHHMM: string): string {
  return `${formatFullDate(dateIso)} at ${timeHHMM}`;
}

/** e.g. "Thu 17 Dec 2026, 11:00" */
export function formatCompactDateTime(dateIso: string, timeHHMM: string): string {
  return `${formatShortDate(dateIso)}, ${timeHHMM}`;
}

/** e.g. "Fri 18 Dec • 11:30" */
export function formatChipLabel(dateIso: string, timeHHMM: string): string {
  const dt = parseIsoToUtcDate(dateIso);
  const dow = DAY_NAMES_SHORT[dt.getUTCDay()];
  const day = dt.getUTCDate();
  const mon = MONTH_NAMES_SHORT[dt.getUTCMonth()];
  return `${dow} ${day} ${mon} • ${timeHHMM}`;
}

export function getClinicDateInfo(): ClinicDateInfo {
  const todayIso = getClinicTodayIso();
  const nowTime = getClinicNowTime();
  const timezone = getClinicTimezone();
  const shortDisplay = formatShortDate(todayIso);
  const fullDisplay = formatFullDate(todayIso);
  return {
    todayIso,
    nowTime,
    timezone,
    shortDisplay,
    fullDisplay,
    headerLabel: `Clinic date: ${shortDisplay}`,
  };
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Returns true if the requested date/time is strictly before CLINIC_TODAY + CLINIC_NOW_TIME. */
export function isSlotInPast(dateIso: string, timeHHMM: string): boolean {
  const todayIso = getClinicTodayIso();
  if (dateIso < todayIso) return true;
  if (dateIso > todayIso) return false;
  return timeToMinutes(timeHHMM) < timeToMinutes(getClinicNowTime());
}

/** Returns true if a whole date is strictly before CLINIC_TODAY. */
export function isDateInPast(dateIso: string): boolean {
  return dateIso < getClinicTodayIso();
}

/**
 * Generates an explicit 14-day calendar anchor table from CLINIC_TODAY
 * so the AI resolves every English and Roman Urdu relative phrase with 100% accuracy.
 */
export function buildRelativeCalendarAnchor(): string {
  const todayIso = getClinicTodayIso();
  const nowTime = getClinicNowTime();
  const lines: string[] = [
    `CURRENT CLINIC DATE & TIME: ${formatFullDate(todayIso)} (${todayIso}), ${nowTime} (${getClinicTimezone()}).`,
    `Exact upcoming calendar reference (compute ALL relative words strictly from this table):`,
  ];

  const urduDayNames: Record<number, string> = {
    0: "Itwar (Sunday)",
    1: "Peer (Monday)",
    2: "Mangal (Tuesday)",
    3: "Budh (Wednesday)",
    4: "Jumerat (Thursday)",
    5: "Jumma / Jummah (Friday)",
    6: "Hafta (Saturday)",
  };

  for (let offset = 0; offset < 14; offset++) {
    const iso = addDaysIso(todayIso, offset);
    const dow = getDayOfWeek(iso);
    const tags: string[] = [];
    if (offset === 0) tags.push("TODAY / aaj");
    if (offset === 1) tags.push("TOMORROW / kal");
    if (offset === 2) tags.push("DAY AFTER TOMORROW / parson");
    if (offset === 3) tags.push("tarson / 3 days from today");
    if (offset >= 4 && offset <= 6) tags.push(`this ${DAY_NAMES_FULL[dow]}`);
    if (offset >= 6 && offset <= 12) tags.push(`next ${DAY_NAMES_FULL[dow]} / agla ${urduDayNames[dow].split(" ")[0]}`);
    if (dow === 0 || dow === 6) tags.push("CLINIC CLOSED");

    const tagText = tags.length > 0 ? ` [${tags.join(" | ")}]` : "";
    lines.push(`- ${iso} = ${formatFullDate(iso)} (${urduDayNames[dow]})${tagText}`);
  }

  return lines.join("\n");
}

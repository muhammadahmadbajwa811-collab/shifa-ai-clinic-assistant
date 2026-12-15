import type { DoctorInfo } from "./types";
import {
  addDaysIso,
  formatFullDate,
  getClinicTodayIso,
  getDayNameFull,
  getDayOfWeek,
  isDateInPast,
  isSlotInPast,
  isValidIsoDate,
  timeToMinutes,
} from "./clinic-time";

export interface DoctorSeedSpec {
  slug: string;
  name: string;
  speciality: string;
  workingDays: number[]; // 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri
  startHour: number;
  endHour: number;
  daysLabel: string;
  hoursLabel: string;
  initials: string;
  accentColor: string;
  aliases: string[];
}

export const CLINIC_DOCTORS: DoctorSeedSpec[] = [
  {
    slug: "nadia",
    name: "Dr. Nadia Rehman",
    speciality: "General Physician",
    workingDays: [1, 2, 3, 4, 5],
    startHour: 10,
    endHour: 13,
    daysLabel: "Mon – Fri",
    hoursLabel: "10:00 – 13:00",
    initials: "NR",
    accentColor: "#0F766E",
    aliases: [
      "nadia",
      "dr nadia",
      "dr. nadia",
      "nadia rehman",
      "dr nadia rehman",
      "dr. nadia rehman",
      "gp",
      "general physician",
      "physician",
      "family doctor",
      "general doctor",
    ],
  },
  {
    slug: "kashif",
    name: "Dr. Kashif Mir",
    speciality: "Dentist",
    workingDays: [1, 3, 5],
    startHour: 15,
    endHour: 18,
    daysLabel: "Mon, Wed, Fri",
    hoursLabel: "15:00 – 18:00",
    initials: "KM",
    accentColor: "#0284C7",
    aliases: [
      "kashif",
      "dr kashif",
      "dr. kashif",
      "kashif mir",
      "dr kashif mir",
      "dr. kashif mir",
      "dentist",
      "dental",
      "tooth",
      "teeth",
      "daant",
      "dant",
    ],
  },
  {
    slug: "amna",
    name: "Dr. Amna Farooq",
    speciality: "Paediatrician (children)",
    workingDays: [2, 4],
    startHour: 11,
    endHour: 14,
    daysLabel: "Tue, Thu",
    hoursLabel: "11:00 – 14:00",
    initials: "AF",
    accentColor: "#7C3AED",
    aliases: [
      "amna",
      "dr amna",
      "dr. amna",
      "amna farooq",
      "dr amna farooq",
      "dr. amna farooq",
      "paediatrician",
      "pediatrician",
      "paediatrics",
      "pediatrics",
      "child",
      "children",
      "kids",
      "baby",
      "bachay",
      "bacche",
      "bacha",
    ],
  },
];

export const CLINIC_DAYS_MAP: Record<number, string> = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
};

export function resolveDoctorSpec(input: string): DoctorSeedSpec | null {
  const cleaned = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!cleaned) return null;

  for (const doc of CLINIC_DOCTORS) {
    if (doc.slug === cleaned || doc.name.toLowerCase() === cleaned) return doc;
    if (doc.aliases.some((alias) => cleaned === alias || cleaned.includes(alias))) {
      return doc;
    }
  }
  return null;
}

/** Generate all valid 30-minute slot start times for a doctor (last slot 30 min before closing). */
export function generateDoctorSlots(startHour: number, endHour: number): string[] {
  const slots: string[] = [];
  for (let hour = startHour; hour < endHour; hour++) {
    slots.push(`${String(hour).padStart(2, "0")}:00`);
    slots.push(`${String(hour).padStart(2, "0")}:30`);
  }
  return slots;
}

/**
 * Normalizes various user/AI time inputs ("4", "4pm", "4:30 pm", "16:00", "11") to "HH:MM".
 * Uses doctor's working window to disambiguate bare hours like "4" -> "16:00" for Dr. Kashif.
 */
export function normalizeSlotTime(
  rawTime: string,
  doctor?: Pick<DoctorInfo, "startHour" | "endHour">
): string | null {
  const cleaned = rawTime.trim().toLowerCase().replace(/\./g, ":");
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;

  let hour = parseInt(match[1], 10);
  const minute = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3];

  if (minute < 0 || minute > 59 || hour < 0 || hour > 23) return null;

  if (meridiem === "pm" && hour < 12) {
    hour += 12;
  } else if (meridiem === "am" && hour === 12) {
    hour = 0;
  } else if (!meridiem && doctor && hour >= 1 && hour <= 11) {
    // Disambiguate bare hour (e.g. "4" or "5:30" for afternoon dentist 15:00-18:00)
    const inMorning = hour >= doctor.startHour && hour < doctor.endHour;
    const inAfternoon = hour + 12 >= doctor.startHour && hour + 12 < doctor.endHour;
    if (!inMorning && inAfternoon) {
      hour += 12;
    }
  }

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export type SlotValidationCode =
  | "VALID"
  | "INVALID_DATE"
  | "INVALID_TIME"
  | "NOT_30_MIN_SLOT"
  | "PAST_SLOT"
  | "CLINIC_CLOSED"
  | "DOCTOR_NOT_WORKING"
  | "OUTSIDE_HOURS";

export interface SlotValidationResult {
  valid: boolean;
  code: SlotValidationCode;
  message: string;
  normalizedTime?: string;
}

export function isClinicWeekend(dateIso: string): boolean {
  const dow = getDayOfWeek(dateIso);
  return dow === 0 || dow === 6;
}

export function isDoctorWorkingOnDate(
  doctor: Pick<DoctorInfo, "workingDays">,
  dateIso: string
): boolean {
  const dow = getDayOfWeek(dateIso);
  return doctor.workingDays.includes(dow);
}

export function validateDateForDoctor(
  doctor: Pick<DoctorInfo, "name" | "workingDays" | "daysLabel" | "hoursLabel">,
  dateIso: string
): SlotValidationResult {
  if (!isValidIsoDate(dateIso)) {
    return {
      valid: false,
      code: "INVALID_DATE",
      message: `"${dateIso}" is not a valid calendar date (expected YYYY-MM-DD).`,
    };
  }

  if (isDateInPast(dateIso)) {
    return {
      valid: false,
      code: "PAST_SLOT",
      message: `${formatFullDate(dateIso)} is in the past relative to the current clinic date (${formatFullDate(getClinicTodayIso())}).`,
    };
  }

  if (isClinicWeekend(dateIso)) {
    return {
      valid: false,
      code: "CLINIC_CLOSED",
      message: `ShifaCare Family Clinic is closed on ${getDayNameFull(dateIso)}s (closed Saturday and Sunday).`,
    };
  }

  if (!isDoctorWorkingOnDate(doctor, dateIso)) {
    return {
      valid: false,
      code: "DOCTOR_NOT_WORKING",
      message: `${doctor.name} does not work on ${getDayNameFull(dateIso)}s. ${doctor.name} is available on ${doctor.daysLabel} (${doctor.hoursLabel}).`,
    };
  }

  return { valid: true, code: "VALID", message: "Date is valid." };
}

export function validateSlotRequest(
  doctor: Pick<DoctorInfo, "name" | "workingDays" | "startHour" | "endHour" | "daysLabel" | "hoursLabel">,
  dateIso: string,
  rawTime: string
): SlotValidationResult {
  const dateCheck = validateDateForDoctor(doctor, dateIso);
  if (!dateCheck.valid) return dateCheck;

  const normalized = normalizeSlotTime(rawTime, doctor);
  if (!normalized) {
    return {
      valid: false,
      code: "INVALID_TIME",
      message: `"${rawTime}" is not a valid time format.`,
    };
  }

  const minutes = timeToMinutes(normalized);
  if (minutes % 30 !== 0) {
    return {
      valid: false,
      code: "NOT_30_MIN_SLOT",
      message: `Appointments are strictly on 30-minute intervals (e.g. ${String(doctor.startHour).padStart(2, "0")}:00, ${String(doctor.startHour).padStart(2, "0")}:30).`,
      normalizedTime: normalized,
    };
  }

  const validSlots = generateDoctorSlots(doctor.startHour, doctor.endHour);
  if (!validSlots.includes(normalized)) {
    const lastSlot = validSlots[validSlots.length - 1];
    return {
      valid: false,
      code: "OUTSIDE_HOURS",
      message: `${normalized} is outside ${doctor.name}'s working hours (${doctor.hoursLabel}; last bookable slot is ${lastSlot}).`,
      normalizedTime: normalized,
    };
  }

  if (isSlotInPast(dateIso, normalized)) {
    return {
      valid: false,
      code: "PAST_SLOT",
      message: `${formatFullDate(dateIso)} at ${normalized} has already passed.`,
      normalizedTime: normalized,
    };
  }

  return {
    valid: true,
    code: "VALID",
    message: "Slot is valid.",
    normalizedTime: normalized,
  };
}

/** Finds the next `count` working dates for a doctor on or after `startDateIso` (never before CLINIC_TODAY). */
export function findNextWorkingDates(
  doctor: Pick<DoctorInfo, "workingDays">,
  startDateIso: string,
  count: number
): string[] {
  const todayIso = getClinicTodayIso();
  let cursor = startDateIso < todayIso ? todayIso : startDateIso;
  const results: string[] = [];

  for (let i = 0; i < 45 && results.length < count; i++) {
    if (!isClinicWeekend(cursor) && isDoctorWorkingOnDate(doctor, cursor)) {
      results.push(cursor);
    }
    cursor = addDaysIso(cursor, 1);
  }
  return results;
}

/** Sorts free times on a day by closeness to an optional target HH:MM time. */
export function sortSlotsByProximity(slots: string[], targetTime?: string): string[] {
  if (!targetTime) return [...slots];
  const targetMins = timeToMinutes(targetTime);
  return [...slots].sort((a, b) => {
    const diffA = Math.abs(timeToMinutes(a) - targetMins);
    const diffB = Math.abs(timeToMinutes(b) - targetMins);
    if (diffA !== diffB) return diffA - diffB;
    return timeToMinutes(a) - timeToMinutes(b);
  });
}

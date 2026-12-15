import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysIso,
  buildRelativeCalendarAnchor,
  formatFullDateTime,
  getClinicDateInfo,
  isSlotInPast,
} from "../clinic-time";
import {
  CLINIC_DOCTORS,
  findNextWorkingDates,
  generateDoctorSlots,
  normalizeSlotTime,
  resolveDoctorSpec,
  validateSlotRequest,
} from "../schedule";
import { detectEmergencyMessage } from "../emergency";
import { hashPasswordSync, verifyPasswordSync } from "../db";

test("Fixed demo date defaults to Tue 15 Dec 2026 and formats required strings", () => {
  const info = getClinicDateInfo();
  assert.equal(info.todayIso, "2026-12-15");
  assert.equal(info.headerLabel, "Clinic date: Tue 15 Dec 2026");
  assert.equal(
    formatFullDateTime("2026-12-18", "11:00"),
    "Friday 18 December 2026 at 11:00"
  );
  assert.equal(addDaysIso(info.todayIso, 1), "2026-12-16"); // tomorrow / kal
  assert.equal(addDaysIso(info.todayIso, 2), "2026-12-17"); // day after tomorrow / parson
  assert.equal(addDaysIso(info.todayIso, 3), "2026-12-18"); // Friday
  assert.equal(addDaysIso(info.todayIso, 4), "2026-12-19"); // Saturday (closed)
  assert.equal(addDaysIso(info.todayIso, 6), "2026-12-21"); // next Monday

  const anchor = buildRelativeCalendarAnchor();
  assert.match(anchor, /2026-12-17 = Thursday 17 December 2026.*parson/);
  assert.match(anchor, /2026-12-19 = Saturday 19 December 2026.*CLINIC CLOSED/);
});

test("Doctor schedules, last bookable slots, and bare time normalization", () => {
  const nadia = CLINIC_DOCTORS.find((d) => d.slug === "nadia")!;
  const kashif = CLINIC_DOCTORS.find((d) => d.slug === "kashif")!;
  const amna = CLINIC_DOCTORS.find((d) => d.slug === "amna")!;

  assert.deepEqual(generateDoctorSlots(nadia.startHour, nadia.endHour), [
    "10:00",
    "10:30",
    "11:00",
    "11:30",
    "12:00",
    "12:30",
  ]);
  assert.deepEqual(generateDoctorSlots(kashif.startHour, kashif.endHour), [
    "15:00",
    "15:30",
    "16:00",
    "16:30",
    "17:00",
    "17:30",
  ]);
  assert.deepEqual(generateDoctorSlots(amna.startHour, amna.endHour), [
    "11:00",
    "11:30",
    "12:00",
    "12:30",
    "13:00",
    "13:30",
  ]);

  assert.equal(normalizeSlotTime("4", kashif), "16:00");
  assert.equal(normalizeSlotTime("4pm", kashif), "16:00");
  assert.equal(normalizeSlotTime("11", nadia), "11:00");
  assert.equal(resolveDoctorSpec("dentist")?.slug, "kashif");
  assert.equal(resolveDoctorSpec("bachay ka doctor")?.slug, "amna");
});

test("Edge cases: Clinic closed Saturday, Dr. Kashif off Tuesday, outside hours, past dates", () => {
  const nadia = CLINIC_DOCTORS.find((d) => d.slug === "nadia")!;
  const kashif = CLINIC_DOCTORS.find((d) => d.slug === "kashif")!;

  // Clinic closed Saturday 19 Dec 2026
  const satCheck = validateSlotRequest(nadia, "2026-12-19", "11:00");
  assert.equal(satCheck.valid, false);
  assert.equal(satCheck.code, "CLINIC_CLOSED");
  assert.equal(findNextWorkingDates(nadia, "2026-12-19", 1)[0], "2026-12-21");

  // Dentist on Tuesday 15 Dec or 22 Dec -> Dr. Kashif does not work Tuesdays
  const tueDentist = validateSlotRequest(kashif, "2026-12-15", "16:00");
  assert.equal(tueDentist.valid, false);
  assert.equal(tueDentist.code, "DOCTOR_NOT_WORKING");
  assert.deepEqual(findNextWorkingDates(kashif, "2026-12-15", 2), [
    "2026-12-16",
    "2026-12-18",
  ]);

  // Outside working hours (13:00 closing time is NOT bookable for Dr. Nadia)
  const closingSlot = validateSlotRequest(nadia, "2026-12-18", "13:00");
  assert.equal(closingSlot.valid, false);
  assert.equal(closingSlot.code, "OUTSIDE_HOURS");

  // Non 30-min boundary
  const badInterval = validateSlotRequest(nadia, "2026-12-18", "11:15");
  assert.equal(badInterval.valid, false);
  assert.equal(badInterval.code, "NOT_30_MIN_SLOT");

  // Valid Friday 18 Dec 11:00 for Dr. Nadia
  const okSlot = validateSlotRequest(nadia, "2026-12-18", "11:00");
  assert.equal(okSlot.valid, true);
  assert.equal(okSlot.normalizedTime, "11:00");

  // Past date check relative to 2026-12-15 09:00
  assert.equal(isSlotInPast("2026-12-14", "11:00"), true);
  assert.equal(isSlotInPast("2026-12-15", "10:00"), false);
});

test("Emergency 1122 detector catches English and Roman Urdu emergencies without false positives", () => {
  const enEmerg = detectEmergencyMessage(
    "I have severe chest pain and can't breathe properly"
  );
  assert.equal(enEmerg.isEmergency, true);
  assert.match(enEmerg.responseText, /1122/);

  const urEmerg = detectEmergencyMessage(
    "Mere seene mein shadeed dard hai aur saans nahi aa raha"
  );
  assert.equal(urEmerg.isEmergency, true);
  assert.match(urEmerg.responseText, /1122/);

  const normalBooking = detectEmergencyMessage(
    "Book me with the dentist on Wednesday at 4 for tooth pain"
  );
  assert.equal(normalBooking.isEmergency, false);
});

test("Demo password hashing verifies Demo123! accurately", () => {
  const hash = hashPasswordSync("Demo123!");
  assert.equal(verifyPasswordSync("Demo123!", hash), true);
  assert.equal(verifyPasswordSync("demo123!", hash), false);
  assert.equal(verifyPasswordSync("wrong", hash), false);
});

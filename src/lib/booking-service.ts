import type { PoolClient } from "pg";
import { ensureDbReady, getPool } from "./db";
import {
  formatChipLabel,
  formatCompactDateTime,
  formatFullDate,
  formatFullDateTime,
  getDayNameFull,
  isSlotInPast,
} from "./clinic-time";
import {
  findNextWorkingDates,
  generateDoctorSlots,
  resolveDoctorSpec,
  sortSlotsByProximity,
  validateDateForDoctor,
  validateSlotRequest,
} from "./schedule";
import type {
  AlternativeSlot,
  AppointmentView,
  ChangeLogView,
  ChatMessageMetadata,
  ChatMessageView,
  DoctorInfo,
  PendingProposalView,
  ProposalAction,
  SessionUser,
} from "./types";

interface DbDoctorRow {
  id: number;
  slug: string;
  name: string;
  speciality: string;
  working_days: number[];
  start_hour: number;
  end_hour: number;
  days_label: string;
  hours_label: string;
  initials: string;
  accent_color: string;
}

interface DbAppointmentRow {
  id: number;
  doctor_id: number;
  doctor_slug: string;
  doctor_name: string;
  doctor_speciality: string;
  patient_id: number;
  patient_name: string;
  patient_email: string;
  slot_date: string;
  slot_time: string;
  status: "BOOKED" | "CANCELLED";
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface DbProposalRow {
  id: number;
  patient_id: number;
  action: ProposalAction;
  appointment_id: number | null;
  doctor_id: number;
  doctor_slug: string;
  doctor_name: string;
  doctor_speciality: string;
  old_date: string | null;
  old_time: string | null;
  new_date: string | null;
  new_time: string | null;
  reason: string | null;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  created_at: Date | string;
}

function mapDoctorRow(row: DbDoctorRow): DoctorInfo {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    speciality: row.speciality,
    workingDays: row.working_days,
    startHour: row.start_hour,
    endHour: row.end_hour,
    daysLabel: row.days_label,
    hoursLabel: row.hours_label,
    initials: row.initials,
    accentColor: row.accent_color,
  };
}

function mapAppointmentRow(row: DbAppointmentRow): AppointmentView {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    doctorSlug: row.doctor_slug,
    doctorName: row.doctor_name,
    doctorSpeciality: row.doctor_speciality,
    patientId: row.patient_id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    slotDate: row.slot_date,
    slotTime: row.slot_time,
    fullDateTime: formatFullDateTime(row.slot_date, row.slot_time),
    shortDateTime: formatCompactDateTime(row.slot_date, row.slot_time),
    status: row.status,
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapProposalRow(row: DbProposalRow): PendingProposalView {
  return {
    id: row.id,
    patientId: row.patient_id,
    action: row.action,
    appointmentId: row.appointment_id,
    doctorId: row.doctor_id,
    doctorSlug: row.doctor_slug,
    doctorName: row.doctor_name,
    doctorSpeciality: row.doctor_speciality,
    oldDate: row.old_date,
    oldTime: row.old_time,
    oldFullDateTime:
      row.old_date && row.old_time ? formatFullDateTime(row.old_date, row.old_time) : null,
    oldShortDateTime:
      row.old_date && row.old_time ? formatCompactDateTime(row.old_date, row.old_time) : null,
    newDate: row.new_date,
    newTime: row.new_time,
    newFullDateTime:
      row.new_date && row.new_time ? formatFullDateTime(row.new_date, row.new_time) : null,
    newShortDateTime:
      row.new_date && row.new_time ? formatCompactDateTime(row.new_date, row.new_time) : null,
    reason: row.reason,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listDoctors(): Promise<DoctorInfo[]> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<DbDoctorRow>(
    "SELECT id, slug, name, speciality, working_days, start_hour, end_hour, days_label, hours_label, initials, accent_color FROM doctors ORDER BY id ASC"
  );
  return res.rows.map(mapDoctorRow);
}

export async function findDoctorByQuery(query: string): Promise<DoctorInfo | null> {
  const spec = resolveDoctorSpec(query);
  const doctors = await listDoctors();
  if (spec) {
    return doctors.find((d) => d.slug === spec.slug) ?? null;
  }
  const q = query.trim().toLowerCase();
  return (
    doctors.find(
      (d) =>
        d.slug.toLowerCase() === q ||
        d.name.toLowerCase().includes(q) ||
        d.speciality.toLowerCase().includes(q)
    ) ?? null
  );
}

export async function getPatientAppointments(patientId: number): Promise<AppointmentView[]> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<DbAppointmentRow>(
    `SELECT
       a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       a.patient_id, u.name AS patient_name, u.email AS patient_email,
       TO_CHAR(a.slot_date, 'YYYY-MM-DD') AS slot_date, a.slot_time,
       a.status, a.notes, a.created_at, a.updated_at
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = a.patient_id
     WHERE a.patient_id = $1
     ORDER BY (CASE WHEN a.status = 'BOOKED' THEN 0 ELSE 1 END), a.slot_date ASC, a.slot_time ASC`,
    [patientId]
  );
  return res.rows.map(mapAppointmentRow);
}

export async function getDoctorAppointments(
  doctorId: number,
  dateFilter?: string
): Promise<AppointmentView[]> {
  await ensureDbReady();
  const pool = getPool();
  const params: unknown[] = [doctorId];
  let where = "WHERE a.doctor_id = $1";
  if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    params.push(dateFilter);
    where += ` AND a.slot_date = $${params.length}::date`;
  }
  const res = await pool.query<DbAppointmentRow>(
    `SELECT
       a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       a.patient_id, u.name AS patient_name, u.email AS patient_email,
       TO_CHAR(a.slot_date, 'YYYY-MM-DD') AS slot_date, a.slot_time,
       a.status, a.notes, a.created_at, a.updated_at
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = a.patient_id
     ${where}
     ORDER BY (CASE WHEN a.status = 'BOOKED' THEN 0 ELSE 1 END), a.slot_date ASC, a.slot_time ASC`,
    params
  );
  return res.rows.map(mapAppointmentRow);
}

export async function getReceptionAppointments(filters?: {
  doctorSlug?: string;
  date?: string;
  status?: string;
  search?: string;
}): Promise<AppointmentView[]> {
  await ensureDbReady();
  const pool = getPool();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.doctorSlug && filters.doctorSlug !== "all") {
    params.push(filters.doctorSlug.toLowerCase());
    clauses.push(`d.slug = $${params.length}`);
  }
  if (filters?.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    params.push(filters.date);
    clauses.push(`a.slot_date = $${params.length}::date`);
  }
  if (filters?.status && (filters.status === "BOOKED" || filters.status === "CANCELLED")) {
    params.push(filters.status);
    clauses.push(`a.status = $${params.length}`);
  }
  if (filters?.search && filters.search.trim()) {
    params.push(`%${filters.search.trim().toLowerCase()}%`);
    clauses.push(
      `(LOWER(u.name) LIKE $${params.length} OR LOWER(d.name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length})`
    );
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const res = await pool.query<DbAppointmentRow>(
    `SELECT
       a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       a.patient_id, u.name AS patient_name, u.email AS patient_email,
       TO_CHAR(a.slot_date, 'YYYY-MM-DD') AS slot_date, a.slot_time,
       a.status, a.notes, a.created_at, a.updated_at
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = a.patient_id
     ${where}
     ORDER BY (CASE WHEN a.status = 'BOOKED' THEN 0 ELSE 1 END), a.slot_date ASC, a.slot_time ASC`,
    params
  );
  return res.rows.map(mapAppointmentRow);
}

export async function getChangeLogs(limit = 50): Promise<ChangeLogView[]> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<{
    id: number;
    appointment_id: number | null;
    action: "BOOKED" | "RESCHEDULED" | "CANCELLED";
    doctor_name: string;
    patient_name: string;
    old_slot_label: string | null;
    new_slot_label: string | null;
    actor_name: string;
    actor_role: string;
    summary: string;
    created_at: Date | string;
  }>(
    `SELECT id, appointment_id, action, doctor_name, patient_name, old_slot_label, new_slot_label, actor_name, actor_role, summary, created_at
     FROM change_logs
     ORDER BY id DESC
     LIMIT $1`,
    [limit]
  );

  return res.rows.map((r) => ({
    id: r.id,
    appointmentId: r.appointment_id,
    action: r.action,
    doctorName: r.doctor_name,
    patientName: r.patient_name,
    oldSlotLabel: r.old_slot_label,
    newSlotLabel: r.new_slot_label,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    summary: r.summary,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

async function getBookedTimesForDoctorDate(
  doctorId: number,
  dateIso: string,
  excludeAppointmentId?: number,
  client?: PoolClient
): Promise<Set<string>> {
  const runner = client ?? getPool();
  const params: unknown[] = [doctorId, dateIso];
  let query =
    "SELECT slot_time FROM appointments WHERE doctor_id = $1 AND slot_date = $2::date AND status = 'BOOKED'";
  if (excludeAppointmentId) {
    params.push(excludeAppointmentId);
    query += ` AND id <> $${params.length}`;
  }
  const res = await runner.query<{ slot_time: string }>(query, params);
  return new Set(res.rows.map((r) => r.slot_time));
}

/**
 * Finds real nearest free AlternativeSlot options from PostgreSQL.
 * Never leaks patient names!
 */
export async function findNearestFreeAlternatives(
  doctor: DoctorInfo,
  requestedDateIso: string,
  preferredTime?: string,
  excludeAppointmentId?: number,
  maxResults = 4,
  spreadAcrossDays = false
): Promise<AlternativeSlot[]> {
  await ensureDbReady();
  const allSlots = generateDoctorSlots(doctor.startHour, doctor.endHour);
  const candidateDates = findNextWorkingDates(doctor, requestedDateIso, 5);
  const results: AlternativeSlot[] = [];
  const perDayCap = spreadAcrossDays ? 2 : maxResults;

  for (const dateIso of candidateDates) {
    const bookedSet = await getBookedTimesForDoctorDate(
      doctor.id,
      dateIso,
      excludeAppointmentId
    );
    const freeSlots = allSlots.filter(
      (t) => !bookedSet.has(t) && !isSlotInPast(dateIso, t)
    );
    const ordered = sortSlotsByProximity(freeSlots, preferredTime);
    let takenFromThisDay = 0;
    for (const time of ordered) {
      results.push({
        doctorSlug: doctor.slug,
        doctorName: doctor.name,
        date: dateIso,
        time,
        label: formatChipLabel(dateIso, time),
        fullDateTime: formatFullDateTime(dateIso, time),
      });
      takenFromThisDay++;
      if (results.length >= maxResults) return results;
      if (takenFromThisDay >= perDayCap) break;
    }
  }
  return results;
}

export interface DoctorDayAvailabilityResult {
  doctor: DoctorInfo;
  date: string;
  fullDate: string;
  dayName: string;
  isAvailableDay: boolean;
  reasonCode: string;
  reasonMessage: string;
  availableSlots: string[];
  bookedSlots: string[]; // ONLY times, NEVER patient names!
  nearestAlternatives: AlternativeSlot[];
}

export async function getDoctorDayAvailability(
  doctor: DoctorInfo,
  dateIso: string,
  preferredTime?: string
): Promise<DoctorDayAvailabilityResult> {
  await ensureDbReady();
  const dateCheck = validateDateForDoctor(doctor, dateIso);
  const fullDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? formatFullDate(dateIso) : dateIso;
  const dayName = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? getDayNameFull(dateIso) : "";

  if (!dateCheck.valid) {
    const alternatives =
      dateCheck.code === "INVALID_DATE"
        ? []
        : await findNearestFreeAlternatives(
            doctor,
            dateIso,
            preferredTime,
            undefined,
            4,
            dateCheck.code === "DOCTOR_NOT_WORKING"
          );
    return {
      doctor,
      date: dateIso,
      fullDate,
      dayName,
      isAvailableDay: false,
      reasonCode: dateCheck.code,
      reasonMessage: dateCheck.message,
      availableSlots: [],
      bookedSlots: [],
      nearestAlternatives: alternatives,
    };
  }

  const allSlots = generateDoctorSlots(doctor.startHour, doctor.endHour);
  const bookedSet = await getBookedTimesForDoctorDate(doctor.id, dateIso);
  const availableSlots = allSlots.filter(
    (slot) => !bookedSet.has(slot) && !isSlotInPast(dateIso, slot)
  );
  const bookedSlots = allSlots.filter((slot) => bookedSet.has(slot));

  const nearestAlternatives = await findNearestFreeAlternatives(
    doctor,
    dateIso,
    preferredTime,
    undefined,
    4
  );

  return {
    doctor,
    date: dateIso,
    fullDate,
    dayName,
    isAvailableDay: true,
    reasonCode: availableSlots.length > 0 ? "OPEN" : "FULLY_BOOKED",
    reasonMessage:
      availableSlots.length > 0
        ? `${doctor.name} has ${availableSlots.length} open slot(s) on ${fullDate}.`
        : `${doctor.name} is fully booked on ${fullDate}.`,
    availableSlots,
    bookedSlots,
    nearestAlternatives,
  };
}

export interface SlotMatrixDoctorEntry {
  doctor: DoctorInfo;
  isWorkingDay: boolean;
  reasonMessage: string;
  slots: Array<{
    time: string;
    status: "FREE" | "BOOKED" | "PAST";
    appointmentId?: number;
    patientName?: string;
    notes?: string | null;
  }>;
}

/** Used strictly by Reception (all doctors) or Doctor (own schedule only). */
export async function getScheduleMatrixForDate(
  dateIso: string,
  doctorIdFilter?: number
): Promise<SlotMatrixDoctorEntry[]> {
  await ensureDbReady();
  const doctors = await listDoctors();
  const targetDoctors = doctorIdFilter
    ? doctors.filter((d) => d.id === doctorIdFilter)
    : doctors;

  const pool = getPool();
  const res = await pool.query<{
    id: number;
    doctor_id: number;
    slot_time: string;
    patient_name: string;
    notes: string | null;
  }>(
    `SELECT a.id, a.doctor_id, a.slot_time, u.name AS patient_name, a.notes
     FROM appointments a
     JOIN users u ON u.id = a.patient_id
     WHERE a.slot_date = $1::date AND a.status = 'BOOKED'`,
    [dateIso]
  );

  const bookedByDocTime = new Map<
    string,
    { id: number; patientName: string; notes: string | null }
  >();
  for (const row of res.rows) {
    bookedByDocTime.set(`${row.doctor_id}:${row.slot_time}`, {
      id: row.id,
      patientName: row.patient_name,
      notes: row.notes,
    });
  }

  return targetDoctors.map((doctor) => {
    const check = validateDateForDoctor(doctor, dateIso);
    const allSlots = generateDoctorSlots(doctor.startHour, doctor.endHour);

    if (!check.valid && (check.code === "CLINIC_CLOSED" || check.code === "DOCTOR_NOT_WORKING")) {
      return {
        doctor,
        isWorkingDay: false,
        reasonMessage: check.message,
        slots: [],
      };
    }

    return {
      doctor,
      isWorkingDay: true,
      reasonMessage: `${doctor.hoursLabel}`,
      slots: allSlots.map((time) => {
        const booked = bookedByDocTime.get(`${doctor.id}:${time}`);
        if (booked) {
          return {
            time,
            status: "BOOKED" as const,
            appointmentId: booked.id,
            patientName: booked.patientName,
            notes: booked.notes,
          };
        }
        if (isSlotInPast(dateIso, time)) {
          return { time, status: "PAST" as const };
        }
        return { time, status: "FREE" as const };
      }),
    };
  });
}

export interface ProposalCreationResult {
  ok: boolean;
  errorCode?: string;
  message: string;
  proposal?: PendingProposalView;
  alternatives?: AlternativeSlot[];
}

async function fetchProposalById(
  proposalId: number,
  client?: PoolClient
): Promise<PendingProposalView | null> {
  const runner = client ?? getPool();
  const res = await runner.query<DbProposalRow>(
    `SELECT
       p.id, p.patient_id, p.action, p.appointment_id,
       p.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       TO_CHAR(p.old_date, 'YYYY-MM-DD') AS old_date, p.old_time,
       TO_CHAR(p.new_date, 'YYYY-MM-DD') AS new_date, p.new_time,
       p.reason, p.status, p.created_at
     FROM pending_proposals p
     JOIN doctors d ON d.id = p.doctor_id
     WHERE p.id = $1`,
    [proposalId]
  );
  if (res.rows.length === 0) return null;
  return mapProposalRow(res.rows[0]);
}

export async function getLatestPendingProposal(
  patientId: number
): Promise<PendingProposalView | null> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<DbProposalRow>(
    `SELECT
       p.id, p.patient_id, p.action, p.appointment_id,
       p.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       TO_CHAR(p.old_date, 'YYYY-MM-DD') AS old_date, p.old_time,
       TO_CHAR(p.new_date, 'YYYY-MM-DD') AS new_date, p.new_time,
       p.reason, p.status, p.created_at
     FROM pending_proposals p
     JOIN doctors d ON d.id = p.doctor_id
     WHERE p.patient_id = $1 AND p.status = 'PENDING'
     ORDER BY p.id DESC
     LIMIT 1`,
    [patientId]
  );
  if (res.rows.length === 0) return null;
  return mapProposalRow(res.rows[0]);
}

async function expireOldPendingProposals(patientId: number): Promise<void> {
  const pool = getPool();
  await pool.query(
    "UPDATE pending_proposals SET status = 'EXPIRED' WHERE patient_id = $1 AND status = 'PENDING'",
    [patientId]
  );
}

export async function proposeBooking(
  patientId: number,
  doctorQuery: string,
  dateIso: string,
  rawTime: string,
  notes?: string
): Promise<ProposalCreationResult> {
  await ensureDbReady();
  const doctor = await findDoctorByQuery(doctorQuery);
  if (!doctor) {
    return {
      ok: false,
      errorCode: "DOCTOR_NOT_FOUND",
      message: `I could not find a doctor matching "${doctorQuery}". Our clinic doctors are Dr. Nadia Rehman (General Physician), Dr. Kashif Mir (Dentist), and Dr. Amna Farooq (Paediatrician).`,
    };
  }

  const validation = validateSlotRequest(doctor, dateIso, rawTime);
  if (!validation.valid || !validation.normalizedTime) {
    const alternatives =
      validation.code === "INVALID_DATE"
        ? []
        : await findNearestFreeAlternatives(
            doctor,
            dateIso,
            validation.normalizedTime,
            undefined,
            4,
            validation.code === "DOCTOR_NOT_WORKING"
          );
    return {
      ok: false,
      errorCode: validation.code,
      message: validation.message,
      alternatives,
    };
  }

  const slotTime = validation.normalizedTime;
  const bookedTimes = await getBookedTimesForDoctorDate(doctor.id, dateIso);
  if (bookedTimes.has(slotTime)) {
    const alternatives = await findNearestFreeAlternatives(
      doctor,
      dateIso,
      slotTime,
      undefined,
      4
    );
    return {
      ok: false,
      errorCode: "ALREADY_BOOKED",
      message: `${doctor.name}'s ${formatFullDateTime(dateIso, slotTime)} slot is already booked.`,
      alternatives,
    };
  }

  await expireOldPendingProposals(patientId);
  const pool = getPool();
  const insertRes = await pool.query<{ id: number }>(
    `INSERT INTO pending_proposals
      (patient_id, action, doctor_id, new_date, new_time, reason, status)
     VALUES ($1, 'BOOK', $2, $3::date, $4, $5, 'PENDING')
     RETURNING id`,
    [patientId, doctor.id, dateIso, slotTime, notes?.trim() || null]
  );

  const proposal = await fetchProposalById(insertRes.rows[0].id);
  return {
    ok: true,
    message: `Slot ${formatFullDateTime(dateIso, slotTime)} with ${doctor.name} is free and ready for your confirmation.`,
    proposal: proposal!,
  };
}

export async function proposeReschedule(
  patientId: number,
  appointmentId: number,
  newDateIso: string,
  rawNewTime: string
): Promise<ProposalCreationResult> {
  await ensureDbReady();
  const pool = getPool();

  // Strictly enforce session patient ownership!
  const existingRes = await pool.query<DbAppointmentRow>(
    `SELECT
       a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       a.patient_id, u.name AS patient_name, u.email AS patient_email,
       TO_CHAR(a.slot_date, 'YYYY-MM-DD') AS slot_date, a.slot_time,
       a.status, a.notes, a.created_at, a.updated_at
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = a.patient_id
     WHERE a.id = $1 AND a.patient_id = $2 AND a.status = 'BOOKED'`,
    [appointmentId, patientId]
  );

  if (existingRes.rows.length === 0) {
    return {
      ok: false,
      errorCode: "APPOINTMENT_NOT_FOUND",
      message: "I could not find an active booked appointment with that ID under your account.",
    };
  }

  const existing = existingRes.rows[0];
  const doctors = await listDoctors();
  const doctor = doctors.find((d) => d.id === existing.doctor_id);
  if (!doctor) {
    return { ok: false, errorCode: "DOCTOR_NOT_FOUND", message: "Doctor not found." };
  }

  const validation = validateSlotRequest(doctor, newDateIso, rawNewTime);
  if (!validation.valid || !validation.normalizedTime) {
    const alternatives =
      validation.code === "INVALID_DATE"
        ? []
        : await findNearestFreeAlternatives(
            doctor,
            newDateIso,
            validation.normalizedTime || existing.slot_time,
            existing.id,
            4
          );
    return {
      ok: false,
      errorCode: validation.code,
      message: validation.message,
      alternatives,
    };
  }

  const newSlotTime = validation.normalizedTime;
  if (existing.slot_date === newDateIso && existing.slot_time === newSlotTime) {
    return {
      ok: false,
      errorCode: "SAME_SLOT",
      message: `Your appointment with ${doctor.name} is already scheduled for ${formatFullDateTime(newDateIso, newSlotTime)}.`,
    };
  }

  const bookedTimes = await getBookedTimesForDoctorDate(doctor.id, newDateIso, existing.id);
  if (bookedTimes.has(newSlotTime)) {
    const alternatives = await findNearestFreeAlternatives(
      doctor,
      newDateIso,
      newSlotTime,
      existing.id,
      4
    );
    return {
      ok: false,
      errorCode: "ALREADY_BOOKED",
      message: `${doctor.name}'s ${formatFullDateTime(newDateIso, newSlotTime)} slot is already booked.`,
      alternatives,
    };
  }

  await expireOldPendingProposals(patientId);
  const insertRes = await pool.query<{ id: number }>(
    `INSERT INTO pending_proposals
      (patient_id, action, appointment_id, doctor_id, old_date, old_time, new_date, new_time, status)
     VALUES ($1, 'RESCHEDULE', $2, $3, $4::date, $5, $6::date, $7, 'PENDING')
     RETURNING id`,
    [
      patientId,
      existing.id,
      doctor.id,
      existing.slot_date,
      existing.slot_time,
      newDateIso,
      newSlotTime,
    ]
  );

  const proposal = await fetchProposalById(insertRes.rows[0].id);
  return {
    ok: true,
    message: `${formatFullDateTime(newDateIso, newSlotTime)} with ${doctor.name} is free. Ready to confirm moving from ${formatFullDateTime(existing.slot_date, existing.slot_time)}.`,
    proposal: proposal!,
  };
}

export async function proposeCancellation(
  patientId: number,
  appointmentId: number,
  reason?: string
): Promise<ProposalCreationResult> {
  await ensureDbReady();
  const pool = getPool();

  const existingRes = await pool.query<DbAppointmentRow>(
    `SELECT
       a.id, a.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
       a.patient_id, u.name AS patient_name, u.email AS patient_email,
       TO_CHAR(a.slot_date, 'YYYY-MM-DD') AS slot_date, a.slot_time,
       a.status, a.notes, a.created_at, a.updated_at
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = a.patient_id
     WHERE a.id = $1 AND a.patient_id = $2 AND a.status = 'BOOKED'`,
    [appointmentId, patientId]
  );

  if (existingRes.rows.length === 0) {
    return {
      ok: false,
      errorCode: "APPOINTMENT_NOT_FOUND",
      message: "I could not find an active booked appointment with that ID under your account.",
    };
  }

  const existing = existingRes.rows[0];
  await expireOldPendingProposals(patientId);
  const insertRes = await pool.query<{ id: number }>(
    `INSERT INTO pending_proposals
      (patient_id, action, appointment_id, doctor_id, old_date, old_time, reason, status)
     VALUES ($1, 'CANCEL', $2, $3, $4::date, $5, $6, 'PENDING')
     RETURNING id`,
    [
      patientId,
      existing.id,
      existing.doctor_id,
      existing.slot_date,
      existing.slot_time,
      reason?.trim() || null,
    ]
  );

  const proposal = await fetchProposalById(insertRes.rows[0].id);
  return {
    ok: true,
    message: `Ready to confirm cancelling your appointment with ${existing.doctor_name} on ${formatFullDateTime(existing.slot_date, existing.slot_time)}.`,
    proposal: proposal!,
  };
}

export interface ConfirmProposalResult {
  ok: boolean;
  errorCode?: string;
  message: string;
  proposal?: PendingProposalView;
  appointmentId?: number;
  alternatives?: AlternativeSlot[];
}

export async function confirmPendingProposal(
  proposalId: number,
  patient: SessionUser
): Promise<ConfirmProposalResult> {
  await ensureDbReady();
  const pool = getPool();
  const client = await pool.connect();

  let doctorForFallback: DoctorInfo | null = null;
  let fallbackDate = "";
  let fallbackTime = "";
  let excludeApptId: number | undefined;

  try {
    await client.query("BEGIN");

    const propRes = await client.query<DbProposalRow>(
      `SELECT
         p.id, p.patient_id, p.action, p.appointment_id,
         p.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
         TO_CHAR(p.old_date, 'YYYY-MM-DD') AS old_date, p.old_time,
         TO_CHAR(p.new_date, 'YYYY-MM-DD') AS new_date, p.new_time,
         p.reason, p.status, p.created_at
       FROM pending_proposals p
       JOIN doctors d ON d.id = p.doctor_id
       WHERE p.id = $1 AND p.patient_id = $2
       FOR UPDATE OF p`,
      [proposalId, patient.id]
    );

    if (propRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        errorCode: "PROPOSAL_NOT_FOUND",
        message: "This confirmation request could not be found.",
      };
    }

    const row = propRes.rows[0];
    if (row.status !== "PENDING") {
      await client.query("ROLLBACK");
      return {
        ok: false,
        errorCode: "ALREADY_RESOLVED",
        message:
          row.status === "CONFIRMED"
            ? "This appointment change has already been confirmed."
            : "This confirmation request is no longer active.",
        proposal: mapProposalRow(row),
      };
    }

    const doctors = await listDoctors();
    const doctor = doctors.find((d) => d.id === row.doctor_id)!;
    doctorForFallback = doctor;
    fallbackDate = row.new_date || row.old_date || "";
    fallbackTime = row.new_time || row.old_time || "";
    excludeApptId = row.appointment_id ?? undefined;

    let affectedAppointmentId: number | undefined;
    let successMessage = "";

    if (row.action === "BOOK") {
      if (!row.new_date || !row.new_time) {
        throw new Error("Proposal missing booking slot date/time.");
      }
      const check = validateSlotRequest(doctor, row.new_date, row.new_time);
      if (!check.valid) {
        await client.query("UPDATE pending_proposals SET status = 'EXPIRED' WHERE id = $1", [
          row.id,
        ]);
        await client.query("COMMIT");
        return {
          ok: false,
          errorCode: check.code,
          message: check.message,
        };
      }

      const insertAppt = await client.query<{ id: number }>(
        `INSERT INTO appointments (doctor_id, patient_id, slot_date, slot_time, status, notes)
         VALUES ($1, $2, $3::date, $4, 'BOOKED', $5)
         RETURNING id`,
        [doctor.id, patient.id, row.new_date, row.new_time, row.reason || null]
      );
      affectedAppointmentId = insertAppt.rows[0].id;

      const newLabel = formatCompactDateTime(row.new_date, row.new_time);
      const summary = `Booked with ${doctor.name} for ${newLabel} by ${patient.name} (patient)`;
      await client.query(
        `INSERT INTO change_logs
          (appointment_id, action, doctor_name, patient_name, old_slot_label, new_slot_label, actor_name, actor_role, summary)
         VALUES ($1, 'BOOKED', $2, $3, NULL, $4, $5, 'patient', $6)`,
        [affectedAppointmentId, doctor.name, patient.name, newLabel, patient.name, summary]
      );

      successMessage = `Confirmed! Your appointment with ${doctor.name} (${doctor.speciality}) is booked for ${formatFullDateTime(row.new_date, row.new_time)}.`;
    } else if (row.action === "RESCHEDULE") {
      if (!row.appointment_id || !row.new_date || !row.new_time) {
        throw new Error("Proposal missing reschedule details.");
      }
      const check = validateSlotRequest(doctor, row.new_date, row.new_time);
      if (!check.valid) {
        await client.query("UPDATE pending_proposals SET status = 'EXPIRED' WHERE id = $1", [
          row.id,
        ]);
        await client.query("COMMIT");
        return { ok: false, errorCode: check.code, message: check.message };
      }

      const upd = await client.query<{ id: number }>(
        `UPDATE appointments
         SET slot_date = $1::date, slot_time = $2, updated_at = NOW()
         WHERE id = $3 AND patient_id = $4 AND status = 'BOOKED'
         RETURNING id`,
        [row.new_date, row.new_time, row.appointment_id, patient.id]
      );

      if (upd.rows.length === 0) {
        await client.query("UPDATE pending_proposals SET status = 'EXPIRED' WHERE id = $1", [
          row.id,
        ]);
        await client.query("COMMIT");
        return {
          ok: false,
          errorCode: "APPOINTMENT_NOT_FOUND",
          message: "Your original appointment is no longer active and could not be rescheduled.",
        };
      }
      affectedAppointmentId = upd.rows[0].id;

      const oldLabel =
        row.old_date && row.old_time
          ? formatCompactDateTime(row.old_date, row.old_time)
          : "previous slot";
      const newLabel = formatCompactDateTime(row.new_date, row.new_time);
      const summary = `Rescheduled from ${oldLabel} to ${newLabel} by ${patient.name} (patient)`;

      await client.query(
        `INSERT INTO change_logs
          (appointment_id, action, doctor_name, patient_name, old_slot_label, new_slot_label, actor_name, actor_role, summary)
         VALUES ($1, 'RESCHEDULED', $2, $3, $4, $5, $6, 'patient', $7)`,
        [
          affectedAppointmentId,
          doctor.name,
          patient.name,
          oldLabel,
          newLabel,
          patient.name,
          summary,
        ]
      );

      successMessage = `Confirmed! Your appointment with ${doctor.name} has been rescheduled from ${formatFullDateTime(row.old_date!, row.old_time!)} to ${formatFullDateTime(row.new_date, row.new_time)}.`;
    } else if (row.action === "CANCEL") {
      if (!row.appointment_id) {
        throw new Error("Proposal missing appointment ID for cancellation.");
      }
      const upd = await client.query<{ id: number }>(
        `UPDATE appointments
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE id = $1 AND patient_id = $2 AND status = 'BOOKED'
         RETURNING id`,
        [row.appointment_id, patient.id]
      );
      if (upd.rows.length === 0) {
        await client.query("UPDATE pending_proposals SET status = 'EXPIRED' WHERE id = $1", [
          row.id,
        ]);
        await client.query("COMMIT");
        return {
          ok: false,
          errorCode: "APPOINTMENT_NOT_FOUND",
          message: "That appointment was already cancelled or no longer exists.",
        };
      }
      affectedAppointmentId = upd.rows[0].id;

      const oldLabel =
        row.old_date && row.old_time
          ? formatCompactDateTime(row.old_date, row.old_time)
          : "scheduled slot";
      const summary = `Cancelled ${oldLabel} with ${doctor.name} by ${patient.name} (patient)`;

      await client.query(
        `INSERT INTO change_logs
          (appointment_id, action, doctor_name, patient_name, old_slot_label, new_slot_label, actor_name, actor_role, summary)
         VALUES ($1, 'CANCELLED', $2, $3, $4, NULL, $5, 'patient', $6)`,
        [affectedAppointmentId, doctor.name, patient.name, oldLabel, patient.name, summary]
      );

      successMessage = `Confirmed! Your appointment with ${doctor.name} on ${formatFullDateTime(row.old_date!, row.old_time!)} has been cancelled.`;
    }

    await client.query("UPDATE pending_proposals SET status = 'CONFIRMED' WHERE id = $1", [
      row.id,
    ]);
    await client.query("COMMIT");

    const updatedProposal = await fetchProposalById(row.id);
    return {
      ok: true,
      message: successMessage,
      proposal: updatedProposal ?? undefined,
      appointmentId: affectedAppointmentId,
    };
  } catch (err: unknown) {
    await client.query("ROLLBACK").catch(() => {});
    const pgErr = err as { code?: string };
    // PostgreSQL unique_violation (23505) — hard DB lock prevented double booking!
    if (pgErr?.code === "23505" && doctorForFallback) {
      await pool
        .query("UPDATE pending_proposals SET status = 'EXPIRED' WHERE id = $1", [proposalId])
        .catch(() => {});
      const alternatives = await findNearestFreeAlternatives(
        doctorForFallback,
        fallbackDate,
        fallbackTime,
        excludeApptId,
        4
      );
      return {
        ok: false,
        errorCode: "ALREADY_BOOKED",
        message: `${doctorForFallback.name}'s ${formatFullDateTime(fallbackDate, fallbackTime)} slot was just booked and is no longer available. Please choose one of the nearest free slots below.`,
        alternatives,
      };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelPendingProposal(
  proposalId: number,
  patient: SessionUser
): Promise<{ ok: boolean; message: string; proposal?: PendingProposalView }> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<{ id: number; status: string }>(
    `UPDATE pending_proposals
     SET status = 'CANCELLED'
     WHERE id = $1 AND patient_id = $2 AND status = 'PENDING'
     RETURNING id, status`,
    [proposalId, patient.id]
  );

  const proposal = await fetchProposalById(proposalId);
  if (res.rows.length === 0) {
    return {
      ok: false,
      message: "That request was already resolved — no appointment changes were made.",
      proposal: proposal ?? undefined,
    };
  }

  return {
    ok: true,
    message: "Okay, no changes were made to your appointments.",
    proposal: proposal ?? undefined,
  };
}

export async function getPatientChatHistory(patientId: number): Promise<ChatMessageView[]> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<{
    id: number;
    role: "user" | "assistant";
    content: string;
    proposal_id: number | null;
    metadata_json: ChatMessageMetadata;
    created_at: Date | string;
  }>(
    `SELECT id, role, content, proposal_id, metadata_json, created_at
     FROM chat_messages
     WHERE patient_id = $1
     ORDER BY id ASC
     LIMIT 80`,
    [patientId]
  );

  const proposalIds = Array.from(
    new Set(res.rows.map((r) => r.proposal_id).filter((id): id is number => id !== null))
  );

  const proposalsById = new Map<number, PendingProposalView>();
  if (proposalIds.length > 0) {
    const propRes = await pool.query<DbProposalRow>(
      `SELECT
         p.id, p.patient_id, p.action, p.appointment_id,
         p.doctor_id, d.slug AS doctor_slug, d.name AS doctor_name, d.speciality AS doctor_speciality,
         TO_CHAR(p.old_date, 'YYYY-MM-DD') AS old_date, p.old_time,
         TO_CHAR(p.new_date, 'YYYY-MM-DD') AS new_date, p.new_time,
         p.reason, p.status, p.created_at
       FROM pending_proposals p
       JOIN doctors d ON d.id = p.doctor_id
       WHERE p.id = ANY($1::int[])`,
      [proposalIds]
    );
    for (const row of propRes.rows) {
      proposalsById.set(row.id, mapProposalRow(row));
    }
  }

  return res.rows.map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    proposal: row.proposal_id ? proposalsById.get(row.proposal_id) ?? null : null,
    metadata: row.metadata_json || {},
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function saveChatMessage(
  patientId: number,
  role: "user" | "assistant",
  content: string,
  proposalId?: number | null,
  metadata?: ChatMessageMetadata
): Promise<ChatMessageView> {
  await ensureDbReady();
  const pool = getPool();
  const res = await pool.query<{
    id: number;
    created_at: Date | string;
  }>(
    `INSERT INTO chat_messages (patient_id, role, content, proposal_id, metadata_json)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING id, created_at`,
    [patientId, role, content, proposalId ?? null, JSON.stringify(metadata || {})]
  );

  const proposal = proposalId ? await fetchProposalById(proposalId) : null;
  return {
    id: res.rows[0].id,
    role,
    content,
    proposal,
    metadata: metadata || {},
    createdAt: new Date(res.rows[0].created_at).toISOString(),
  };
}

import {
  cancelPendingProposal,
  confirmPendingProposal,
  findDoctorByQuery,
  getDoctorDayAvailability,
  getPatientAppointments,
  listDoctors,
  proposeBooking,
  proposeCancellation,
  proposeReschedule,
} from "../booking-service";
import { formatFullDate } from "../clinic-time";
import type { AlternativeSlot, PendingProposalView, SessionUser } from "../types";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<
      string,
      {
        type: string;
        description: string;
        enum?: string[];
      }
    >;
    required?: string[];
  };
}

export const CLINIC_TOOLS: ToolDefinition[] = [
  {
    name: "list_doctors",
    description:
      "List all doctors at ShifaCare Family Clinic with their speciality, working days, and working hours.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_my_appointments",
    description:
      "Retrieve the currently logged-in patient's own appointments (active BOOKED and CANCELLED). Never returns any other patient's data.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_available_slots",
    description:
      "Check real database availability for a specific doctor on a specific date (YYYY-MM-DD). Returns open slots, whether the clinic or doctor is working that day, and nearest real free alternatives.",
    parameters: {
      type: "object",
      properties: {
        doctor: {
          type: "string",
          description:
            "Doctor slug, name, or speciality (e.g. 'nadia', 'Dr. Nadia Rehman', 'kashif', 'dentist', 'amna', 'paediatrician').",
        },
        date: {
          type: "string",
          description: "Target date in YYYY-MM-DD format (e.g. '2026-12-18').",
        },
        preferred_time: {
          type: "string",
          description: "Optional preferred time like '11:00' or '16:00' to rank nearest alternatives.",
        },
      },
      required: ["doctor", "date"],
    },
  },
  {
    name: "propose_booking",
    description:
      "Validate and prepare a NEW appointment booking confirmation card for the logged-in patient. Does NOT save to appointments until the patient confirms.",
    parameters: {
      type: "object",
      properties: {
        doctor: {
          type: "string",
          description: "Doctor slug, name, or speciality (e.g. 'nadia', 'kashif', 'amna').",
        },
        date: {
          type: "string",
          description: "Booking date in YYYY-MM-DD format.",
        },
        time: {
          type: "string",
          description: "Slot start time in 24-hour HH:MM format (e.g. '11:00', '16:00').",
        },
        notes: {
          type: "string",
          description: "Optional short note (e.g. 'For my child' or 'Routine checkup').",
        },
      },
      required: ["doctor", "date", "time"],
    },
  },
  {
    name: "propose_reschedule",
    description:
      "Validate and prepare a RESCHEDULE confirmation card for one of the logged-in patient's existing booked appointments. Does NOT modify the database until the patient confirms.",
    parameters: {
      type: "object",
      properties: {
        appointment_id: {
          type: "number",
          description: "The numeric ID of the patient's existing BOOKED appointment from get_my_appointments.",
        },
        new_date: {
          type: "string",
          description: "New date in YYYY-MM-DD format.",
        },
        new_time: {
          type: "string",
          description: "New slot start time in 24-hour HH:MM format (e.g. '11:00').",
        },
      },
      required: ["appointment_id", "new_date", "new_time"],
    },
  },
  {
    name: "propose_cancellation",
    description:
      "Prepare a CANCELLATION confirmation card for one of the logged-in patient's existing booked appointments. Does NOT cancel until the patient confirms.",
    parameters: {
      type: "object",
      properties: {
        appointment_id: {
          type: "number",
          description: "The numeric ID of the patient's existing BOOKED appointment.",
        },
        reason: {
          type: "string",
          description: "Optional short reason for cancelling.",
        },
      },
      required: ["appointment_id"],
    },
  },
  {
    name: "resolve_pending_proposal",
    description:
      "ONLY use when the patient explicitly replies YES/CONFIRM or NO/CANCEL to an active pending proposal shown in a PREVIOUS turn. Never call this for a proposal created in the current turn.",
    parameters: {
      type: "object",
      properties: {
        proposal_id: {
          type: "number",
          description: "ID of the active PENDING proposal from the previous turn.",
        },
        decision: {
          type: "string",
          enum: ["CONFIRM", "CANCEL"],
          description: "CONFIRM to commit the appointment change, or CANCEL to keep existing schedule unchanged.",
        },
      },
      required: ["proposal_id", "decision"],
    },
  },
];

export interface ToolExecutionAccumulator {
  createdProposal: PendingProposalView | null;
  createdProposalIdsThisTurn: Set<number>;
  resolvedProposal: PendingProposalView | null;
  appointmentMutated: boolean;
  alternatives: AlternativeSlot[];
  steps: string[];
}

export async function executeClinicTool(
  toolName: string,
  args: Record<string, unknown>,
  patient: SessionUser,
  acc: ToolExecutionAccumulator,
  emitStatus: (msg: string) => void
): Promise<unknown> {
  if (toolName === "list_doctors") {
    const step = "Checking ShifaCare clinic doctors and schedules...";
    emitStatus(step);
    acc.steps.push(step);
    const doctors = await listDoctors();
    return {
      doctors: doctors.map((d) => ({
        slug: d.slug,
        name: d.name,
        speciality: d.speciality,
        working_days: d.daysLabel,
        working_hours: d.hoursLabel,
      })),
    };
  }

  if (toolName === "get_my_appointments") {
    const step = "Checking your current appointments...";
    emitStatus(step);
    acc.steps.push(step);
    const appts = await getPatientAppointments(patient.id);
    return {
      patient: patient.name,
      count: appts.length,
      appointments: appts.map((a) => ({
        appointment_id: a.id,
        doctor_slug: a.doctorSlug,
        doctor_name: a.doctorName,
        speciality: a.doctorSpeciality,
        date: a.slotDate,
        time: a.slotTime,
        full_date_time: a.fullDateTime,
        status: a.status,
        notes: a.notes,
      })),
    };
  }

  if (toolName === "get_available_slots") {
    const doctorRaw = String(args.doctor || "");
    const dateIso = String(args.date || "").trim();
    const preferredTime = args.preferred_time ? String(args.preferred_time) : undefined;
    const doctor = await findDoctorByQuery(doctorRaw);

    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
      ? formatFullDate(dateIso)
      : dateIso;
    const doctorLabel = doctor ? doctor.name : doctorRaw || "the doctor";
    const step = `Checking ${doctorLabel}'s availability on ${displayDate}...`;
    emitStatus(step);
    acc.steps.push(step);

    if (!doctor) {
      return {
        ok: false,
        error: `Doctor "${doctorRaw}" not found. Available doctors: Dr. Nadia Rehman (General Physician), Dr. Kashif Mir (Dentist), Dr. Amna Farooq (Paediatrician).`,
      };
    }

    const avail = await getDoctorDayAvailability(doctor, dateIso, preferredTime);
    if (avail.nearestAlternatives.length > 0) {
      acc.alternatives = avail.nearestAlternatives;
    }

    return {
      doctor_slug: avail.doctor.slug,
      doctor_name: avail.doctor.name,
      speciality: avail.doctor.speciality,
      working_days: avail.doctor.daysLabel,
      working_hours: avail.doctor.hoursLabel,
      requested_date: avail.date,
      requested_full_date: avail.fullDate,
      is_available_day: avail.isAvailableDay,
      status_code: avail.reasonCode,
      message: avail.reasonMessage,
      free_slots_on_requested_date: avail.availableSlots,
      booked_slots_on_requested_date: avail.bookedSlots,
      nearest_free_alternatives: avail.nearestAlternatives.map((alt) => ({
        date: alt.date,
        time: alt.time,
        full_date_time: alt.fullDateTime,
      })),
    };
  }

  if (toolName === "propose_booking") {
    const doctorRaw = String(args.doctor || "");
    const dateIso = String(args.date || "").trim();
    const timeRaw = String(args.time || "").trim();
    const notes = args.notes ? String(args.notes) : undefined;

    const doctor = await findDoctorByQuery(doctorRaw);
    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
      ? formatFullDate(dateIso)
      : dateIso;
    const step = `Checking ${doctor ? doctor.name : doctorRaw}'s availability on ${displayDate} at ${timeRaw}...`;
    emitStatus(step);
    acc.steps.push(step);

    const res = await proposeBooking(patient.id, doctorRaw, dateIso, timeRaw, notes);
    if (!res.ok) {
      if (res.alternatives && res.alternatives.length > 0) {
        acc.alternatives = res.alternatives;
      }
      return {
        ok: false,
        error_code: res.errorCode,
        message: res.message,
        nearest_free_alternatives: (res.alternatives || []).map((alt) => ({
          date: alt.date,
          time: alt.time,
          full_date_time: alt.fullDateTime,
        })),
      };
    }

    acc.createdProposal = res.proposal!;
    acc.createdProposalIdsThisTurn.add(res.proposal!.id);
    acc.alternatives = []; // Clear alternatives when a valid confirmation card is proposed
    return {
      ok: true,
      confirmation_required: true,
      proposal_id: res.proposal!.id,
      action: "BOOK",
      doctor_name: res.proposal!.doctorName,
      new_slot: res.proposal!.newFullDateTime,
      message:
        "Booking proposal created. Database has NOT been modified yet. Ask the patient to confirm with Confirm/Cancel buttons or Yes/No.",
    };
  }

  if (toolName === "propose_reschedule") {
    const appointmentId = Number(args.appointment_id);
    const newDate = String(args.new_date || "").trim();
    const newTime = String(args.new_time || "").trim();

    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(newDate)
      ? formatFullDate(newDate)
      : newDate;
    const step = `Validating reschedule slot for ${displayDate} at ${newTime}...`;
    emitStatus(step);
    acc.steps.push(step);

    const res = await proposeReschedule(patient.id, appointmentId, newDate, newTime);
    if (!res.ok) {
      if (res.alternatives && res.alternatives.length > 0) {
        acc.alternatives = res.alternatives;
      }
      return {
        ok: false,
        error_code: res.errorCode,
        message: res.message,
        nearest_free_alternatives: (res.alternatives || []).map((alt) => ({
          date: alt.date,
          time: alt.time,
          full_date_time: alt.fullDateTime,
        })),
      };
    }

    acc.createdProposal = res.proposal!;
    acc.createdProposalIdsThisTurn.add(res.proposal!.id);
    acc.alternatives = [];
    return {
      ok: true,
      confirmation_required: true,
      proposal_id: res.proposal!.id,
      action: "RESCHEDULE",
      doctor_name: res.proposal!.doctorName,
      old_slot: res.proposal!.oldFullDateTime,
      new_slot: res.proposal!.newFullDateTime,
      message:
        "Reschedule proposal created. Database has NOT been modified yet. Ask the patient to confirm moving from old_slot to new_slot.",
    };
  }

  if (toolName === "propose_cancellation") {
    const appointmentId = Number(args.appointment_id);
    const reason = args.reason ? String(args.reason) : undefined;
    const step = "Preparing appointment cancellation confirmation...";
    emitStatus(step);
    acc.steps.push(step);

    const res = await proposeCancellation(patient.id, appointmentId, reason);
    if (!res.ok) {
      return { ok: false, error_code: res.errorCode, message: res.message };
    }

    acc.createdProposal = res.proposal!;
    acc.createdProposalIdsThisTurn.add(res.proposal!.id);
    acc.alternatives = [];
    return {
      ok: true,
      confirmation_required: true,
      proposal_id: res.proposal!.id,
      action: "CANCEL",
      doctor_name: res.proposal!.doctorName,
      old_slot: res.proposal!.oldFullDateTime,
      message:
        "Cancellation proposal created. Database has NOT been modified yet. Ask the patient to confirm cancellation.",
    };
  }

  if (toolName === "resolve_pending_proposal") {
    const proposalId = Number(args.proposal_id);
    const decision = String(args.decision || "").toUpperCase();

    // Hard architectural safeguard: NEVER allow confirming a proposal created in the SAME turn!
    if (acc.createdProposalIdsThisTurn.has(proposalId)) {
      return {
        ok: false,
        error:
          "Cannot confirm a proposal in the same turn it was created. Wait for the patient's explicit confirmation first.",
      };
    }

    if (decision === "CONFIRM") {
      const step = "Confirming and saving your appointment in ShifaCare schedule...";
      emitStatus(step);
      acc.steps.push(step);

      const res = await confirmPendingProposal(proposalId, patient);
      if (res.ok) {
        acc.resolvedProposal = res.proposal ?? null;
        acc.appointmentMutated = true;
        acc.alternatives = [];
      } else if (res.alternatives && res.alternatives.length > 0) {
        acc.alternatives = res.alternatives;
      }
      return {
        ok: res.ok,
        error_code: res.errorCode,
        message: res.message,
        nearest_free_alternatives: (res.alternatives || []).map((alt) => ({
          date: alt.date,
          time: alt.time,
          full_date_time: alt.fullDateTime,
        })),
      };
    }

    const step = "Cancelling pending request (keeping appointments unchanged)...";
    emitStatus(step);
    acc.steps.push(step);
    const res = await cancelPendingProposal(proposalId, patient);
    acc.resolvedProposal = res.proposal ?? null;
    return {
      ok: res.ok,
      message: res.message,
    };
  }

  return { ok: false, error: `Unknown tool "${toolName}"` };
}

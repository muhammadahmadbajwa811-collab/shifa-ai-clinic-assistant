export type UserRole = "PATIENT" | "RECEPTION" | "DOCTOR";

export type AppointmentStatus = "BOOKED" | "CANCELLED";

export type ProposalAction = "BOOK" | "RESCHEDULE" | "CANCEL";

export type ProposalStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  doctorId: number | null;
}

export interface ClinicDateInfo {
  todayIso: string; // e.g. "2026-12-15"
  nowTime: string; // e.g. "09:00"
  timezone: string; // e.g. "Asia/Karachi"
  shortDisplay: string; // e.g. "Tue 15 Dec 2026"
  fullDisplay: string; // e.g. "Tuesday 15 December 2026"
  headerLabel: string; // e.g. "Clinic date: Tue 15 Dec 2026"
}

export interface DoctorInfo {
  id: number;
  slug: string;
  name: string;
  speciality: string;
  workingDays: number[]; // 1=Mon ... 5=Fri
  startHour: number;
  endHour: number;
  daysLabel: string;
  hoursLabel: string;
  initials: string;
  accentColor: string;
}

export interface AppointmentView {
  id: number;
  doctorId: number;
  doctorSlug: string;
  doctorName: string;
  doctorSpeciality: string;
  patientId: number;
  patientName: string;
  patientEmail: string;
  slotDate: string; // YYYY-MM-DD
  slotTime: string; // HH:MM
  fullDateTime: string; // "Thursday 17 December 2026 at 11:00"
  shortDateTime: string; // "Thu 17 Dec 2026, 11:00"
  status: AppointmentStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AlternativeSlot {
  doctorSlug: string;
  doctorName: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  label: string; // "Fri 18 Dec • 11:30"
  fullDateTime: string; // "Friday 18 December 2026 at 11:30"
}

export interface PendingProposalView {
  id: number;
  patientId: number;
  action: ProposalAction;
  appointmentId: number | null;
  doctorId: number;
  doctorSlug: string;
  doctorName: string;
  doctorSpeciality: string;
  oldDate: string | null;
  oldTime: string | null;
  oldFullDateTime: string | null;
  oldShortDateTime: string | null;
  newDate: string | null;
  newTime: string | null;
  newFullDateTime: string | null;
  newShortDateTime: string | null;
  reason: string | null;
  status: ProposalStatus;
  createdAt: string;
}

export interface ChatMessageMetadata {
  alternatives?: AlternativeSlot[];
  isEmergency?: boolean;
  steps?: string[];
  providerUsed?: string;
}

export interface ChatMessageView {
  id: number;
  role: "user" | "assistant";
  content: string;
  proposal: PendingProposalView | null;
  metadata: ChatMessageMetadata;
  createdAt: string;
}

export interface ChangeLogView {
  id: number;
  appointmentId: number | null;
  action: "BOOKED" | "RESCHEDULED" | "CANCELLED";
  doctorName: string;
  patientName: string;
  oldSlotLabel: string | null;
  newSlotLabel: string | null;
  actorName: string;
  actorRole: string;
  summary: string;
  createdAt: string;
}

"use client";

import { useState } from "react";
import { CalendarDays, Clock, RefreshCw, Stethoscope, UserRound } from "lucide-react";
import type { AppointmentView, ClinicDateInfo, DoctorInfo } from "@/lib/types";

interface DoctorDashboardProps {
  doctor: DoctorInfo;
  clinicDate: ClinicDateInfo;
  initialAppointments: AppointmentView[];
}

export function DoctorDashboard({
  doctor,
  clinicDate,
  initialAppointments,
}: DoctorDashboardProps) {
  const [appointments, setAppointments] = useState<AppointmentView[]>(initialAppointments);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/appointments");
      if (res.ok) {
        const d = await res.json();
        setAppointments(d.appointments || []);
      }
    } finally {
      setRefreshing(false);
    }
  }

  const booked = appointments.filter((a) => a.status === "BOOKED");

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-soft"
            style={{ backgroundColor: doctor.accentColor }}
          >
            {doctor.initials}
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
              <Stethoscope className="h-3 w-3" /> {doctor.speciality}
            </span>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
              {doctor.name}
            </h1>
            <p className="font-mono text-xs text-slate-500">
              Schedule: {doctor.daysLabel} • {doctor.hoursLabel} • {clinicDate.shortDisplay}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh Schedule
        </button>
      </div>

      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Upcoming Booked Appointments ({booked.length})
          </h2>
        </div>

        {booked.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No active bookings right now
            </p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {booked.map((appt) => (
              <div
                key={appt.id}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-clinic-700" />
                    <span className="text-sm font-bold text-slate-900">
                      {appt.patientName}
                    </span>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    BOOKED
                  </span>
                </div>
                <p className="mt-2 flex items-center gap-1.5 font-mono text-xs font-semibold text-clinic-800">
                  <Clock className="h-3.5 w-3.5" />
                  {appt.fullDateTime}
                </p>
                {appt.notes && (
                  <p className="mt-1.5 text-xs text-slate-500">Note: {appt.notes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

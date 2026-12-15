import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getDoctorAppointments,
  getPatientAppointments,
  getReceptionAppointments,
} from "@/lib/booking-service";
import { getClinicDateInfo } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);

    if (user.role === "PATIENT") {
      // Strictly returns ONLY the logged-in patient's appointments
      const appointments = await getPatientAppointments(user.id);
      return NextResponse.json({ appointments, clinicDate: getClinicDateInfo() });
    }

    if (user.role === "DOCTOR") {
      if (!user.doctorId) {
        return NextResponse.json({ appointments: [], clinicDate: getClinicDateInfo() });
      }
      const date = searchParams.get("date") || undefined;
      const appointments = await getDoctorAppointments(user.doctorId, date);
      return NextResponse.json({ appointments, clinicDate: getClinicDateInfo() });
    }

    // RECEPTION sees all appointments with filters
    const appointments = await getReceptionAppointments({
      doctorSlug: searchParams.get("doctor") || undefined,
      date: searchParams.get("date") || undefined,
      status: searchParams.get("status") || undefined,
      search: searchParams.get("search") || undefined,
    });
    return NextResponse.json({ appointments, clinicDate: getClinicDateInfo() });
  } catch (err) {
    console.error("[GET /api/appointments]", err);
    return NextResponse.json(
      { error: "Failed to load appointments." },
      { status: 500 }
    );
  }
}

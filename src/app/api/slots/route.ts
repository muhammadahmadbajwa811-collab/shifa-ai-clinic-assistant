import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getScheduleMatrixForDate } from "@/lib/booking-service";
import { getClinicTodayIso, isValidIsoDate } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role === "PATIENT") {
    return NextResponse.json(
      { error: "Access denied. Only reception and doctors can view full clinic slot boards." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const rawDate = searchParams.get("date") || getClinicTodayIso();
    const dateIso = isValidIsoDate(rawDate) ? rawDate : getClinicTodayIso();

    const doctorIdFilter =
      user.role === "DOCTOR" && user.doctorId ? user.doctorId : undefined;
    const matrix = await getScheduleMatrixForDate(dateIso, doctorIdFilter);

    return NextResponse.json({ date: dateIso, matrix });
  } catch (err) {
    console.error("[GET /api/slots]", err);
    return NextResponse.json({ error: "Failed to load slot availability." }, { status: 500 });
  }
}

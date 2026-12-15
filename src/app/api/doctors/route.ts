import { NextResponse } from "next/server";
import { listDoctors } from "@/lib/booking-service";
import { getClinicDateInfo } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const doctors = await listDoctors();
    return NextResponse.json({
      doctors,
      clinicDate: getClinicDateInfo(),
    });
  } catch (err) {
    console.error("[GET /api/doctors]", err);
    return NextResponse.json(
      { error: "Unable to load clinic doctors right now." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { resetDemoData } from "@/lib/db";
import { getChangeLogs, getReceptionAppointments } from "@/lib/booking-service";
import { getClinicDateInfo } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "RECEPTION") {
    return NextResponse.json(
      { error: "Only the reception account can reset demo data." },
      { status: 403 }
    );
  }

  try {
    await resetDemoData();
    const [appointments, logs] = await Promise.all([
      getReceptionAppointments(),
      getChangeLogs(80),
    ]);

    return NextResponse.json({
      ok: true,
      message:
        "Demo data reset complete. All chats and changes were cleared and the 3 seeded appointments have been restored.",
      appointments,
      logs,
      clinicDate: getClinicDateInfo(),
    });
  } catch (err) {
    console.error("[POST /api/reception/reset]", err);
    return NextResponse.json(
      { error: "Failed to reset demo data. Please check database connection." },
      { status: 500 }
    );
  }
}

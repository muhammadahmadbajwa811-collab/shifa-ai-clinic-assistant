import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getChangeLogs } from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "RECEPTION") {
    return NextResponse.json({ error: "Reception access required." }, { status: 403 });
  }

  try {
    const logs = await getChangeLogs(80);
    return NextResponse.json({ logs });
  } catch (err) {
    console.error("[GET /api/reception/logs]", err);
    return NextResponse.json({ error: "Failed to load change history." }, { status: 500 });
  }
}

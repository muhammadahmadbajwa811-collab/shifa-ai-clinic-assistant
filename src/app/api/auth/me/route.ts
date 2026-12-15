import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({
    user,
    clinicDate: getClinicDateInfo(),
  });
}

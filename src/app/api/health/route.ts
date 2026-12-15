import { NextResponse } from "next/server";
import { getClinicDateInfo } from "@/lib/clinic-time";
import { ensureDbReady, getPool } from "@/lib/db";
import { getConfiguredProviders } from "@/lib/ai/router";

export const dynamic = "force-dynamic";

export async function GET() {
  const clinicDate = getClinicDateInfo();
  const aiProviders = getConfiguredProviders().map((p) => ({
    provider: p.id,
    model: p.models[0],
  }));

  let dbOk = false;
  let dbError: string | null = null;

  try {
    await ensureDbReady();
    const pool = getPool();
    await pool.query("SELECT 1");
    dbOk = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database connection failed";
  }

  return NextResponse.json(
    {
      status: dbOk && aiProviders.length > 0 ? "ok" : "degraded",
      clinicDate,
      database: { connected: dbOk, error: dbError },
      ai: {
        configured: aiProviders.length > 0,
        providers: aiProviders,
      },
    },
    { status: dbOk ? 200 : 503 }
  );
}

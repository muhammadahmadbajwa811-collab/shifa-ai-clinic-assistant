import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUser, setSessionCookie } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(1, "Please enter your password."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid login input." },
        { status: 400 }
      );
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      return NextResponse.json(
        {
          error:
            "Invalid email or password. Please use one of the demo accounts with password Demo123!",
        },
        { status: 401 }
      );
    }

    await setSessionCookie(user);
    return NextResponse.json({
      user,
      clinicDate: getClinicDateInfo(),
    });
  } catch (err) {
    console.error("[POST /api/auth/login]", err);
    const msg =
      err instanceof Error && err.message.includes("DATABASE_URL")
        ? err.message
        : "Unable to sign in right now. Please check database connectivity.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

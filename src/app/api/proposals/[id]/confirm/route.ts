import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  confirmPendingProposal,
  getPatientAppointments,
  saveChatMessage,
} from "@/lib/booking-service";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "PATIENT") {
    return NextResponse.json(
      { error: "Only logged-in patients can confirm their proposals." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId) || proposalId <= 0) {
    return NextResponse.json({ error: "Invalid confirmation ID." }, { status: 400 });
  }

  try {
    const result = await confirmPendingProposal(proposalId, user);
    const appointments = await getPatientAppointments(user.id);

    const savedMsg = await saveChatMessage(
      user.id,
      "assistant",
      result.message,
      null,
      result.alternatives && result.alternatives.length > 0
        ? { alternatives: result.alternatives }
        : {}
    );

    const status = result.ok
      ? 200
      : result.errorCode === "ALREADY_BOOKED"
      ? 409
      : 400;

    return NextResponse.json(
      {
        ok: result.ok,
        errorCode: result.errorCode,
        message: result.message,
        proposal: result.proposal ?? null,
        assistantMessage: savedMsg,
        appointments,
        alternatives: result.alternatives ?? [],
      },
      { status }
    );
  } catch (err) {
    console.error("[POST /api/proposals/[id]/confirm]", err);
    return NextResponse.json(
      { error: "Something went wrong while confirming your appointment. Please try again." },
      { status: 500 }
    );
  }
}

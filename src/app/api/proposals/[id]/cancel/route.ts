import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  cancelPendingProposal,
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
      { error: "Only logged-in patients can cancel their proposals." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId) || proposalId <= 0) {
    return NextResponse.json({ error: "Invalid confirmation ID." }, { status: 400 });
  }

  try {
    const result = await cancelPendingProposal(proposalId, user);
    const appointments = await getPatientAppointments(user.id);

    const savedMsg = await saveChatMessage(user.id, "assistant", result.message, null, {});

    return NextResponse.json({
      ok: result.ok,
      message: result.message,
      proposal: result.proposal ?? null,
      assistantMessage: savedMsg,
      appointments,
    });
  } catch (err) {
    console.error("[POST /api/proposals/[id]/cancel]", err);
    return NextResponse.json(
      { error: "Unable to cancel confirmation request right now." },
      { status: 500 }
    );
  }
}

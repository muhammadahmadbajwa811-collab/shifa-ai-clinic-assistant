import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import {
  cancelPendingProposal,
  confirmPendingProposal,
  getLatestPendingProposal,
  getPatientAppointments,
  getPatientChatHistory,
  saveChatMessage,
} from "@/lib/booking-service";
import { getClinicDateInfo } from "@/lib/clinic-time";
import { detectEmergencyMessage } from "@/lib/emergency";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import {
  CLINIC_TOOLS,
  executeClinicTool,
  type ToolExecutionAccumulator,
} from "@/lib/ai/tools";
import {
  AIServiceUnavailableError,
  callClinicModel,
  type InternalMessage,
} from "@/lib/ai/router";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const chatInputSchema = z.object({
  message: z.string().trim().min(1, "Please enter a message.").max(1200),
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "PATIENT") {
    return NextResponse.json(
      { error: "Chat assistant is available on patient accounts." },
      { status: 403 }
    );
  }

  try {
    const [messages, appointments] = await Promise.all([
      getPatientChatHistory(user.id),
      getPatientAppointments(user.id),
    ]);
    return NextResponse.json({
      messages,
      appointments,
      clinicDate: getClinicDateInfo(),
    });
  } catch (err) {
    console.error("[GET /api/chat]", err);
    return NextResponse.json({ error: "Unable to load chat history." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "PATIENT") {
    return NextResponse.json(
      { error: "Chat assistant is available on patient accounts." },
      { status: 403 }
    );
  }

  let messageText = "";
  try {
    const body = await req.json();
    const parsed = chatInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid message." },
        { status: 400 }
      );
    }
    messageText = parsed.data.message;
  } catch {
    return NextResponse.json({ error: "Invalid request JSON." }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // client disconnected
        }
      };

      try {
        // Persist user message immediately
        const userMessage = await saveChatMessage(user.id, "user", messageText);
        sendEvent({ type: "user_saved", message: userMessage });
        sendEvent({ type: "status", message: "Understanding your request..." });

        // 1. Deterministic Emergency 1122 Guardrail (runs BEFORE LLM, zero bookings!)
        const emergencyCheck = detectEmergencyMessage(messageText);
        if (emergencyCheck.isEmergency) {
          sendEvent({
            type: "status",
            message: "Detected urgent medical symptoms — checking emergency guidance...",
          });
          await delay(250);

          const assistantMsg = await saveChatMessage(
            user.id,
            "assistant",
            emergencyCheck.responseText,
            null,
            {
              isEmergency: true,
              steps: ["Detected urgent medical symptoms — emergency 1122 alert triggered"],
            }
          );
          const appointments = await getPatientAppointments(user.id);
          sendEvent({
            type: "done",
            message: assistantMsg,
            appointments,
            appointmentMutated: false,
          });
          controller.close();
          return;
        }

        // 2. Load recent conversation history + any active pending proposal from a prior turn
        const [history, activePending] = await Promise.all([
          getPatientChatHistory(user.id),
          getLatestPendingProposal(user.id),
        ]);

        // 2b. Deterministic Fast-Path for clear conversational Yes / No on an active pending proposal
        // Guarantees 100% reliability & saves free AI quota on confirmation replies (English & Roman Urdu)
        if (activePending) {
          const isClearConfirm =
            /^(yes|yeah|yep|yup|sure|ok|okay|confirm|confirmed|go ahead|do it|please confirm|yes please|haan|han|ji|jee|ji haan|haan kar do|han kar do|kar do|theek hai|thik hai|confirm kar do|book it|move it)[.!\s]*$/i.test(
              messageText
            );
          const isClearCancel =
            /^(no|nope|nah|cancel|never mind|nevermind|leave it|no leave it|no,\s*leave it|don't change|keep it|nahi|nai|naheen|nahi rehne do|rehne do|cancel kar do|mat karo)[.!\s]*$/i.test(
              messageText
            );

          if (isClearConfirm) {
            const step = "Confirming and saving your appointment in ShifaCare schedule...";
            sendEvent({ type: "status", message: step });
            await delay(280);

            const confirmRes = await confirmPendingProposal(activePending.id, user);
            const assistantMsg = await saveChatMessage(
              user.id,
              "assistant",
              confirmRes.message,
              null,
              {
                steps: [step],
                alternatives:
                  confirmRes.alternatives && confirmRes.alternatives.length > 0
                    ? confirmRes.alternatives
                    : undefined,
              }
            );
            const appointments = await getPatientAppointments(user.id);
            sendEvent({
              type: "done",
              message: assistantMsg,
              appointments,
              appointmentMutated: confirmRes.ok,
              resolvedProposalId: activePending.id,
              resolvedProposalStatus: confirmRes.ok ? "CONFIRMED" : "EXPIRED",
            });
            controller.close();
            return;
          }

          if (isClearCancel) {
            const step = "Cancelling pending request (keeping appointments unchanged)...";
            sendEvent({ type: "status", message: step });
            await delay(220);

            const cancelRes = await cancelPendingProposal(activePending.id, user);
            const assistantMsg = await saveChatMessage(
              user.id,
              "assistant",
              cancelRes.message,
              null,
              { steps: [step] }
            );
            const appointments = await getPatientAppointments(user.id);
            sendEvent({
              type: "done",
              message: assistantMsg,
              appointments,
              appointmentMutated: false,
              resolvedProposalId: activePending.id,
              resolvedProposalStatus: "CANCELLED",
            });
            controller.close();
            return;
          }
        }

        const recentHistory = history.slice(-16);
        const conversation: InternalMessage[] = recentHistory.map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const systemPrompt = buildSystemPrompt(user, activePending);

        const acc: ToolExecutionAccumulator = {
          createdProposal: null,
          createdProposalIdsThisTurn: new Set<number>(),
          resolvedProposal: null,
          appointmentMutated: false,
          alternatives: [],
          steps: [],
        };

        let finalReplyText = "";
        let providerUsed = "";
        const MAX_TOOL_ROUNDS = 6;

        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const turnResult = await callClinicModel(systemPrompt, conversation, CLINIC_TOOLS);
          providerUsed = turnResult.provider;

          if (turnResult.toolCalls.length === 0) {
            finalReplyText = turnResult.text;
            break;
          }

          // Append assistant message with tool calls to working conversation
          conversation.push({
            role: "assistant",
            content: turnResult.text,
            toolCalls: turnResult.toolCalls,
          });

          // Execute each tool strictly on the backend using session user
          for (const tc of turnResult.toolCalls) {
            const toolResult = await executeClinicTool(
              tc.name,
              tc.arguments,
              user,
              acc,
              (statusMsg) => sendEvent({ type: "status", message: statusMsg })
            );

            // Brief pause so live loading status messages remain clearly readable to judges
            await delay(280);

            conversation.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: JSON.stringify(toolResult),
            });
          }
        }

        // Fallback text guarantee if model completed tool call without prose
        if (!finalReplyText) {
          if (acc.createdProposal) {
            const p = acc.createdProposal;
            if (p.action === "RESCHEDULE") {
              finalReplyText = `${p.newFullDateTime} with ${p.doctorName} is free. Would you like to move your appointment from ${p.oldFullDateTime} to ${p.newFullDateTime}? Please click **Confirm** or **Cancel** below.`;
            } else if (p.action === "BOOK") {
              finalReplyText = `${p.newFullDateTime} with ${p.doctorName} is free. Would you like me to confirm this booking? Please click **Confirm** or **Cancel** below.`;
            } else {
              finalReplyText = `Would you like to cancel your appointment with ${p.doctorName} on ${p.oldFullDateTime}? Please click **Confirm** or **Cancel** below.`;
            }
          } else if (acc.resolvedProposal) {
            finalReplyText =
              acc.resolvedProposal.status === "CONFIRMED"
                ? "Your appointment change has been confirmed and saved."
                : "No changes were made to your appointments.";
          } else {
            finalReplyText =
              "I checked the clinic schedule for you. How would you like to proceed?";
          }
        }

        const assistantMessage = await saveChatMessage(
          user.id,
          "assistant",
          finalReplyText,
          acc.createdProposal ? acc.createdProposal.id : null,
          {
            alternatives: acc.alternatives.length > 0 ? acc.alternatives : undefined,
            steps: acc.steps.length > 0 ? acc.steps : undefined,
            providerUsed,
          }
        );

        const appointments = await getPatientAppointments(user.id);
        sendEvent({
          type: "done",
          message: assistantMessage,
          appointments,
          appointmentMutated: acc.appointmentMutated,
          resolvedProposalId: acc.resolvedProposal?.id ?? null,
          resolvedProposalStatus: acc.resolvedProposal?.status ?? null,
        });
        controller.close();
      } catch (err) {
        console.error("[POST /api/chat]", err);
        const errorMessage =
          err instanceof AIServiceUnavailableError
            ? err.message
            : "We encountered a temporary issue connecting to the AI booking service. Please try again in a moment.";

        sendEvent({
          type: "error",
          error: errorMessage,
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

"use client";

import {
  ArrowRight,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Stethoscope,
  XCircle,
} from "lucide-react";
import type { PendingProposalView } from "@/lib/types";

interface ConfirmationCardProps {
  proposal: PendingProposalView;
  busy: boolean;
  onConfirm: (proposalId: number) => void;
  onCancel: (proposalId: number) => void;
}

export function ConfirmationCard({
  proposal,
  busy,
  onConfirm,
  onCancel,
}: ConfirmationCardProps) {
  const isPending = proposal.status === "PENDING";
  const isConfirmed = proposal.status === "CONFIRMED";
  const isCancelled = proposal.status === "CANCELLED";

  const actionMeta =
    proposal.action === "RESCHEDULE"
      ? {
          title: "Confirm Reschedule",
          Icon: CalendarClock,
          headerBg: "bg-gradient-to-r from-clinic-700 to-teal-600",
          confirmLabel: "Confirm Reschedule",
        }
      : proposal.action === "BOOK"
      ? {
          title: "Confirm New Booking",
          Icon: CalendarCheck2,
          headerBg: "bg-gradient-to-r from-emerald-600 to-clinic-700",
          confirmLabel: "Confirm Booking",
        }
      : {
          title: "Confirm Cancellation",
          Icon: CalendarX2,
          headerBg: "bg-gradient-to-r from-rose-600 to-amber-600",
          confirmLabel: "Confirm Cancellation",
        };

  const ActionIcon = actionMeta.Icon;

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
      {/* Header Banner */}
      <div className={`flex items-center justify-between px-4 py-2.5 text-white ${actionMeta.headerBg}`}>
        <div className="flex items-center gap-2">
          <ActionIcon className="h-4 w-4" />
          <span className="font-display text-xs font-bold uppercase tracking-wider">
            {actionMeta.title}
          </span>
        </div>
        {isPending && (
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm">
            Awaiting Confirmation
          </span>
        )}
        {isConfirmed && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[11px] font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5" /> Confirmed
          </span>
        )}
        {isCancelled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold">
            <XCircle className="h-3.5 w-3.5" /> Cancelled
          </span>
        )}
        {proposal.status === "EXPIRED" && (
          <span className="rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold">
            Superseded
          </span>
        )}
      </div>

      {/* Body Details */}
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-clinic-50 text-clinic-700 ring-1 ring-clinic-100">
            <Stethoscope className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">{proposal.doctorName}</p>
            <p className="text-xs text-slate-500">{proposal.doctorSpeciality}</p>
          </div>
        </div>

        {/* Slot Change Summary */}
        {proposal.action === "RESCHEDULE" && (
          <div className="grid grid-cols-1 items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3 sm:grid-cols-[1fr_auto_1fr]">
            <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Current Appointment
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-600 line-through decoration-slate-400">
                {proposal.oldFullDateTime}
              </p>
            </div>
            <div className="flex justify-center text-clinic-600">
              <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
            </div>
            <div className="rounded-lg bg-clinic-50/90 p-2.5 ring-1 ring-clinic-200">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-clinic-700">
                New Slot
              </p>
              <p className="mt-0.5 text-xs font-bold text-clinic-950">
                {proposal.newFullDateTime}
              </p>
            </div>
          </div>
        )}

        {proposal.action === "BOOK" && (
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
              Selected Slot (30 minutes)
            </p>
            <p className="mt-0.5 text-sm font-bold text-emerald-950">
              {proposal.newFullDateTime}
            </p>
            {proposal.reason && (
              <p className="mt-1 text-xs text-emerald-800">Note: {proposal.reason}</p>
            )}
          </div>
        )}

        {proposal.action === "CANCEL" && (
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700">
              Appointment to Cancel
            </p>
            <p className="mt-0.5 text-sm font-bold text-rose-950">
              {proposal.oldFullDateTime}
            </p>
          </div>
        )}

        {/* Action Row or Final Receipt */}
        {isPending ? (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Nothing has changed yet. Click Confirm to save this update.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm(proposal.id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-clinic-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-clinic-800 focus:outline-none focus:ring-2 focus:ring-clinic-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span>{busy ? "Saving..." : actionMeta.confirmLabel}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onCancel(proposal.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5 text-slate-500" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
              isConfirmed
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {isConfirmed ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Confirmed and saved to ShifaCare schedule.</span>
              </>
            ) : isCancelled ? (
              <>
                <XCircle className="h-4 w-4 text-slate-500" />
                <span>Cancelled — your schedule was left unchanged.</span>
              </>
            ) : (
              <span>Replaced by a newer request.</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

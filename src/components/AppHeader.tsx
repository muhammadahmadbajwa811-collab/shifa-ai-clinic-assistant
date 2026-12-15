"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
} from "lucide-react";
import type { ClinicDateInfo, SessionUser } from "@/lib/types";

interface AppHeaderProps {
  user: SessionUser;
  clinicDate: ClinicDateInfo;
}

export function AppHeader({ user, clinicDate }: AppHeaderProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const roleBadge =
    user.role === "RECEPTION"
      ? {
          label: "Reception Admin",
          classes: "bg-indigo-50 text-indigo-700 border-indigo-200",
          Icon: ShieldCheck,
        }
      : user.role === "DOCTOR"
      ? {
          label: "Doctor Portal",
          classes: "bg-sky-50 text-sky-700 border-sky-200",
          Icon: Stethoscope,
        }
      : {
          label: "Patient",
          classes: "bg-clinic-50 text-clinic-800 border-clinic-200",
          Icon: UserRound,
        };

  const RoleIcon = roleBadge.Icon;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-clinic-600 to-clinic-800 text-white shadow-soft">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                ShifaCare
              </span>
              <span className="rounded-full bg-clinic-50 px-2 py-0.5 text-[11px] font-semibold text-clinic-700 ring-1 ring-inset ring-clinic-200">
                Shifa AI
              </span>
            </div>
            <p className="hidden text-xs text-slate-500 sm:block">
              Family Clinic, Islamabad
            </p>
          </div>
        </div>

        {/* Fixed Clinic Date Pill (Required visibly on screen) */}
        <div
          className="flex items-center gap-2 rounded-full border border-clinic-200 bg-clinic-50/90 px-3.5 py-1.5 text-xs font-semibold text-clinic-900 shadow-sm"
          title="Fixed demo clock configured via CLINIC_TODAY"
        >
          <CalendarDays className="h-4 w-4 text-clinic-700" />
          <span>{clinicDate.headerLabel}</span>
          <span className="hidden items-center gap-1 border-l border-clinic-200 pl-2 font-mono text-[11px] text-clinic-700 sm:inline-flex">
            <Clock className="h-3 w-3" />
            {clinicDate.nowTime} PKT
          </span>
        </div>

        {/* User Profile & Logout */}
        <div className="flex items-center gap-3">
          <div className="hidden text-right md:block">
            <p className="text-sm font-semibold leading-tight text-slate-900">
              {user.name}
            </p>
            <p className="font-mono text-[11px] text-slate-500">{user.email}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${roleBadge.classes}`}
          >
            <RoleIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{roleBadge.label}</span>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

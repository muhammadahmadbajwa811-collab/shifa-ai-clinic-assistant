"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
  AlertCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import type { ClinicDateInfo } from "@/lib/types";
import { CLINIC_DOCTORS } from "@/lib/schedule";

interface LoginClientProps {
  clinicDate: ClinicDateInfo;
}

const DEMO_ACCOUNTS = [
  {
    group: "Reception (Admin)",
    items: [
      {
        email: "reception@shifacare.example",
        label: "Reception Desk",
        hint: "All bookings • Change log • Reset",
        badge: "Admin",
      },
    ],
  },
  {
    group: "Patients",
    items: [
      {
        email: "bilal@shifacare.example",
        label: "Bilal Hassan",
        hint: "Dr. Nadia • Thu 17 Dec, 11:00",
        badge: "Booked",
      },
      {
        email: "usama@shifacare.example",
        label: "Usama Tariq",
        hint: "Dr. Kashif • Wed 16 Dec, 16:00",
        badge: "Booked",
      },
      {
        email: "rabia@shifacare.example",
        label: "Rabia Anwar",
        hint: "Dr. Amna (child) • Thu 17 Dec, 11:00",
        badge: "Booked",
      },
      {
        email: "hira@shifacare.example",
        label: "Hira Siddiqui",
        hint: "No appointments at start",
        badge: "New",
      },
    ],
  },
  {
    group: "Doctors (Bonus View)",
    items: [
      {
        email: "nadia@shifacare.example",
        label: "Dr. Nadia Rehman",
        hint: "General Physician",
        badge: "Doctor",
      },
      {
        email: "kashif@shifacare.example",
        label: "Dr. Kashif Mir",
        hint: "Dentist",
        badge: "Doctor",
      },
      {
        email: "amna@shifacare.example",
        label: "Dr. Amna Farooq",
        hint: "Paediatrician",
        badge: "Doctor",
      },
    ],
  },
];

export function LoginClient({ clinicDate }: LoginClientProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed. Please check your credentials.");
        return;
      }

      const role = data.user?.role;
      if (role === "RECEPTION") {
        router.push("/reception");
      } else if (role === "DOCTOR") {
        router.push("/doctor");
      } else {
        router.push("/patient");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitCredentials(email, password);
  }

  function fillAndSignIn(demoEmail: string) {
    setEmail(demoEmail);
    setPassword("Demo123!");
    submitCredentials(demoEmail, "Demo123!");
  }

  return (
    <div className="min-h-screen bg-[#F4F8F7]">
      <div className="mx-auto grid min-h-screen max-w-7xl grid-cols-1 lg:grid-cols-12">
        {/* Left Clinical Showcase */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0B4F4A] via-[#0F766E] to-[#0D5C63] p-8 text-white lg:col-span-5 lg:p-12">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-400/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-emerald-300/15 blur-3xl" />

          <div className="relative space-y-8">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-md">
                  <Sparkles className="h-5 w-5 text-teal-200" />
                </div>
                <div>
                  <h1 className="font-display text-xl font-bold tracking-tight">
                    ShifaCare Family Clinic
                  </h1>
                  <p className="text-xs text-teal-100/80">Islamabad • Shifa AI Concierge</p>
                </div>
              </div>
            </div>

            {/* Required Fixed Clinic Date Display */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <CalendarDays className="h-4 w-4 text-teal-200" />
              <span>{clinicDate.headerLabel}</span>
              <span className="border-l border-white/25 pl-2 font-mono text-[11px] text-teal-100">
                {clinicDate.nowTime} PKT
              </span>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                Book & reschedule in plain language.
              </h2>
              <p className="max-w-md text-sm leading-relaxed text-teal-50/85">
                Chat naturally in English or Roman Urdu. Shifa AI checks live doctor
                schedules in real time, asks for your explicit confirmation, and
                guarantees zero double bookings.
              </p>
            </div>

            {/* Clinic Doctors Schedule Card */}
            <div className="space-y-2.5 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-teal-100">
                <span className="flex items-center gap-1.5">
                  <Stethoscope className="h-3.5 w-3.5" /> Clinic Doctors & Hours
                </span>
                <span className="font-mono text-[10px] text-teal-200">30-min slots</span>
              </div>
              <div className="divide-y divide-white/10">
                {CLINIC_DOCTORS.map((doc) => (
                  <div
                    key={doc.slug}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{doc.name}</p>
                      <p className="text-xs text-teal-100/75">{doc.speciality}</p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-teal-100">
                      <p className="font-semibold">{doc.daysLabel}</p>
                      <p className="text-teal-200/80">{doc.hoursLabel}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="pt-1 text-[11px] text-teal-100/75">
                Closed Saturday & Sunday • Last bookable slot starts 30 min before closing
              </p>
            </div>
          </div>

          <div className="relative mt-8 flex flex-wrap items-center gap-4 border-t border-white/15 pt-5 text-xs text-teal-100/80">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              Database-enforced slot locking
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
              Strict patient privacy
            </span>
          </div>
        </div>

        {/* Right Sign-In & Quick Demo Accounts */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7 lg:p-14">
          <div className="mx-auto w-full max-w-xl space-y-7">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Sign in to ShifaCare
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter any demo account below or click a quick-access card to log in immediately.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={handleFormSubmit}
              className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card"
            >
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Email address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="bilal@shifacare.example"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-clinic-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-clinic-500/10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Demo123!"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-clinic-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-clinic-500/10"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-clinic-700 px-5 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-clinic-800 focus:outline-none focus:ring-4 focus:ring-clinic-500/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign in</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            {/* Quick Demo Account Access */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Demo Accounts (Click to Sign In)
                </h3>
                <span className="rounded-md bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                  Password: Demo123!
                </span>
              </div>

              <div className="space-y-3">
                {DEMO_ACCOUNTS.map((section) => (
                  <div key={section.group} className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500">{section.group}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {section.items.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          disabled={loading}
                          onClick={() => fillAndSignIn(acc.email)}
                          className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left transition hover:border-clinic-400 hover:bg-clinic-50/40 hover:shadow-soft disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <UserRound className="h-3.5 w-3.5 shrink-0 text-clinic-700" />
                              <span className="truncate text-xs font-bold text-slate-900">
                                {acc.label}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                              {acc.email}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {acc.hint}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition group-hover:bg-clinic-100 group-hover:text-clinic-800">
                            {acc.badge}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 text-[11px] text-slate-400">
              <span>Built by Vibe Coders (IH-S77FAK) • UET Lahore</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> Infinity Hack &apos;26
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";
import {
  getChangeLogs,
  getReceptionAppointments,
  listDoctors,
} from "@/lib/booking-service";
import { AppHeader } from "@/components/AppHeader";
import { ReceptionDashboard } from "@/components/ReceptionDashboard";

export const dynamic = "force-dynamic";

export default async function ReceptionPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "PATIENT") redirect("/patient");
  if (user.role === "DOCTOR") redirect("/doctor");

  const clinicDate = getClinicDateInfo();
  const [doctors, appointments, logs] = await Promise.all([
    listDoctors(),
    getReceptionAppointments(),
    getChangeLogs(80),
  ]);

  return (
    <div className="min-h-screen">
      <AppHeader user={user} clinicDate={clinicDate} />
      <main>
        <ReceptionDashboard
          clinicDate={clinicDate}
          doctors={doctors}
          initialAppointments={appointments}
          initialLogs={logs}
        />
      </main>
    </div>
  );
}

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";
import {
  getPatientAppointments,
  getPatientChatHistory,
  listDoctors,
} from "@/lib/booking-service";
import { AppHeader } from "@/components/AppHeader";
import { PatientWorkspace } from "@/components/PatientWorkspace";

export const dynamic = "force-dynamic";

export default async function PatientPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "RECEPTION") redirect("/reception");
  if (user.role === "DOCTOR") redirect("/doctor");

  const clinicDate = getClinicDateInfo();
  const [appointments, messages, doctors] = await Promise.all([
    getPatientAppointments(user.id),
    getPatientChatHistory(user.id),
    listDoctors(),
  ]);

  return (
    <div className="min-h-screen">
      <AppHeader user={user} clinicDate={clinicDate} />
      <main>
        <PatientWorkspace
          user={user}
          clinicDate={clinicDate}
          initialAppointments={appointments}
          initialMessages={messages}
          doctors={doctors}
        />
      </main>
    </div>
  );
}

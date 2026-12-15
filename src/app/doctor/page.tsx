import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";
import { getDoctorAppointments, listDoctors } from "@/lib/booking-service";
import { AppHeader } from "@/components/AppHeader";
import { DoctorDashboard } from "@/components/DoctorDashboard";

export const dynamic = "force-dynamic";

export default async function DoctorPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "PATIENT") redirect("/patient");
  if (user.role === "RECEPTION") redirect("/reception");

  const clinicDate = getClinicDateInfo();
  const doctors = await listDoctors();
  const doctor = doctors.find((d) => d.id === user.doctorId) ?? doctors[0];
  const appointments = doctor ? await getDoctorAppointments(doctor.id) : [];

  return (
    <div className="min-h-screen">
      <AppHeader user={user} clinicDate={clinicDate} />
      <main>
        <DoctorDashboard
          doctor={doctor}
          clinicDate={clinicDate}
          initialAppointments={appointments}
        />
      </main>
    </div>
  );
}

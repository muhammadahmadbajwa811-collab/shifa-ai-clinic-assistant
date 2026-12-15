import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getClinicDateInfo } from "@/lib/clinic-time";
import { LoginClient } from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) {
    if (user.role === "RECEPTION") redirect("/reception");
    if (user.role === "DOCTOR") redirect("/doctor");
    redirect("/patient");
  }

  return <LoginClient clinicDate={getClinicDateInfo()} />;
}

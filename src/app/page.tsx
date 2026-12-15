import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "RECEPTION") {
    redirect("/reception");
  }
  if (user.role === "DOCTOR") {
    redirect("/doctor");
  }
  redirect("/patient");
}

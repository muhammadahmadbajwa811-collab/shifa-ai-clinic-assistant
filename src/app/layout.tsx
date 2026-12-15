import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shifa AI — ShifaCare Family Clinic Booking Assistant",
  description:
    "AI-powered appointment concierge for ShifaCare Family Clinic, Islamabad. Check real doctor schedules, reschedule with confirmation, and prevent double bookings.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#F4F8F7] font-sans text-slate-900 antialiased selection:bg-clinic-200 selection:text-clinic-950">
        {children}
      </body>
    </html>
  );
}

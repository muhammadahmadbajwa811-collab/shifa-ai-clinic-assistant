# Shifa AI — ShifaCare Family Clinic Booking Assistant

Built for **The Infinity Hack '26** (15 December 2026).

- **Team Name**: Vibe Coders
- **Team ID**: `IH-S77FAK`
- **University**: UET Lahore
- **Team Members**:
  - Muhammad Ahmad
  - Muhammad Ahmad Bajwa
  - Ilsa Javaid
  - Noor Fatima
- **Live Demo Link**: `[PASTE_YOUR_VERCEL_PRODUCTION_URL_HERE]`
- **Demo Video Link**: `[PASTE_YOUR_GOOGLE_DRIVE_PUBLIC_VIDEO_URL_HERE]`

---

## Overview

**Shifa AI** is a full-stack AI Clinic Appointment Booking Assistant for **ShifaCare Family Clinic, Islamabad**. Patients chat in plain English or **Roman Urdu** (e.g., *"I'm busy the day after tomorrow, can we move my appointment to Friday, same time?"* or *"Parson busy hoon, Friday kar do"*).

### Core Architectural Principle
> **The AI only understands requests and decides which backend tool to invoke. All availability checks, double-booking prevention, confirmation locking, privacy enforcement, and database persistence are strictly executed by backend code and PostgreSQL.**

---

## Key Features

- **Natural Language + Roman Urdu Chat Concierge**: Understands relative dates (`today/aaj`, `tomorrow/kal`, `day after tomorrow/parson`, `Friday/jumma`, `next Monday`), conversational follow-ups (`"Yes"`, `"11:30 is fine"`, `"No, leave it"`, `"Haan kar do"`, `"Nahi rehne do"`), and doctor aliases (`dentist`, `GP`, `paediatrician`, `bachay ka doctor`).
- **Live Streaming Progress Indicators (SSE)**: Displays real-time step-by-step backend status while working (e.g., *"Checking Dr. Nadia Rehman's availability on Friday 18 December 2026..."*).
- **Two-Phase Confirmation Architecture**: Every booking, reschedule, or cancellation creates a `PENDING` proposal first and displays an interactive **Confirmation Card** (with Old → New details and **Confirm** / **Cancel** buttons). Nothing changes in PostgreSQL until explicit confirmation.
- **Database-Enforced Double-Booking Lock**: Backend validates working days, hours, 30-min intervals, and live availability, reinforced by a PostgreSQL partial unique index:
  ```sql
  CREATE UNIQUE INDEX idx_unique_active_booking
    ON appointments (doctor_id, slot_date, slot_time)
    WHERE status = 'BOOKED';
  ```
  When a slot is taken, the system blocks double booking, never reveals who booked it, and offers real nearest free slots as clickable chips.
- **Safety & Privacy Guardrails**:
  - **Session-bound tools**: Every tool reads `patientId` strictly from the signed HTTP-only session cookie — prompt injections asking for another patient's data are architecturally impossible.
  - **Emergency 1122 Fast-Path**: Deterministic English + Roman Urdu detector + AI guardrail immediately instructs patients with chest pain / breathing difficulty to call **1122** or visit the nearest emergency department without booking.
  - **No Medical Advice**: Strictly refuses diagnosis, medicine names, or dosages.
- **Reception Command Center + Change History Audit Feed**:
  - View all appointments with filters by **Doctor**, **Date**, **Status**, and **Patient Search**.
  - **Doctor Slot Availability Grid**: Visual 30-min slot board showing `BOOKED` vs `FREE` slots per doctor & date.
  - **Live Change History**: Tracks every booking, reschedule (`from old slot to new slot by patient`), and cancellation.
  - **Reset Demo Data Button**: Atomically deletes all chats, proposals, logs, and appointments and restores the exact 3 seeded bookings.
- **Doctor Portal (Bonus)**: Doctor demo logins display their dedicated upcoming schedule.
- **Multi-Provider AI Failover**: Automatically fails over across **Google Gemini → Groq → OpenRouter** if any free-tier key hits a rate limit.

---

## Tech Stack

- **Frontend & Backend**: Next.js 15 (App Router, React 19, TypeScript, Tailwind CSS)
- **Database**: PostgreSQL (`pg` / `node-postgres`, hosted on Neon / Supabase)
- **Authentication**: HMAC-SHA256 signed HTTP-only cookies + Node `crypto.scryptSync` password hashing
- **AI Layer**: Native multi-provider tool-calling router (Google Gemini `gemini-2.5-flash` / Groq `llama-3.3-70b-versatile` / OpenRouter `:free`) with SSE streaming
- **Deployment**: Vercel (Production, Deployment Protection disabled)

---

## Demo Logins (Password for ALL: `Demo123!`)

| Email | Password | Role | Seeded State |
|---|---|---|---|
| `reception@shifacare.example` | `Demo123!` | Reception (Admin) | Views all appointments + Change History + Reset button |
| `bilal@shifacare.example` | `Demo123!` | Patient — Bilal Hassan | Dr. Nadia Rehman — Thu 17 Dec 2026, 11:00 (`BOOKED`) |
| `usama@shifacare.example` | `Demo123!` | Patient — Usama Tariq | Dr. Kashif Mir — Wed 16 Dec 2026, 16:00 (`BOOKED`) |
| `rabia@shifacare.example` | `Demo123!` | Patient — Rabia Anwar | Dr. Amna Farooq — Thu 17 Dec 2026, 11:00 (`BOOKED`, for her child) |
| `hira@shifacare.example` | `Demo123!` | Patient — Hira Siddiqui | No appointments at start |
| `nadia@shifacare.example` | `Demo123!` | Doctor — Dr. Nadia Rehman | Doctor schedule screen |
| `kashif@shifacare.example` | `Demo123!` | Doctor — Dr. Kashif Mir | Doctor schedule screen |
| `amna@shifacare.example` | `Demo123!` | Doctor — Dr. Amna Farooq | Doctor schedule screen |

**Fixed Clinic Date**: `CLINIC_TODAY=2026-12-15` (`09:00 Asia/Karachi`), displayed on every screen as `Clinic date: Tue 15 Dec 2026`.

---

## Environment Variables (`.env.example`)

Never commit `.env` or `.env.local`. Configure these variables locally and in Vercel Project Settings:

- `CLINIC_TODAY` — Single date setting for the clinic clock (default `2026-12-15`)
- `CLINIC_NOW_TIME` — Clinic reference time (default `09:00`)
- `CLINIC_TIMEZONE` — Clinic timezone (default `Asia/Karachi`)
- `AUTH_SECRET` — Random 32+ character string for HMAC session signing
- `DATABASE_URL` — PostgreSQL connection string (Neon / Supabase / Aiven)
- `GEMINI_API_KEY` — Google AI Studio API key (Primary AI)
- `GEMINI_MODEL` — Optional override (default `gemini-2.5-flash`)
- `GROQ_API_KEY` — Groq API key (Backup #1 AI)
- `GROQ_MODEL` — Optional override (default `llama-3.3-70b-versatile`)
- `OPENROUTER_API_KEY` — OpenRouter API key (Backup #2 AI)
- `OPENROUTER_MODEL` — Optional override (default `meta-llama/llama-3.3-70b-instruct:free`)

---

## Local Setup & Run Commands

```bash
# 1. Install dependencies
npm install

# 2. Create local env file from template and add DATABASE_URL + AI key(s)
cp .env.example .env.local

# 3. Run unit tests for clinic schedule, date rules, and emergency guardrails
npm run test:core

# 4. Start development server (schema & seed data initialize automatically!)
npm run dev

# 5. Production build check
npm run build && npm run start
```

---

## Architecture Quick-Reference (For Judge Q&A)

1. **Single Fixed Date Source**: `src/lib/clinic-time.ts` reads `CLINIC_TODAY` once and dynamically computes the 14-day English + Roman Urdu relative calendar anchor injected into the AI prompt.
2. **Zero AI Direct DB Writes**: `src/lib/ai/tools.ts` only exposes read-only tools (`list_doctors`, `get_my_appointments`, `get_available_slots`) and proposal tools (`propose_booking`, `propose_reschedule`, `propose_cancellation`). Furthermore, `resolve_pending_proposal` physically blocks confirming any proposal created in the same turn.
3. **Race-Condition Proof Double-Booking Lock**: `confirmPendingProposal` in `src/lib/booking-service.ts` runs inside a PostgreSQL transaction (`BEGIN ... FOR UPDATE ... COMMIT`) guarded by a partial `UNIQUE` index on `(doctor_id, slot_date, slot_time) WHERE status = 'BOOKED'`.
4. **Live SSE Progress**: `src/app/api/chat/route.ts` streams Server-Sent Events before every backend tool execution so the UI renders exact live status messages while checking schedules.

---

## Known Limitations

- Free-tier LLM APIs (Gemini, Groq, OpenRouter) have daily/per-minute quotas; our multi-provider failover router mitigates rate limits automatically when multiple keys are supplied.
- Designed as an MVP for fixed demo accounts without self-service patient signup, SMS/email reminders, or payment integration.

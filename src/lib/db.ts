import { Pool, type PoolClient } from "pg";
import crypto from "crypto";
import { CLINIC_DOCTORS } from "./schedule";

declare global {
  // eslint-disable-next-line no-var
  var __shifaPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __shifaDbInitPromise: Promise<void> | undefined;
}

export function hashPasswordSync(password: string): string {
  const salt = "shifacare-static-seed-salt-v1";
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordSync(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  const candidate = crypto.scryptSync(password, salt, 32);
  const existing = Buffer.from(hexHash, "hex");
  if (candidate.length !== existing.length) return false;
  return crypto.timingSafeEqual(candidate, existing);
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Please add your PostgreSQL connection string (Neon/Supabase) to .env.local or Vercel Environment Variables."
    );
  }

  if (!globalThis.__shifaPgPool) {
    const connStr = process.env.DATABASE_URL;
    const isLocal =
      connStr.includes("localhost") ||
      connStr.includes("127.0.0.1") ||
      connStr.includes("sslmode=disable");

    const pool = new Pool({
      connectionString: connStr,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 25000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
    });
    pool.on("error", (err) => {
      console.warn("[DB Pool] Idle client error (will auto-reconnect):", err.message);
    });
    globalThis.__shifaPgPool = pool;
  }

  return globalThis.__shifaPgPool;
}

export interface DemoUserSeed {
  email: string;
  name: string;
  role: "RECEPTION" | "PATIENT" | "DOCTOR";
  doctorSlug?: string;
}

export const DEMO_USERS: DemoUserSeed[] = [
  { email: "reception@shifacare.example", name: "Reception Desk", role: "RECEPTION" },
  { email: "bilal@shifacare.example", name: "Bilal Hassan", role: "PATIENT" },
  { email: "usama@shifacare.example", name: "Usama Tariq", role: "PATIENT" },
  { email: "rabia@shifacare.example", name: "Rabia Anwar", role: "PATIENT" },
  { email: "hira@shifacare.example", name: "Hira Siddiqui", role: "PATIENT" },
  { email: "nadia@shifacare.example", name: "Dr. Nadia Rehman", role: "DOCTOR", doctorSlug: "nadia" },
  { email: "kashif@shifacare.example", name: "Dr. Kashif Mir", role: "DOCTOR", doctorSlug: "kashif" },
  { email: "amna@shifacare.example", name: "Dr. Amna Farooq", role: "DOCTOR", doctorSlug: "amna" },
];

export const SEEDED_APPOINTMENTS = [
  {
    patientEmail: "bilal@shifacare.example",
    doctorSlug: "nadia",
    slotDate: "2026-12-17",
    slotTime: "11:00",
    notes: "General checkup",
  },
  {
    patientEmail: "usama@shifacare.example",
    doctorSlug: "kashif",
    slotDate: "2026-12-16",
    slotTime: "16:00",
    notes: "Dental consultation",
  },
  {
    patientEmail: "rabia@shifacare.example",
    doctorSlug: "amna",
    slotDate: "2026-12-17",
    slotTime: "11:00",
    notes: "For her child",
  },
] as const;

async function createSchema(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS doctors (
      id SERIAL PRIMARY KEY,
      slug VARCHAR(40) UNIQUE NOT NULL,
      name VARCHAR(120) NOT NULL,
      speciality VARCHAR(120) NOT NULL,
      working_days INTEGER[] NOT NULL,
      start_hour INTEGER NOT NULL,
      end_hour INTEGER NOT NULL,
      days_label VARCHAR(60) NOT NULL,
      hours_label VARCHAR(60) NOT NULL,
      initials VARCHAR(6) NOT NULL,
      accent_color VARCHAR(20) NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email VARCHAR(160) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name VARCHAR(120) NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('PATIENT', 'RECEPTION', 'DOCTOR')),
      doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id SERIAL PRIMARY KEY,
      doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slot_date DATE NOT NULL,
      slot_time VARCHAR(5) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED', 'CANCELLED')),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_booking
      ON appointments (doctor_id, slot_date, slot_time)
      WHERE status = 'BOOKED';

    CREATE INDEX IF NOT EXISTS idx_appointments_patient
      ON appointments (patient_id, slot_date, slot_time);

    CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date
      ON appointments (doctor_id, slot_date, status);

    CREATE TABLE IF NOT EXISTS pending_proposals (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action VARCHAR(20) NOT NULL CHECK (action IN ('BOOK', 'RESCHEDULE', 'CANCEL')),
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
      old_date DATE,
      old_time VARCHAR(5),
      new_date DATE,
      new_time VARCHAR(5),
      reason TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      proposal_id INTEGER REFERENCES pending_proposals(id) ON DELETE SET NULL,
      metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_chat_messages_patient
      ON chat_messages (patient_id, id);

    CREATE TABLE IF NOT EXISTS change_logs (
      id SERIAL PRIMARY KEY,
      appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
      action VARCHAR(20) NOT NULL CHECK (action IN ('BOOKED', 'RESCHEDULED', 'CANCELLED')),
      doctor_name VARCHAR(120) NOT NULL,
      patient_name VARCHAR(120) NOT NULL,
      old_slot_label TEXT,
      new_slot_label TEXT,
      actor_name VARCHAR(120) NOT NULL,
      actor_role VARCHAR(30) NOT NULL,
      summary TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function upsertDoctorsAndUsers(client: PoolClient): Promise<{
  doctorIdsBySlug: Map<string, number>;
  userIdsByEmail: Map<string, number>;
}> {
  const doctorIdsBySlug = new Map<string, number>();

  for (const doc of CLINIC_DOCTORS) {
    const res = await client.query<{ id: number }>(
      `INSERT INTO doctors (slug, name, speciality, working_days, start_hour, end_hour, days_label, hours_label, initials, accent_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         speciality = EXCLUDED.speciality,
         working_days = EXCLUDED.working_days,
         start_hour = EXCLUDED.start_hour,
         end_hour = EXCLUDED.end_hour,
         days_label = EXCLUDED.days_label,
         hours_label = EXCLUDED.hours_label,
         initials = EXCLUDED.initials,
         accent_color = EXCLUDED.accent_color
       RETURNING id`,
      [
        doc.slug,
        doc.name,
        doc.speciality,
        doc.workingDays,
        doc.startHour,
        doc.endHour,
        doc.daysLabel,
        doc.hoursLabel,
        doc.initials,
        doc.accentColor,
      ]
    );
    doctorIdsBySlug.set(doc.slug, res.rows[0].id);
  }

  const demoPasswordHash = hashPasswordSync("Demo123!");
  const userIdsByEmail = new Map<string, number>();

  for (const u of DEMO_USERS) {
    const doctorId = u.doctorSlug ? doctorIdsBySlug.get(u.doctorSlug) ?? null : null;
    const res = await client.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, name, role, doctor_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         name = EXCLUDED.name,
         role = EXCLUDED.role,
         doctor_id = EXCLUDED.doctor_id
       RETURNING id`,
      [u.email.toLowerCase(), demoPasswordHash, u.name, u.role, doctorId]
    );
    userIdsByEmail.set(u.email.toLowerCase(), res.rows[0].id);
  }

  return { doctorIdsBySlug, userIdsByEmail };
}

async function insertSeedAppointments(
  client: PoolClient,
  doctorIdsBySlug: Map<string, number>,
  userIdsByEmail: Map<string, number>
): Promise<void> {
  for (const appt of SEEDED_APPOINTMENTS) {
    const doctorId = doctorIdsBySlug.get(appt.doctorSlug);
    const patientId = userIdsByEmail.get(appt.patientEmail);
    if (!doctorId || !patientId) continue;

    await client.query(
      `INSERT INTO appointments (doctor_id, patient_id, slot_date, slot_time, status, notes)
       VALUES ($1, $2, $3::date, $4, 'BOOKED', $5)`,
      [doctorId, patientId, appt.slotDate, appt.slotTime, appt.notes]
    );
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!globalThis.__shifaDbInitPromise) {
    globalThis.__shifaDbInitPromise = (async () => {
      const pool = getPool();
      const client = await pool.connect();
      try {
        await createSchema(client);
        const existingUsers = await client.query<{ count: string }>(
          "SELECT COUNT(*)::text AS count FROM users"
        );
        if (Number(existingUsers.rows[0]?.count || "0") === 0) {
          await client.query("BEGIN");
          const { doctorIdsBySlug, userIdsByEmail } = await upsertDoctorsAndUsers(client);
          await insertSeedAppointments(client, doctorIdsBySlug, userIdsByEmail);
          await client.query("COMMIT");
        }
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // ignore rollback error if not in tx
        }
        globalThis.__shifaDbInitPromise = undefined;
        throw err;
      } finally {
        client.release();
      }
    })();
  }
  return globalThis.__shifaDbInitPromise;
}

/**
 * Atomic Reset Demo Data required by Challenge Pack Section 3:
 * Deletes all appointments, chats, pending proposals and change logs,
 * and restores the exact 3 seeded BOOKED appointments.
 */
export async function resetDemoData(): Promise<void> {
  await ensureDbReady();
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM chat_messages");
    await client.query("DELETE FROM change_logs");
    await client.query("DELETE FROM pending_proposals");
    await client.query("DELETE FROM appointments");

    const { doctorIdsBySlug, userIdsByEmail } = await upsertDoctorsAndUsers(client);
    await insertSeedAppointments(client, doctorIdsBySlug, userIdsByEmail);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

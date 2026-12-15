import crypto from "crypto";
import { cookies } from "next/headers";
import { ensureDbReady, getPool, verifyPasswordSync } from "./db";
import type { SessionUser, UserRole } from "./types";

const SESSION_COOKIE_NAME = "shifacare_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "shifacare-default-dev-secret-change-in-prod-2026";
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createSessionToken(user: SessionUser): string {
  const payload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, sig] = parts;
  const expectedSig = signPayload(payloadB64);

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      id: number;
      email: string;
      name: string;
      role: UserRole;
      doctorId: number | null;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      doctorId: parsed.doctorId ?? null,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);
  if (!session) return null;

  // Verify user still exists in DB (handles fresh DB reset seamlessly)
  try {
    await ensureDbReady();
    const pool = getPool();
    const res = await pool.query<{
      id: number;
      email: string;
      name: string;
      role: UserRole;
      doctor_id: number | null;
    }>("SELECT id, email, name, role, doctor_id FROM users WHERE email = $1", [
      session.email.toLowerCase(),
    ]);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      doctorId: row.doctor_id,
    };
  } catch {
    return session;
  }
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function authenticateUser(
  emailRaw: string,
  password: string
): Promise<SessionUser | null> {
  await ensureDbReady();
  const email = emailRaw.trim().toLowerCase();
  if (!email || !password) return null;

  const pool = getPool();
  const res = await pool.query<{
    id: number;
    email: string;
    password_hash: string;
    name: string;
    role: UserRole;
    doctor_id: number | null;
  }>(
    "SELECT id, email, password_hash, name, role, doctor_id FROM users WHERE email = $1",
    [email]
  );

  if (res.rows.length === 0) return null;
  const user = res.rows[0];
  if (!verifyPasswordSync(password, user.password_hash)) return null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    doctorId: user.doctor_id,
  };
}

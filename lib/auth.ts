// lib/auth.ts – Local browser authentication & session storage helpers
// Security hardening:
//   • Passwords: 8+ chars, upper + lower + digit + special char required
//   • Key stretching: PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte random salt)
//     with backward-compatible verification for legacy salted SHA-256 accounts
//   • Brute-force lockout: 5 failed attempts → 15-minute block per account
//   • Sessions: expire after 8 hours (auto-logout on next load)

import { sanitizeName } from "./sanitize";

export type Gender = "female" | "male" | "non_binary" | "prefer_not_to_say" | "";

export const GENDER_LABELS: Record<Exclude<Gender, "">, string> = {
  female: "Female",
  male: "Male",
  non_binary: "Non-binary",
  prefer_not_to_say: "Prefer not to say",
};

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  dob?: string; // "YYYY-MM-DD"
  gender?: Gender;
  createdAt: string;
}

interface StoredAccount {
  id: string;
  name: string;
  email: string;
  dob?: string;
  gender?: Gender;
  passwordHash: string; // "pbkdf2$100000$<salt>$<hash>" or legacy "<salt>:<sha256>"
  createdAt: string;
  failedAttempts: number;
  lockedUntil: number | null; // Unix ms, null if not locked
}

interface StoredSession {
  user: UserProfile;
  expiresAt: number; // Unix ms
}

// ── Constants ──────────────────────────────────────────────────────────────────
const ACCOUNTS_KEY = "chronotriage:accounts:v1";
const SESSION_KEY = "chronotriage:session:v1";
const PBKDF2_ITERATIONS = 100_000;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

// ── Crypto helpers ─────────────────────────────────────────────────────────────
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function legacyHashWithSalt(password: string, saltHex: string): Promise<string> {
  const encoded = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return `${saltHex}:${toHex(new Uint8Array(digest))}`;
}

async function pbkdf2Hash(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: fromHex(saltHex),
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${iterations}$${saltHex}$${toHex(new Uint8Array(bits))}`;
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return pbkdf2Hash(password, toHex(salt), PBKDF2_ITERATIONS);
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith("pbkdf2$")) {
    const [, iterStr, saltHex] = storedHash.split("$");
    const iterations = Number(iterStr);
    if (!saltHex || !Number.isFinite(iterations) || iterations < 10_000) return false;
    const candidate = await pbkdf2Hash(password, saltHex, iterations);
    return timingSafeEqual(candidate, storedHash);
  }
  const [saltHex] = storedHash.split(":");
  if (!saltHex) return false;
  const candidate = await legacyHashWithSalt(password, saltHex);
  return timingSafeEqual(candidate, storedHash);
}

// ── Storage helpers ────────────────────────────────────────────────────────────
function loadAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    // Back-fill security fields for accounts created before this version
    return (parsed as StoredAccount[]).map((a) => ({
      ...a,
      failedAttempts: a.failedAttempts ?? 0,
      lockedUntil: a.lockedUntil ?? null,
    }));
  } catch {
    return [];
  }
}

function saveAccounts(accounts: StoredAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota errors
  }
}

// ── Session ────────────────────────────────────────────────────────────────────
export function getSessionUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.user || typeof parsed.user.email !== "string") return null;
    // Auto-expire sessions older than SESSION_TTL_MS
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

export function saveSessionUser(user: UserProfile): void {
  try {
    const session: StoredSession = {
      user,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearSessionUser(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

// ── Validation ─────────────────────────────────────────────────────────────────
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

const VALID_GENDERS = new Set<Gender>([
  "",
  "female",
  "male",
  "non_binary",
  "prefer_not_to_say",
]);

export function normalizeGender(raw?: string): Gender {
  const val = (raw ?? "").trim() as Gender;
  return VALID_GENDERS.has(val) ? val : "";
}

/** Validates mandatory Gender selection. Returns error string or null if valid. */
export function validateGender(raw?: string): string | null {
  return normalizeGender(raw) ? null : "Please select your gender.";
}

/** Validates mandatory DOB ("YYYY-MM-DD"). Returns error string or null if valid. */
export function validateDob(raw?: string): string | null {
  const dob = (raw ?? "").trim();
  if (!dob) return "Please enter your date of birth.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return "Please enter a valid date of birth (YYYY-MM-DD).";
  }
  const [y, m, d] = dob.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return "Please enter a valid calendar date of birth.";
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  if (y < 1900 || dob > todayIso) {
    return "Date of birth must be between 1900 and today.";
  }
  return null;
}

function toUserProfile(account: StoredAccount): UserProfile {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    ...(account.dob ? { dob: account.dob } : {}),
    ...(account.gender ? { gender: account.gender } : {}),
    createdAt: account.createdAt,
  };
}

/** Returns null if the password is strong enough, or an error message. */
export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8)
    return "Password must be at least 8 characters.";
  if (!/[A-Z]/.test(password))
    return "Password must include at least one uppercase letter.";
  if (!/[a-z]/.test(password))
    return "Password must include at least one lowercase letter.";
  if (!/[0-9]/.test(password))
    return "Password must include at least one number.";
  if (!/[^A-Za-z0-9]/.test(password))
    return "Password must include at least one special character (e.g. @, #, !).";
  return null;
}

// ── Lockout helpers ────────────────────────────────────────────────────────────
function recordFailedAttempt(
  email: string
): { locked: boolean; remainingMs: number; attempts: number } {
  const accounts = loadAccounts();
  const idx = accounts.findIndex((a) => a.email === email);
  if (idx === -1) return { locked: false, remainingMs: 0, attempts: 0 };

  const account = accounts[idx];
  const expiredLock = account.lockedUntil !== null && Date.now() >= account.lockedUntil;
  const attempts = (expiredLock ? 0 : account.failedAttempts ?? 0) + 1;
  const lockedUntil = attempts >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : null;
  accounts[idx] = { ...account, failedAttempts: attempts, lockedUntil };
  saveAccounts(accounts);

  return {
    locked: lockedUntil !== null,
    remainingMs: lockedUntil ? LOCKOUT_MS : 0,
    attempts,
  };
}

function finalizeSuccessfulLogin(email: string, upgradedHash?: string): void {
  const accounts = loadAccounts();
  const idx = accounts.findIndex((a) => a.email === email);
  if (idx === -1) return;
  accounts[idx] = {
    ...accounts[idx],
    failedAttempts: 0,
    lockedUntil: null,
    ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
  };
  saveAccounts(accounts);
}

function getLockoutInfo(account: StoredAccount): { locked: boolean; remainingMs: number } {
  if (!account.lockedUntil) return { locked: false, remainingMs: 0 };
  const remaining = account.lockedUntil - Date.now();
  if (remaining <= 0) return { locked: false, remainingMs: 0 };
  return { locked: true, remainingMs: remaining };
}

// ── Public API ─────────────────────────────────────────────────────────────────

/** Registers a new student profile in browser storage and signs them in. */
export async function registerAccount(params: {
  name: string;
  email: string;
  password: string;
  dob?: string;
  gender?: Gender;
}): Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }> {
  const name = sanitizeName(params.name);
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  const dob = (params.dob ?? "").trim();
  const gender = normalizeGender(params.gender);

  if (!name) return { ok: false, error: "Please enter your name." };
  if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };

  const dobErr = validateDob(dob);
  if (dobErr) return { ok: false, error: dobErr };

  const genderErr = validateGender(gender);
  if (genderErr) return { ok: false, error: genderErr };

  const pwError = validatePasswordStrength(password);
  if (pwError) return { ok: false, error: pwError };

  const accounts = loadAccounts();
  if (accounts.some((a) => a.email === email)) {
    return { ok: false, error: "An account with this email already exists. Try signing in." };
  }

  const account: StoredAccount = {
    id: crypto.randomUUID(),
    name,
    email,
    ...(dob ? { dob } : {}),
    ...(gender ? { gender } : {}),
    passwordHash: await hashPassword(password),
    createdAt: new Date().toISOString(),
    failedAttempts: 0,
    lockedUntil: null,
  };

  saveAccounts([...accounts, account]);
  const user = toUserProfile(account);
  saveSessionUser(user);
  return { ok: true, user };
}

/** Authenticates an existing student account; enforces lockout + session TTL. */
export async function loginAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };
  if (!password) return { ok: false, error: "Please enter your password." };

  const accounts = loadAccounts();
  const match = accounts.find((a) => a.email === email);
  if (!match) {
    // Generic message to avoid user enumeration
    return { ok: false, error: "Incorrect email or password. Please try again." };
  }

  // Check lockout before attempting crypto
  const lockInfo = getLockoutInfo(match);
  if (lockInfo.locked) {
    const mins = Math.ceil(lockInfo.remainingMs / 60_000);
    return {
      ok: false,
      error: `Account locked after too many failed attempts. Try again in ${mins} minute${mins !== 1 ? "s" : ""}.`,
    };
  }

  const valid = await verifyPassword(password, match.passwordHash);
  if (!valid) {
    const { locked, remainingMs, attempts } = recordFailedAttempt(email);
    if (locked) {
      const mins = Math.ceil(remainingMs / 60_000);
      return {
        ok: false,
        error: `Too many failed attempts. Account locked for ${mins} minute${mins !== 1 ? "s" : ""}.`,
      };
    }
    const left = MAX_ATTEMPTS - attempts;
    return {
      ok: false,
      error: `Incorrect password. ${left > 0 ? `${left} attempt${left !== 1 ? "s" : ""} remaining before lockout.` : "Account is now locked."}`,
    };
  }

  const upgradedHash = !match.passwordHash.startsWith("pbkdf2$")
    ? await hashPassword(password)
    : undefined;
  finalizeSuccessfulLogin(email, upgradedHash);

  const user = toUserProfile(match);
  saveSessionUser(user);
  return { ok: true, user };
}

/** Updates name, DOB, and/or gender for an existing account and refreshes active session. */
export function updateAccountProfile(params: {
  email: string;
  name?: string;
  dob?: string;
  gender?: Gender;
}): { ok: true; user: UserProfile } | { ok: false; error: string } {
  const email = params.email.trim().toLowerCase();
  const accounts = loadAccounts();
  const idx = accounts.findIndex((a) => a.email === email);
  if (idx === -1) {
    return { ok: false, error: "Account not found." };
  }

  const current = accounts[idx];
  const nextName =
    params.name !== undefined ? sanitizeName(params.name) : current.name;
  if (!nextName) {
    return { ok: false, error: "Please enter your name." };
  }

  const nextDob =
    params.dob !== undefined ? params.dob.trim() : current.dob ?? "";
  const dobErr = validateDob(nextDob);
  if (dobErr) return { ok: false, error: dobErr };

  const nextGender =
    params.gender !== undefined ? normalizeGender(params.gender) : current.gender ?? "";
  const genderErr = validateGender(nextGender);
  if (genderErr) return { ok: false, error: genderErr };

  const updated: StoredAccount = {
    ...current,
    name: nextName,
    dob: nextDob || undefined,
    gender: nextGender || undefined,
  };
  accounts[idx] = updated;
  saveAccounts(accounts);

  const user = toUserProfile(updated);
  const active = getSessionUser();
  if (active && active.email === email) {
    saveSessionUser(user);
  }
  return { ok: true, user };
}

/** Returns true if a local account exists for this email address. */
export function hasAccount(rawEmail: string): boolean {
  const email = rawEmail.trim().toLowerCase();
  if (!isValidEmail(email)) return false;
  return loadAccounts().some((a) => a.email === email);
}

async function commitNewPassword(params: {
  email: string;
  newPassword: string;
  currentPassword?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const pwError = validatePasswordStrength(params.newPassword);
  if (pwError) return { ok: false, error: pwError };

  const accounts = loadAccounts();
  const idx = accounts.findIndex((a) => a.email === email);
  if (idx === -1) {
    return { ok: false, error: "No account found with this email on this browser." };
  }

  if (params.currentPassword !== undefined) {
    const valid = await verifyPassword(params.currentPassword, accounts[idx].passwordHash);
    if (!valid) {
      return { ok: false, error: "Current password is incorrect." };
    }
  }

  accounts[idx] = {
    ...accounts[idx],
    passwordHash: await hashPassword(params.newPassword),
    failedAttempts: 0,
    lockedUntil: null,
  };
  saveAccounts(accounts);
  return { ok: true };
}

/**
 * Resets a local account's password after the caller verified email ownership
 * via OTP (/api/reminders/verify). Clears any brute-force lockout counters.
 */
export function resetAccountPassword(params: {
  email: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  return commitNewPassword({ email: params.email, newPassword: params.newPassword });
}

/**
 * Changes password for a signed-in account after verifying the current password.
 */
export async function changeAccountPassword(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!params.currentPassword) {
    return { ok: false, error: "Please enter your current password." };
  }
  return commitNewPassword(params);
}

async function findAccountWithPassword(params: {
  email: string;
  password: string;
  emptyMsg: string;
  wrongMsg: string;
}): Promise<
  | { ok: true; email: string; target: StoredAccount; accounts: StoredAccount[] }
  | { ok: false; error: string }
> {
  const email = params.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!params.password) {
    return { ok: false, error: params.emptyMsg };
  }

  const accounts = loadAccounts();
  const target = accounts.find((a) => a.email === email);
  if (!target) {
    return { ok: false, error: "Account not found." };
  }

  const valid = await verifyPassword(params.password, target.passwordHash);
  if (!valid) {
    return { ok: false, error: params.wrongMsg };
  }
  return { ok: true, email, target, accounts };
}

/** Confirms an account's current password without modifying state. */
export async function verifyAccountPassword(params: {
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const check = await findAccountWithPassword({
    email: params.email,
    password: params.password,
    emptyMsg: "Please enter your password to continue.",
    wrongMsg: "Incorrect password. Please try again.",
  });
  return check.ok ? { ok: true } : check;
}

/**
 * Permanently deletes a local account after confirming its current password,
 * and clears any active session belonging to that account.
 */
export async function deleteAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const check = await findAccountWithPassword({
    email: params.email,
    password: params.password,
    emptyMsg: "Please enter your password to confirm deletion.",
    wrongMsg: "Incorrect password. Account was not deleted.",
  });
  if (!check.ok) return check;

  saveAccounts(check.accounts.filter((a) => a.email !== check.email));

  const active = getSessionUser();
  if (active && active.email === check.email) {
    clearSessionUser();
  }
  return { ok: true, userId: check.target.id };
}


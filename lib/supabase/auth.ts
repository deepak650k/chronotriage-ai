// lib/supabase/auth.ts – Supabase Auth + profile management with seamless local fallback

import type { User } from "@supabase/supabase-js";
import {
  clearSessionUser,
  hasAccount,
  isValidEmail,
  loginAccount,
  normalizeGender,
  saveSessionUser,
  validateDob,
  validateGender,
  validatePasswordStrength,
  type Gender,
  type UserProfile,
} from "@/lib/auth";
import { sanitizeName } from "@/lib/sanitize";
import { defaultSettings, loadState, saveState } from "@/lib/storage";
import { getSupabaseClient } from "./client";

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  dob: string | null;
  gender: string | null;
  created_at: string;
}

function profileFromAuthUser(authUser: User, row?: Partial<ProfileRow> | null): UserProfile {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    row?.name ?? (typeof meta.name === "string" ? meta.name : "") ?? "";
  const rawEmail = row?.email ?? authUser.email ?? "";
  const rawDob =
    row?.dob ?? (typeof meta.dob === "string" ? meta.dob : "") ?? "";
  const rawGender =
    row?.gender ?? (typeof meta.gender === "string" ? meta.gender : "") ?? "";

  const name = sanitizeName(rawName) || rawEmail.split("@")[0] || "Student";
  const gender = normalizeGender(rawGender);
  const dob = rawDob.trim();

  return {
    id: authUser.id,
    name,
    email: rawEmail.trim().toLowerCase(),
    ...(dob ? { dob } : {}),
    ...(gender ? { gender } : {}),
    createdAt: row?.created_at ?? authUser.created_at ?? new Date().toISOString(),
  };
}

async function upsertProfileRow(profile: UserProfile): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  await client.from("profiles").upsert(
    {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      dob: profile.dob ?? "",
      gender: profile.gender ?? "",
    },
    { onConflict: "id" }
  );
}

async function fetchOrBackfillProfile(authUser: User): Promise<UserProfile> {
  const client = getSupabaseClient();
  if (!client) return profileFromAuthUser(authUser);

  const { data } = await client
    .from("profiles")
    .select("id,name,email,dob,gender,created_at")
    .eq("id", authUser.id)
    .maybeSingle();

  const profile = profileFromAuthUser(authUser, data as ProfileRow | null);
  if (!data) {
    await upsertProfileRow(profile);
  }
  return profile;
}

/** Returns the active Supabase UserProfile if signed in, or null otherwise. */
export async function supabaseGetCurrentUser(): Promise<UserProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;

  const profile = await fetchOrBackfillProfile(data.user);
  saveSessionUser(profile);
  return profile;
}

/** Registers a new account in Supabase Auth (and syncs profile table). */
export async function supabaseRegister(params: {
  name: string;
  email: string;
  password: string;
  dob?: string;
  gender?: Gender;
}): Promise<
  | { ok: true; user: UserProfile; needsEmailConfirmation: boolean }
  | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const name = sanitizeName(params.name);
  const email = params.email.trim().toLowerCase();
  const dob = (params.dob ?? "").trim();
  const gender = normalizeGender(params.gender);

  if (!name) return { ok: false, error: "Please enter your name." };
  if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };

  const dobErr = validateDob(dob);
  if (dobErr) return { ok: false, error: dobErr };

  const genderErr = validateGender(gender);
  if (genderErr) return { ok: false, error: genderErr };

  const pwErr = validatePasswordStrength(params.password);
  if (pwErr) return { ok: false, error: pwErr };

  const { data, error } = await client.auth.signUp({
    email,
    password: params.password,
    options: {
      data: { name, dob, gender },
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already registered") || msg.includes("already exists")) {
      return { ok: false, error: "An account with this email already exists. Sign in instead." };
    }
    return { ok: false, error: error.message };
  }

  if (!data.user) {
    return { ok: false, error: "Could not create account. Please try again." };
  }

  const profile = profileFromAuthUser(data.user);
  const needsEmailConfirmation = !data.session;

  if (!needsEmailConfirmation) {
    await upsertProfileRow(profile);
    saveSessionUser(profile);
  }

  return { ok: true, user: profile, needsEmailConfirmation };
}

/** Signs in via Supabase Auth, seamlessly migrating legacy local browser accounts if needed. */
export async function supabaseLogin(params: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; user: UserProfile; needsEmailConfirmation?: boolean }
  | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const email = params.email.trim().toLowerCase();
  if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };
  if (!params.password) return { ok: false, error: "Please enter your password." };

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: params.password,
  });

  if (!error && data.user) {
    const profile = await fetchOrBackfillProfile(data.user);
    saveSessionUser(profile);
    return { ok: true, user: profile };
  }

  const errMsg = error?.message.toLowerCase() ?? "";
  if (errMsg.includes("email not confirmed")) {
    return {
      ok: false,
      error:
        "Please confirm your email link sent by Supabase before signing in (or disable Confirm email in Supabase Auth settings).",
    };
  }

  // Upgrade existing browser-local account on first Supabase sign-in
  if (errMsg.includes("invalid login credentials") && hasAccount(email)) {
    const localRes = await loginAccount({ email, password: params.password });
    if (localRes.ok) {
      const localSlotState = loadState(localRes.user.id);
      const { data: upData, error: upErr } = await client.auth.signUp({
        email,
        password: params.password,
        options: {
          data: {
            name: localRes.user.name,
            dob: localRes.user.dob ?? "",
            gender: localRes.user.gender ?? "",
          },
        },
      });

      if (!upErr && upData.user && upData.session) {
        const migrated = profileFromAuthUser(upData.user);
        await upsertProfileRow(migrated);
        if (localSlotState.tasks.length > 0 || localSlotState.settings.reminderEmail) {
          saveState(localSlotState, migrated.id);
        }
        saveSessionUser(migrated);
        return { ok: true, user: migrated };
      }
      if (!upErr && upData.user && !upData.session) {
        return {
          ok: true,
          user: localRes.user,
          needsEmailConfirmation: true,
        };
      }
      return { ok: true, user: localRes.user };
    }
    return localRes;
  }

  return { ok: false, error: error?.message ?? "Invalid login credentials." };
}

/** Updates name, DOB, and gender in Supabase profile & Auth metadata. */
export async function supabaseUpdateProfile(params: {
  userId: string;
  email: string;
  name?: string;
  dob?: string;
  gender?: Gender;
  createdAt?: string;
}): Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const name = params.name !== undefined ? sanitizeName(params.name) : "";
  if (!name) return { ok: false, error: "Please enter your name." };

  const dob = (params.dob ?? "").trim();
  const dobErr = validateDob(dob);
  if (dobErr) return { ok: false, error: dobErr };

  const gender = normalizeGender(params.gender);
  const genderErr = validateGender(gender);
  if (genderErr) return { ok: false, error: genderErr };

  const { data, error } = await client.auth.updateUser({
    data: { name, dob, gender },
  });
  if (error || !data.user) {
    return { ok: false, error: error?.message ?? "Could not update profile." };
  }

  const nextProfile: UserProfile = {
    id: params.userId,
    name,
    email: params.email,
    dob,
    gender,
    createdAt: params.createdAt ?? data.user.created_at ?? new Date().toISOString(),
  };

  await upsertProfileRow(nextProfile);
  saveSessionUser(nextProfile);
  return { ok: true, user: nextProfile };
}

/** Verifies the signed-in user's current password via Supabase Auth. */
export async function supabaseVerifyPassword(params: {
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };
  if (!params.password) {
    return { ok: false, error: "Please enter your password to continue." };
  }

  const check = await client.auth.signInWithPassword({
    email: params.email.trim().toLowerCase(),
    password: params.password,
  });
  if (check.error) {
    return { ok: false, error: "Incorrect password. Please try again." };
  }
  return { ok: true };
}

/** Verifies current password then updates password in Supabase Auth. */
export async function supabaseChangePassword(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  if (!params.currentPassword) {
    return { ok: false, error: "Please enter your current password." };
  }
  const pwErr = validatePasswordStrength(params.newPassword);
  if (pwErr) return { ok: false, error: pwErr };

  const check = await supabaseVerifyPassword({
    email: params.email,
    password: params.currentPassword,
  });
  if (!check.ok) {
    return { ok: false, error: "Current password is incorrect." };
  }

  const { error } = await client.auth.updateUser({ password: params.newPassword });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Sends a Supabase Auth password recovery email. */
export async function supabaseSendPasswordReset(emailRaw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const email = emailRaw.trim().toLowerCase();
  if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/login?recovery=1` : undefined;

  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Signs out from Supabase Auth and clears local session cache. */
export async function supabaseLogout(): Promise<void> {
  clearSessionUser();
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

/** Permanently deletes cloud user data + auth record after verifying password. */
export async function supabaseDeleteAccount(params: {
  userId: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  if (!params.password) {
    return { ok: false, error: "Please enter your password to confirm deletion." };
  }

  const check = await client.auth.signInWithPassword({
    email: params.email.trim().toLowerCase(),
    password: params.password,
  });
  if (check.error) {
    return { ok: false, error: "Incorrect password. Account was not deleted." };
  }

  // Delete cloud user via SQL SECURITY DEFINER RPC; fall back to table cleanup if RPC is absent.
  const { error: rpcErr } = await client.rpc("delete_own_user");
  if (rpcErr) {
    await Promise.all([
      client.from("tasks").delete().eq("user_id", params.userId),
      client.from("user_settings").upsert(
        {
          user_id: params.userId,
          weekly_capacity_hours: defaultSettings().weeklyCapacityHours,
        },
        { onConflict: "user_id" }
      ),
      client.from("profiles").delete().eq("id", params.userId),
    ]);
  }

  await client.auth.signOut();
  clearSessionUser();
  return { ok: true };
}

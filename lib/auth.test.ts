// lib/auth.test.ts – Unit tests for hardened local account registration, lockout & session TTL

import { describe, it, expect, beforeEach } from "vitest";
import {
  registerAccount,
  loginAccount,
  getSessionUser,
  clearSessionUser,
  validatePasswordStrength,
  hasAccount,
  resetAccountPassword,
  changeAccountPassword,
  updateAccountProfile,
  deleteAccount,
  verifyAccountPassword,
  validateDob,
} from "./auth";

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

const STRONG_PASS = "StudyPass123!";
const DEFAULT_PROFILE = {
  dob: "2005-04-10",
  gender: "male" as const,
};

describe("auth", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMockStorage(),
      writable: true,
      configurable: true,
    });
  });

  it("enforces password strength requirements", () => {
    expect(validatePasswordStrength("short")).toContain("8 characters");
    expect(validatePasswordStrength("alllowercase1!")).toContain("uppercase");
    expect(validatePasswordStrength("ALLUPPERCASE1!")).toContain("lowercase");
    expect(validatePasswordStrength("NoNumbersHere!")).toContain("number");
    expect(validatePasswordStrength("NoSpecial123")).toContain("special character");
    expect(validatePasswordStrength(STRONG_PASS)).toBeNull();
  });

  it("registers a student account with PBKDF2 hash and sets active session", async () => {
    const res = await registerAccount({
      name: "  Aarav <script>alert(1)</script> ",
      email: "Aarav@College.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.user.email).toBe("aarav@college.edu");
      expect(res.user.name).toBe("Aarav");
      expect(getSessionUser()?.email).toBe("aarav@college.edu");
    }

    const rawAccounts = localStorage.getItem("chronotriage:accounts:v1") ?? "";
    expect(rawAccounts).not.toContain(STRONG_PASS);
    expect(rawAccounts).toContain("pbkdf2$100000$");
  });

  it("rejects empty or removed gender options during validation", async () => {
    const res = await registerAccount({
      name: "Test User",
      email: "test-gender@college.edu",
      password: STRONG_PASS,
      dob: "2005-04-10",
      gender: "non_binary" as unknown as "male",
    });
    expect(res.ok).toBe(false);
  });

  it("rejects duplicate emails and locks account after 5 failed attempts", async () => {
    await registerAccount({
      name: "Maya",
      email: "maya@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });

    const dup = await registerAccount({
      name: "Maya",
      email: "maya@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    expect(dup.ok).toBe(false);

    clearSessionUser();
    expect(getSessionUser()).toBeNull();

    for (let i = 0; i < 4; i++) {
      const wrong = await loginAccount({
        email: "maya@college.edu",
        password: "WrongPassword1!",
      });
      expect(wrong.ok).toBe(false);
    }

    const fifth = await loginAccount({
      email: "maya@college.edu",
      password: "WrongPassword1!",
    });
    expect(fifth.ok).toBe(false);
    if (!fifth.ok) {
      expect(fifth.error).toContain("locked");
    }

    // Even the right password must be rejected while locked
    const whileLocked = await loginAccount({
      email: "maya@college.edu",
      password: STRONG_PASS,
    });
    expect(whileLocked.ok).toBe(false);
    if (!whileLocked.ok) {
      expect(whileLocked.error).toContain("Account locked");
    }
  });

  it("expires sessions older than TTL", async () => {
    await registerAccount({
      name: "Riya",
      email: "riya@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    expect(getSessionUser()?.email).toBe("riya@college.edu");

    // Simulate expired session timestamp
    const raw = JSON.parse(localStorage.getItem("chronotriage:session:v1") ?? "{}");
    raw.expiresAt = Date.now() - 1000;
    localStorage.setItem("chronotriage:session:v1", JSON.stringify(raw));

    expect(getSessionUser()).toBeNull();
    expect(localStorage.getItem("chronotriage:session:v1")).toBeNull();
  });

  it("resets password with fresh PBKDF2 hash and clears lockout", async () => {
    await registerAccount({
      name: "Kabir",
      email: "kabir@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    clearSessionUser();

    expect(hasAccount("KABIR@college.edu")).toBe(true);
    expect(hasAccount("nobody@college.edu")).toBe(false);

    // Lock the account with 5 wrong attempts
    for (let i = 0; i < 5; i++) {
      await loginAccount({ email: "kabir@college.edu", password: "WrongPassword1!" });
    }

    const NEW_PASS = "FreshPass456@";
    const weak = await resetAccountPassword({
      email: "kabir@college.edu",
      newPassword: "weak",
    });
    expect(weak.ok).toBe(false);

    const reset = await resetAccountPassword({
      email: "kabir@college.edu",
      newPassword: NEW_PASS,
    });
    expect(reset.ok).toBe(true);

    // Old password must fail, new password must succeed immediately (lockout cleared)
    const oldLogin = await loginAccount({ email: "kabir@college.edu", password: STRONG_PASS });
    expect(oldLogin.ok).toBe(false);

    const newLogin = await loginAccount({ email: "kabir@college.edu", password: NEW_PASS });
    expect(newLogin.ok).toBe(true);
  });

  it("changes password only when current password matches", async () => {
    await registerAccount({
      name: "Zoya",
      email: "zoya@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });

    const bad = await changeAccountPassword({
      email: "zoya@college.edu",
      currentPassword: "WrongPassword1!",
      newPassword: "UpdatedPass99!",
    });
    expect(bad.ok).toBe(false);

    const ok = await changeAccountPassword({
      email: "zoya@college.edu",
      currentPassword: STRONG_PASS,
      newPassword: "UpdatedPass99!",
    });
    expect(ok.ok).toBe(true);

    clearSessionUser();
    const loginNew = await loginAccount({ email: "zoya@college.edu", password: "UpdatedPass99!" });
    expect(loginNew.ok).toBe(true);
  });

  it("requires valid DOB and gender on registration and profile updates", async () => {
    expect(validateDob("")).not.toBeNull();
    expect(validateDob("2099-01-01")).not.toBeNull();
    expect(validateDob("2004-02-31")).not.toBeNull();
    expect(validateDob("2004-05-12")).toBeNull();

    const missingDob = await registerAccount({
      name: "Meera",
      email: "meera@college.edu",
      password: STRONG_PASS,
      dob: "",
      gender: "female",
    });
    expect(missingDob.ok).toBe(false);

    const missingGender = await registerAccount({
      name: "Meera",
      email: "meera@college.edu",
      password: STRONG_PASS,
      dob: "2004-05-12",
      gender: "",
    });
    expect(missingGender.ok).toBe(false);

    const reg = await registerAccount({
      name: "Meera",
      email: "meera@college.edu",
      password: STRONG_PASS,
      dob: "2004-05-12",
      gender: "female",
    });
    expect(reg.ok).toBe(true);
    if (reg.ok) {
      expect(reg.user.dob).toBe("2004-05-12");
      expect(reg.user.gender).toBe("female");
    }

    const clearedDob = updateAccountProfile({
      email: "meera@college.edu",
      dob: "",
      gender: "female",
    });
    expect(clearedDob.ok).toBe(false);

    const updated = updateAccountProfile({
      email: "meera@college.edu",
      name: "Meera K",
      dob: "2004-06-15",
      gender: "prefer_not_to_say",
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.user.name).toBe("Meera K");
      expect(updated.user.dob).toBe("2004-06-15");
      expect(updated.user.gender).toBe("prefer_not_to_say");
      expect(getSessionUser()?.dob).toBe("2004-06-15");
      expect(getSessionUser()?.gender).toBe("prefer_not_to_say");
    }
  });

  it("deletes account and active session only when password matches", async () => {
    await registerAccount({
      name: "Ananya",
      email: "ananya@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    await registerAccount({
      name: "Rohan",
      email: "rohan@college.edu",
      password: STRONG_PASS,
      ...DEFAULT_PROFILE,
    });
    expect(getSessionUser()?.email).toBe("rohan@college.edu");

    const badPw = await verifyAccountPassword({
      email: "rohan@college.edu",
      password: "WrongPassword1!",
    });
    expect(badPw.ok).toBe(false);

    const okPw = await verifyAccountPassword({
      email: "rohan@college.edu",
      password: STRONG_PASS,
    });
    expect(okPw.ok).toBe(true);

    const bad = await deleteAccount({
      email: "rohan@college.edu",
      password: "WrongPassword1!",
    });
    expect(bad.ok).toBe(false);
    expect(hasAccount("rohan@college.edu")).toBe(true);
    expect(getSessionUser()?.email).toBe("rohan@college.edu");

    const ok = await deleteAccount({
      email: "rohan@college.edu",
      password: STRONG_PASS,
    });
    expect(ok.ok).toBe(true);
    expect(hasAccount("rohan@college.edu")).toBe(false);
    expect(getSessionUser()).toBeNull();
    // Other local accounts stay intact
    expect(hasAccount("ananya@college.edu")).toBe(true);
  });
});

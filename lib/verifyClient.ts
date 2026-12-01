// lib/verifyClient.ts – Resilient client helper for /api/reminders/verify

export async function postVerifyOtp<T>(
  payload: Record<string, string>
): Promise<{ res: Response; data: T }> {
  const attempt = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch("/api/reminders/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-chronotriage-client": "1",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as T;
      return { res, data };
    } finally {
      clearTimeout(timer);
    }
  };

  // Never auto-retry "send" so we don't issue a second OTP that invalidates the first email.
  if (payload.action === "send") {
    return await attempt();
  }

  try {
    return await attempt();
  } catch {
    // Confirming an OTP is idempotent — safe to retry once on transient network drops.
    return await attempt();
  }
}

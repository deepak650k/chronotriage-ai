// lib/verifyClient.ts – Resilient client helper for /api/reminders/verify (10s timeout + 1 retry)

export async function postVerifyOtp<T>(
  payload: Record<string, string>
): Promise<{ res: Response; data: T }> {
  const attempt = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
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

  try {
    return await attempt();
  } catch {
    // Retry once on transient HTTP/2 or network drops
    return await attempt();
  }
}

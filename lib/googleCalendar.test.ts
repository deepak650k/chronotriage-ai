// lib/googleCalendar.test.ts – Tests Gmail ID URL building, OAuth sealing, and event mapping

import { describe, expect, it } from "vitest";
import {
  buildGooglePublicIcsUrl,
  googleEventToImportedEvent,
  inspectGoogleCalendarUrl,
  openOAuthPayload,
  parseAndValidateGmailAddress,
  sealOAuthPayload,
} from "./googleCalendar";

describe("googleCalendar helpers", () => {
  it("normalizes valid Gmail / Google email addresses and rejects malformed input", () => {
    expect(parseAndValidateGmailAddress(" Deepak.Dev@Gmail.COM ")).toBe(
      "deepak.dev@gmail.com"
    );
    expect(parseAndValidateGmailAddress("not-an-email")).toBeNull();
    expect(parseAndValidateGmailAddress("")).toBeNull();
  });

  it("builds valid Google public iCal URLs", () => {
    expect(buildGooglePublicIcsUrl("student@gmail.com")).toBe(
      "https://calendar.google.com/calendar/ical/student%40gmail.com/public/basic.ics"
    );
  });

  it("seals and opens AES-256-GCM OAuth payloads and rejects tampering", () => {
    const sealed = sealOAuthPayload({ gmail: "student@gmail.com", exp: 123456 });
    expect(sealed).toBeTruthy();
    const opened = openOAuthPayload<{ gmail: string; exp: number }>(sealed!);
    expect(opened).toEqual({ gmail: "student@gmail.com", exp: 123456 });

    const tampered = sealed!.slice(0, -3) + "xyz";
    expect(openOAuthPayload(tampered)).toBeNull();
  });

  it("converts Google Calendar API events and skips cancelled items", () => {
    expect(
      googleEventToImportedEvent({ status: "cancelled", summary: "Cancelled Quiz" })
    ).toBeNull();

    const ev = googleEventToImportedEvent({
      id: "gcal-1",
      summary: "Compiler Design Final Exam",
      location: "LT-2",
      start: { dateTime: "2026-12-28T09:00:00+05:30" },
      end: { dateTime: "2026-12-28T11:30:00+05:30" },
    });
    expect(ev).toMatchObject({
      uid: "gcal-1",
      title: "Compiler Design Final Exam",
      dueDate: "2026-12-28",
      estimatedHours: 2.5,
      importance: 9,
      allDay: false,
    });
    expect(ev?.notes).toContain("Location: LT-2");
  });

  it("converts Google Calendar embed/shareable URLs into public .ics feeds and flags UI URLs", () => {
    const embed = inspectGoogleCalendarUrl(
      new URL("https://calendar.google.com/calendar/embed?src=demo%40gmail.com&ctz=Asia/Kolkata")
    );
    expect(embed.isGoogleWebUiUrl).toBe(false);
    expect(embed.inferredEmail).toBe("demo@gmail.com");
    expect(embed.rewrittenUrl).toBe(
      "https://calendar.google.com/calendar/ical/demo%40gmail.com/public/basic.ics"
    );

    const shareCid = inspectGoogleCalendarUrl(
      new URL(`https://calendar.google.com/calendar/u/0?cid=${Buffer.from("demo@gmail.com").toString("base64")}`)
    );
    expect(shareCid.rewrittenUrl).toBe(
      "https://calendar.google.com/calendar/ical/demo%40gmail.com/public/basic.ics"
    );

    const settingsPage = inspectGoogleCalendarUrl(
      new URL("https://calendar.google.com/calendar/u/0/r/settings")
    );
    expect(settingsPage.isGoogleWebUiUrl).toBe(true);
  });
});

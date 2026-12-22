// lib/icsImport.test.ts – Unit tests for RFC 5545 parser & SSRF URL validator

import { describe, expect, it } from "vitest";
import {
  parseIcsCalendar,
  SAMPLE_CALENDAR_ICS,
} from "./icsImport";
import {
  isPrivateIpAddress,
  validateCalendarFeedUrl,
} from "./calendarFeedUrl";

describe("parseIcsCalendar", () => {
  it("parses events, folded lines, nested VALARM isolation, and durations", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "X-WR-CALNAME:My\\, Google Calendar",
      "BEGIN:VEVENT",
      "UID:ev-1",
      "DTSTART;TZID=Asia/Kolkata:20261226T100000",
      "DTEND;TZID=Asia/Kolkata:20261226T123000",
      "SUMMARY:Algorithms Final ",
      " Review Session",
      "CATEGORIES:CS201,Exams",
      "LOCATION:Room 101",
      "DESCRIPTION:Bring notes\\nChapters 1\\; 2",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:ALARM TEXT SHOULD NOT OVERWRITE EVENT",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const parsed = parseIcsCalendar(ics);
    expect(parsed.calendarName).toBe("My, Google Calendar");
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]).toMatchObject({
      uid: "ev-1",
      title: "Algorithms Final Review Session",
      course: "CS201",
      dueDate: "2026-12-26",
      estimatedHours: 2.5,
      allDay: false,
    });
    expect(parsed.events[0].notes).toContain("Location: Room 101");
    expect(parsed.events[0].notes).toContain("Chapters 1; 2");
    expect(parsed.events[0].notes).not.toContain("ALARM TEXT");
  });

  it("parses sample university calendar sorted by due date", () => {
    const parsed = parseIcsCalendar(SAMPLE_CALENDAR_ICS);
    expect(parsed.calendarName).toBe("Fall Semester Deadlines");
    expect(parsed.events).toHaveLength(3);
    expect(parsed.events[0].dueDate).toBe("2026-12-24");
    expect(parsed.events[0].importance).toBe(9); // exam
    expect(parsed.events[1].allDay).toBe(true);
    expect(parsed.events[2].importance).toBe(3); // club/social
  });
});

describe("validateCalendarFeedUrl", () => {
  it("normalizes webcal:// links to https:// and allows valid public calendar feeds", () => {
    const res = validateCalendarFeedUrl(
      "webcal://calendar.google.com/calendar/ical/abc/basic.ics"
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.url.protocol).toBe("https:");
      expect(res.url.hostname).toBe("calendar.google.com");
    }
  });

  it("blocks localhost, metadata, private IPs, and unsafe protocols", () => {
    expect(validateCalendarFeedUrl("http://localhost:3000/test.ics").ok).toBe(false);
    expect(validateCalendarFeedUrl("http://127.0.0.1/cal.ics").ok).toBe(false);
    expect(validateCalendarFeedUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateCalendarFeedUrl("https://192.168.1.10/cal.ics").ok).toBe(false);
    expect(validateCalendarFeedUrl("https://user:pass@calendar.google.com/a.ics").ok).toBe(false);
    expect(validateCalendarFeedUrl("file:///etc/passwd").ok).toBe(false);
    expect(isPrivateIpAddress("::1")).toBe(true);
    expect(isPrivateIpAddress("fe80::1")).toBe(true);
    expect(isPrivateIpAddress("8.8.8.8")).toBe(false);
  });
});

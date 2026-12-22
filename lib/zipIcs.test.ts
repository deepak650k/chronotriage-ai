// lib/zipIcs.test.ts – Verifies Google Calendar .ical.zip extraction

import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractIcsFromZip } from "./zipIcs";

function buildTestZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): ArrayBuffer {
  const localChunks: Buffer[] = [];
  const cdChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.from(entry.content, "utf8");
    const compressed = entry.deflate ? deflateRawSync(rawBuf) : rawBuf;
    const method = entry.deflate ? 8 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    localChunks.push(lfh, nameBuf, compressed);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    cdChunks.push(cd, nameBuf);

    offset += 30 + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  const combined = Buffer.concat([...localChunks, cdBuf, eocd]);
  return combined.buffer.slice(combined.byteOffset, combined.byteOffset + combined.byteLength);
}

describe("extractIcsFromZip", () => {
  it("extracts stored and deflate-compressed .ics files and ignores non-ics entries", async () => {
    const icsA = "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Maths\r\nEND:VCALENDAR\r\n";
    const icsB = "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Exams\r\nEND:VCALENDAR\r\n";
    const zipBuffer = buildTestZip([
      { name: "readme.txt", content: "ignored", deflate: false },
      { name: "maths.ics", content: icsA, deflate: false },
      { name: "exams.ics", content: icsB, deflate: true },
    ]);

    const files = await extractIcsFromZip(zipBuffer);
    expect(files).toHaveLength(2);
    expect(files[0].filename).toBe("maths.ics");
    expect(files[1].filename).toBe("exams.ics");
    expect(files[1].content).toContain("Exams");
  });

  it("rejects non-zip payloads cleanly", async () => {
    const bad = new TextEncoder().encode("not a zip file").buffer;
    await expect(extractIcsFromZip(bad)).rejects.toThrow("Not a valid .zip");
  });
});

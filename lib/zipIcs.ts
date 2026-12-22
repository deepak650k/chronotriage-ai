// lib/zipIcs.ts – Extracts .ics calendar text from .zip archives (e.g. Google Calendar Export)
// Zero external dependencies; reads ZIP Central Directory + DecompressionStream("deflate-raw").

const MAX_ZIP_BYTES = 5_000_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 10_000_000;
const MAX_ICS_FILES = 20;

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    const ds = new DecompressionStream("deflate-raw");
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const stream = new Blob([copy]).stream().pipeThrough(ds);
    const out = await new Response(stream).arrayBuffer();
    return new Uint8Array(out);
  }
  throw new Error("Compressed .zip files require a modern browser.");
}

function findEocdOffset(view: DataView, byteLength: number): number {
  const minOffset = Math.max(0, byteLength - 65_557);
  for (let i = byteLength - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      return i;
    }
  }
  return -1;
}

export interface ExtractedZipIcsFile {
  filename: string;
  content: string;
}

/**
 * Extracts all `.ics` files from a ZIP archive (such as Google Calendar's `.ical.zip` export).
 * Uses ZIP Central Directory + bounds checks against oversized/zip-bomb payloads.
 */
export async function extractIcsFromZip(
  buffer: ArrayBuffer
): Promise<ExtractedZipIcsFile[]> {
  if (buffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error("Zip file is too large (max 5 MB).");
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const eocdOffset = findEocdOffset(view, buffer.byteLength);
  if (eocdOffset < 0) {
    throw new Error("Not a valid .zip calendar archive.");
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= buffer.byteLength) {
    throw new Error("Corrupted .zip archive header.");
  }

  const results: ExtractedZipIcsFile[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;
  const decoder = new TextDecoder("utf-8");

  for (let idx = 0; idx < entryCount && cursor + 46 <= buffer.byteLength; idx += 1) {
    if (view.getUint32(cursor, true) !== CD_SIG) break;

    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const filename = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    cursor = nameStart + nameLen + extraLen + commentLen;

    if (
      filename.endsWith("/") ||
      !filename.toLowerCase().endsWith(".ics") ||
      results.length >= MAX_ICS_FILES
    ) {
      continue;
    }

    if (uncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("Calendar file inside .zip exceeds maximum size.");
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("Total calendar data in .zip exceeds 10 MB limit.");
    }

    if (
      localHeaderOffset + 30 > buffer.byteLength ||
      view.getUint32(localHeaderOffset, true) !== LFH_SIG
    ) {
      continue;
    }

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.byteLength) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    let rawBytes: Uint8Array;
    if (method === 0) {
      rawBytes = slice;
    } else if (method === 8) {
      rawBytes = await inflateRawBytes(slice);
    } else {
      continue;
    }

    if (rawBytes.byteLength > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("Extracted .ics file is too large.");
    }

    const content = decoder.decode(rawBytes);
    if (/BEGIN:VCALENDAR/i.test(content)) {
      results.push({ filename, content });
    }
  }

  return results;
}

/**
 * Dependency-free removal of privacy-sensitive metadata (EXIF GPS/device info,
 * XMP, IPTC, text comments) from uploaded images. Pixel data is never decoded
 * or re-encoded; we only drop metadata containers from the file structure.
 *
 * - JPEG: drops APP1 (EXIF/XMP), APP3..APP13 / APP15 (IPTC, vendor data) and
 *   COM segments. APP0 (JFIF), APP2 (ICC colour profile) and APP14 (Adobe colour
 *   transform) are kept because they affect how the image renders. The EXIF
 *   Orientation tag is preserved in a freshly built, minimal EXIF segment so
 *   phone photos are not shown sideways.
 * - PNG: drops eXIf, tEXt, zTXt, iTXt and tIME chunks and anything after IEND.
 * - WebP: drops EXIF and "XMP " chunks and clears the matching VP8X flags.
 * - GIF: returned unchanged (no camera/GPS metadata in practice).
 *
 * Throws if the file structure is malformed, so callers can reject it.
 */
export function stripImageMetadata(buf: Buffer): Buffer {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return stripJpeg(buf);
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return stripPng(buf);
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return stripWebp(buf);
  }
  return buf;
}

const malformed = (what: string) => new Error(`Malformed ${what}`);

// ---------------------------------------------------------------- JPEG

const KEEP_APP_MARKERS = new Set([0xe0, 0xe2, 0xee]); // JFIF, ICC profile, Adobe

function stripJpeg(buf: Buffer): Buffer {
  const out: Buffer[] = [buf.subarray(0, 2)]; // SOI
  let orientation: number | undefined;
  let pos = 2;
  let insertAt = 1; // where a rebuilt EXIF segment goes: after SOI and any leading APP0 (JFIF)

  while (pos < buf.length) {
    if (buf[pos] !== 0xff) throw malformed('JPEG');
    // Skip fill bytes.
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) throw malformed('JPEG');
    const marker = buf[pos++];
    const markerStart = pos - 2;

    // Standalone markers without a length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(buf.subarray(markerStart, pos));
      continue;
    }
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (pos + 2 > buf.length) throw malformed('JPEG');
    const len = buf.readUInt16BE(pos);
    if (len < 2 || pos + len > buf.length) throw malformed('JPEG');
    const segEnd = pos + len;
    const payload = buf.subarray(pos + 2, segEnd);

    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xe1) {
      orientation ??= readExifOrientation(payload);
    } else if (!(isApp && !KEEP_APP_MARKERS.has(marker)) && marker !== 0xfe) {
      out.push(buf.subarray(markerStart, segEnd));
      if (marker === 0xe0 && insertAt === out.length - 1) insertAt = out.length;
    }
    pos = segEnd;

    if (marker === 0xda) {
      // Start of scan: the rest is entropy-coded data (and any further scans); copy verbatim.
      out.push(buf.subarray(pos));
      break;
    }
  }
  if (orientation && orientation !== 1) out.splice(insertAt, 0, buildOrientationApp1(orientation));
  return Buffer.concat(out);
}

/** Read the Orientation tag (0x0112) from IFD0 of an APP1 EXIF payload, if present. */
function readExifOrientation(payload: Buffer): number | undefined {
  try {
    if (payload.length < 14 || payload.toString('latin1', 0, 6) !== 'Exif\0\0') return undefined;
    const tiff = payload.subarray(6);
    const order = tiff.toString('latin1', 0, 2);
    if (order !== 'II' && order !== 'MM') return undefined;
    const le = order === 'II';
    const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const ifd = u32(4);
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === 0x0112 && u16(entry + 2) === 3) {
        const v = u16(entry + 8);
        return v >= 1 && v <= 8 ? v : undefined;
      }
    }
  } catch {
    // Out-of-range reads mean a broken EXIF block; just ignore it.
  }
  return undefined;
}

/** A minimal APP1 EXIF segment containing only the Orientation tag. */
function buildOrientationApp1(orientation: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4); // IFD0 offset
  tiff.writeUInt16BE(1, 8); // one entry
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14); // count
  tiff.writeUInt16BE(orientation, 18); // value (left-justified in the 4-byte field)
  tiff.writeUInt32BE(0, 22); // no next IFD
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

// ---------------------------------------------------------------- PNG

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function stripPng(buf: Buffer): Buffer {
  const out: Buffer[] = [PNG_SIGNATURE];
  let pos = 8;
  while (pos < buf.length) {
    if (pos + 12 > buf.length) throw malformed('PNG');
    const len = buf.readUInt32BE(pos);
    const end = pos + 12 + len;
    if (end > buf.length) throw malformed('PNG');
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (!PNG_DROP.has(type)) out.push(buf.subarray(pos, end));
    pos = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

// ---------------------------------------------------------------- WebP

const VP8X_FLAG_EXIF = 0x08;
const VP8X_FLAG_XMP = 0x04;

function stripWebp(buf: Buffer): Buffer {
  const riffEnd = Math.min(buf.length, 8 + buf.readUInt32LE(4));
  const chunks: Buffer[] = [];
  let pos = 12;
  while (pos + 8 <= riffEnd) {
    const fourcc = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const end = pos + 8 + size + (size & 1);
    if (pos + 8 + size > riffEnd) throw malformed('WebP');
    if (fourcc === 'VP8X' && size >= 1) {
      const chunk = Buffer.from(buf.subarray(pos, Math.min(end, riffEnd)));
      chunk[8] &= ~(VP8X_FLAG_EXIF | VP8X_FLAG_XMP) & 0xff;
      chunks.push(chunk);
    } else if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      chunks.push(buf.subarray(pos, Math.min(end, riffEnd)));
    }
    pos = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

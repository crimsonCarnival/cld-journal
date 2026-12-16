// Removes embedded metadata (location, camera serials, XMP) from photos before
// they leave the device, without re-encoding: the pixels are untouched, so
// there is no quality loss. JPEG keeps only its orientation, so photos still
// display the right way up. See docs/ATTACHMENTS.md, "Photo metadata".

/** Types this module can clean. Anything else is passed through unchanged. */
export function canStripMetadata(mimeType: string): boolean {
  return mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp';
}

/**
 * Returns a copy without metadata. Types this module does not handle come
 * back unchanged. Fails closed: a handled type that cannot be parsed returns
 * null, and the caller must refuse the file rather than upload the original
 * with its metadata.
 */
export function stripImageMetadata(bytes: Uint8Array, mimeType: string): Uint8Array | null {
  if (!canStripMetadata(mimeType)) return bytes;
  try {
    if (mimeType === 'image/jpeg') return stripJpeg(bytes);
    if (mimeType === 'image/png') return stripPng(bytes);
    return stripWebp(bytes);
  } catch {
    return null;
  }
}

/** Reads past the end as 0; every caller checks bounds before trusting a value. */
const byte = (b: Uint8Array, i: number): number => b[i] ?? 0;

const concat = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

// --- JPEG -------------------------------------------------------------------

const APP1 = 0xe1; // EXIF and XMP
const APP2 = 0xe2; // ICC profile (kept) or MPF, the index of embedded images (dropped)
const APP13 = 0xed; // Photoshop IRB / IPTC, which can hold location too
const COM = 0xfe; // free-text comment
const SOS = 0xda;
const EOI = 0xd9;

/** Markers that stand alone, without a length: TEM and the restart markers. */
const standalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

const startsWith = (segment: Uint8Array, id: string) =>
  [...id].every((c, i) => byte(segment, 4 + i) === c.charCodeAt(0));

function stripJpeg(bytes: Uint8Array): Uint8Array {
  if (byte(bytes, 0) !== 0xff || byte(bytes, 1) !== 0xd8) throw new Error('not a JPEG');
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let orientation = 1;
  let at = 2;
  for (;;) {
    if (at >= bytes.length || byte(bytes, at) !== 0xff) throw new Error('bad marker');
    while (byte(bytes, at + 1) === 0xff) at++; // fill bytes before a marker
    const marker = byte(bytes, at + 1);
    if (marker === EOI) {
      // End of the image. Anything after it (the second images phones embed
      // for MPF, each with its own EXIF, or appended data) is dropped.
      kept.push(bytes.subarray(at, at + 2));
      break;
    }
    if (standalone(marker)) {
      kept.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    const length = (byte(bytes, at + 2) << 8) | byte(bytes, at + 3);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw new Error('bad segment');
    const segment = bytes.subarray(at, end);
    const drop =
      marker === APP1 ||
      marker === APP13 ||
      marker === COM ||
      (marker === APP2 && !startsWith(segment, 'ICC_PROFILE'));
    if (marker === APP1) orientation = exifOrientation(segment.subarray(4)) ?? orientation;
    if (!drop) kept.push(segment);
    at = end;
    if (marker === SOS) {
      // Entropy-coded data: a literal 0xFF is stuffed as FF 00 and restart
      // markers may appear; any other marker ends the scan (another table or
      // scan in a progressive JPEG, or EOI) and is parsed by the loop.
      const endsScan = (i: number) => {
        if (byte(bytes, i) !== 0xff) return false;
        const next = byte(bytes, i + 1);
        return next !== 0x00 && next !== 0xff && !standalone(next);
      };
      let scan = at;
      while (scan + 1 < bytes.length && !endsScan(scan)) scan++;
      if (scan + 1 >= bytes.length) throw new Error('no end of image');
      kept.push(bytes.subarray(at, scan));
      at = scan;
    }
  }
  if (orientation !== 1) kept.splice(1, 0, orientationExif(orientation));
  return concat(kept);
}

/** Orientation (tag 0x0112) from an APP1 payload, or null if it is not EXIF. */
function exifOrientation(payload: Uint8Array): number | null {
  const isExif =
    payload[0] === 0x45 && payload[1] === 0x78 && payload[2] === 0x69 && payload[3] === 0x66;
  if (!isExif) return null;
  const tiff = payload.subarray(6);
  const little = tiff[0] === 0x49; // "II" little endian, "MM" big endian
  const u16 = (i: number) =>
    little ? byte(tiff, i) | (byte(tiff, i + 1) << 8) : (byte(tiff, i) << 8) | byte(tiff, i + 1);
  const u32 = (i: number) =>
    little ? u16(i) + u16(i + 2) * 0x10000 : u16(i) * 0x10000 + u16(i + 2);
  const ifd = u32(4);
  const count = u16(ifd);
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

/** A minimal big-endian EXIF APP1 segment holding only the orientation. */
function orientationExif(orientation: number): Uint8Array {
  // prettier-ignore
  return new Uint8Array([
    0xff, APP1, 0x00, 0x22,                 // marker, length 34
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,     // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a,                 // "MM", 42
    0x00, 0x00, 0x00, 0x08,                 // IFD0 at offset 8
    0x00, 0x01,                             // one entry
    0x01, 0x12, 0x00, 0x03,                 // Orientation, SHORT
    0x00, 0x00, 0x00, 0x01,                 // count 1
    0x00, orientation, 0x00, 0x00,          // value
    0x00, 0x00, 0x00, 0x00,                 // no next IFD
  ]);
}

// --- PNG --------------------------------------------------------------------

/** Ancillary chunks that carry metadata: EXIF and text (XMP lives in iTXt). */
const PNG_METADATA = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);

function stripPng(bytes: Uint8Array): Uint8Array {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((b, i) => bytes[i] === b)) throw new Error('not a PNG');
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let at = 8;
  while (at < bytes.length) {
    const length =
      ((byte(bytes, at) << 24) |
        (byte(bytes, at + 1) << 16) |
        (byte(bytes, at + 2) << 8) |
        byte(bytes, at + 3)) >>>
      0;
    const end = at + 12 + length; // length, type, data, CRC
    if (end > bytes.length) throw new Error('bad chunk');
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (!PNG_METADATA.has(type)) kept.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') break;
  }
  return concat(kept);
}

// --- WebP -------------------------------------------------------------------

function stripWebp(bytes: Uint8Array): Uint8Array {
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') throw new Error('not a WebP');
  const kept: Uint8Array[] = [];
  let at = 12;
  while (at + 8 <= bytes.length) {
    const size =
      byte(bytes, at + 4) |
      (byte(bytes, at + 5) << 8) |
      (byte(bytes, at + 6) << 16) |
      (byte(bytes, at + 7) << 24);
    const end = at + 8 + size + (size % 2); // chunks are padded to even length
    if (size < 0 || end > bytes.length) throw new Error('bad chunk');
    const type = tag(at);
    if (type === 'VP8X') {
      const chunk = bytes.slice(at, end);
      chunk[8] = byte(chunk, 8) & ~0x0c; // clear the EXIF (0x08) and XMP (0x04) flags
      kept.push(chunk);
    } else if (type !== 'EXIF' && type !== 'XMP ') {
      kept.push(bytes.subarray(at, end));
    }
    at = end;
  }
  const body = concat(kept);
  const size = body.length + 4;
  const header = new Uint8Array([
    0x52,
    0x49,
    0x46,
    0x46,
    size & 0xff,
    (size >> 8) & 0xff,
    (size >> 16) & 0xff,
    (size >>> 24) & 0xff,
    0x57,
    0x45,
    0x42,
    0x50,
  ]);
  return concat([header, body]);
}

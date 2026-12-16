import { describe, expect, it } from 'vitest';

import { canStripMetadata, stripImageMetadata } from './image-metadata';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );
const has = (haystack: Uint8Array, needle: string) =>
  String.fromCharCode(...haystack).includes(needle);

const segment = (marker: number, payload: Uint8Array) =>
  bytes([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff], [...payload]);

/** EXIF payload with Orientation and a fake GPS marker string after the IFD. */
function exif(orientation: number, little: boolean) {
  const u16 = (v: number) => (little ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number) =>
    little ? [...u16(v & 0xffff), ...u16(v >>> 16)] : [...u16(v >>> 16), ...u16(v & 0xffff)];
  return bytes(
    'Exif',
    [0, 0],
    little ? 'II' : 'MM',
    u16(42),
    u32(8),
    u16(2),
    [...u16(0x010f), ...u16(2), ...u32(4)],
    'Acme', // Make
    [...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0],
    u32(0),
    'GPS-LATITUDE-19.43',
  );
}

const jpeg = (...segments: Uint8Array[]) =>
  bytes([0xff, 0xd8], ...segments.map((s) => [...s]), [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);

/** Strips and fails the test if the file could not be cleaned. */
const strip = (input: Uint8Array, mime: string) => {
  const out = stripImageMetadata(input, mime);
  if (!out) throw new Error('not cleaned');
  return out;
};

describe('stripImageMetadata: JPEG', () => {
  const app0 = segment(0xe0, bytes('JFIF', [0, 1, 1]));

  it('drops EXIF, XMP and IPTC but keeps orientation and image data', () => {
    for (const little of [true, false]) {
      const input = jpeg(
        app0,
        segment(0xe1, exif(6, little)),
        segment(0xe1, bytes('http://ns.adobe.com/xap/1.0/', [0], '<gps:lat>')),
        segment(0xed, bytes('Photoshop 3.0 location')),
      );
      const out = strip(input, 'image/jpeg');
      expect(has(out, 'GPS-LATITUDE')).toBe(false);
      expect(has(out, 'Acme')).toBe(false);
      expect(has(out, 'gps:lat')).toBe(false);
      expect(has(out, 'location')).toBe(false);
      expect(has(out, 'JFIF')).toBe(true);
      // Minimal EXIF right after SOI, holding orientation 6.
      expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1]);
      expect(out[31]).toBe(6);
      expect([...out.subarray(-9)]).toEqual([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
    }
  });

  it('adds no EXIF when the photo is upright', () => {
    const out = strip(jpeg(app0, segment(0xe1, exif(1, true))), 'image/jpeg');
    expect(out).toEqual(jpeg(app0));
  });

  it('fails closed on malformed input', () => {
    expect(
      stripImageMetadata(bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1]), 'image/jpeg'),
    ).toBeNull();
    // No end-of-image marker: the scan never ends.
    expect(
      stripImageMetadata(bytes([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 3]), 'image/jpeg'),
    ).toBeNull();
    expect(stripImageMetadata(bytes('not a png'), 'image/png')).toBeNull();
    expect(stripImageMetadata(bytes('RIFFxxxxWAVE'), 'image/webp')).toBeNull();
  });

  it('drops embedded images and data after the end of the image', () => {
    const trailing = jpeg(segment(0xe1, exif(1, true)), segment(0xe1, exif(6, true)));
    const input = bytes([...jpeg(app0)], [...trailing], 'appended GPS-LATITUDE');
    const out = strip(input, 'image/jpeg');
    expect(out).toEqual(jpeg(app0));
    expect(has(out, 'GPS-LATITUDE')).toBe(false);
  });

  it('drops the MPF index and comments but keeps the colour profile', () => {
    const icc = segment(0xe2, bytes('ICC_PROFILE', [0, 1, 1], 'colours'));
    const input = jpeg(
      icc,
      segment(0xe2, bytes('MPF', [0], 'index')),
      segment(0xfe, bytes('taken at home')),
    );
    expect(strip(input, 'image/jpeg')).toEqual(jpeg(icc));
  });

  it('follows every scan of a progressive JPEG, stuffed bytes and fill bytes', () => {
    const dht = segment(0xc4, bytes([0x10, 0xff, 0xd9])); // table bytes that look like EOI
    const input = bytes(
      [0xff, 0xd8],
      [...app0],
      [0xff, 0xda, 0, 2, 0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33], // scan 1 with FF00 and RST0
      [0xff, 0xff], // fill byte before the next marker
      [...dht],
      [0xff, 0xda, 0, 2, 0x44],
      [0xff, 0xd9],
      'tail',
    );
    const out = strip(input, 'image/jpeg');
    expect(has(out, 'tail')).toBe(false);
    expect([...out.subarray(-6)]).toEqual([0xda, 0, 2, 0x44, 0xff, 0xd9]);
    expect(has(out, String.fromCharCode(0x10, 0xff, 0xd9))).toBe(true); // DHT kept intact
    expect(has(out, String.fromCharCode(0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33))).toBe(true);
  });
});

const pngChunk = (type: string, data: string) =>
  bytes([0, 0, 0, data.length], type, data, [1, 2, 3, 4]);
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('stripImageMetadata: PNG', () => {
  it('drops text and EXIF chunks only', () => {
    const [ihdr, idat, iend] = [
      pngChunk('IHDR', 'hdr'),
      pngChunk('IDAT', 'pix'),
      pngChunk('IEND', ''),
    ];
    const input = bytes(
      PNG_SIG,
      [...ihdr],
      [...pngChunk('tEXt', 'GPS here')],
      [...pngChunk('eXIf', 'exif')],
      [...idat],
      [...pngChunk('iTXt', 'xmp')],
      [...iend],
    );
    expect(strip(input, 'image/png')).toEqual(bytes(PNG_SIG, [...ihdr], [...idat], [...iend]));
  });
});

const riff = (...chunks: Uint8Array[]) => {
  const body = bytes('WEBP', ...chunks.map((c) => [...c]));
  const n = body.length;
  return bytes('RIFF', [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24], [...body]);
};
const webpChunk = (type: string, data: number[]) =>
  bytes(type, [data.length, 0, 0, 0], data, data.length % 2 ? [0] : []);

describe('stripImageMetadata: WebP', () => {
  it('drops EXIF and XMP chunks, clears their flags and fixes the size', () => {
    const vp8 = webpChunk('VP8 ', [1, 2, 3, 4]);
    const input = riff(
      webpChunk('VP8X', [0x0c | 0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      vp8,
      webpChunk('EXIF', [...bytes('GPS')]),
      webpChunk('XMP ', [...bytes('xmp!')]),
    );
    expect(strip(input, 'image/webp')).toEqual(
      riff(webpChunk('VP8X', [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]), vp8),
    );
  });
});

describe('canStripMetadata', () => {
  it('covers the formats phones save photos in, except HEIC', () => {
    expect(canStripMetadata('image/jpeg')).toBe(true);
    expect(canStripMetadata('image/heic')).toBe(false);
    expect(stripImageMetadata(bytes('pdf'), 'application/pdf')).toEqual(bytes('pdf'));
  });
});

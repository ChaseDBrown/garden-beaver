import { describe, expect, it } from 'vitest';
import {
  compassHeadingToScreenHeading,
  computeMedianGps,
  estimateFovFromFocalLength35mm,
  gpsToPropertyPosition,
  isDefaultBlankCoordinates,
  parseSitePhotoExif,
  spreadOverlappingPinPosition,
} from './exif';

/**
 * Builds a minimal valid JPEG containing a real APP1 TIFF/EXIF GPS IFD
 * so `exifr` parses authentic binary EXIF bytes without mocking.
 */
function buildExifJpeg(opts: {
  latDeg?: number;
  latRef?: 'N' | 'S';
  lonDeg?: number;
  lonRef?: 'E' | 'W';
  imgDirectionDeg?: number;
  imgDirectionRef?: 'T' | 'M';
  orientation?: number;
}): Uint8Array {
  // Build TIFF payload in a 512-byte buffer (little-endian 'II')
  const tiff = new Uint8Array(512);
  const view = new DataView(tiff.buffer);
  let cursor = 0;

  // TIFF Header
  tiff[0] = 0x49; // 'I'
  tiff[1] = 0x49; // 'I'
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // IFD0 starts at offset 8
  cursor = 8;

  const hasOrientation = opts.orientation !== undefined;
  const ifd0Count = hasOrientation ? 2 : 1;
  const gpsIfdOffset = 8 + 2 + ifd0Count * 12 + 4;
  view.setUint16(cursor, ifd0Count, true);
  cursor += 2;
  if (hasOrientation) {
    view.setUint16(cursor, 0x0112, true); // Orientation
    view.setUint16(cursor + 2, 3, true); // SHORT
    view.setUint32(cursor + 4, 1, true);
    view.setUint16(cursor + 8, opts.orientation!, true);
    cursor += 12;
  }
  view.setUint16(cursor, 0x8825, true); // GPSInfoIFDPointer
  view.setUint16(cursor + 2, 4, true); // LONG
  view.setUint32(cursor + 4, 1, true);
  view.setUint32(cursor + 8, gpsIfdOffset, true);
  cursor += 12;
  view.setUint32(cursor, 0, true); // Next IFD = 0
  cursor += 4;

  // Collect GPS IFD entries
  type Entry = { tag: number; type: number; count: number; inlineValue?: number; data?: Uint8Array };
  const entries: Entry[] = [];

  const toDmsRationals = (absDeg: number): Uint8Array => {
    const d = Math.floor(absDeg);
    const remMin = (absDeg - d) * 60;
    const m = Math.floor(remMin);
    const s = Math.round((remMin - m) * 60 * 1000);
    const buf = new Uint8Array(24);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, d, true);
    dv.setUint32(4, 1, true);
    dv.setUint32(8, m, true);
    dv.setUint32(12, 1, true);
    dv.setUint32(16, s, true);
    dv.setUint32(20, 1000, true);
    return buf;
  };

  if (opts.latDeg !== undefined) {
    const ref = opts.latRef ?? (opts.latDeg >= 0 ? 'N' : 'S');
    entries.push({
      tag: 0x0001,
      type: 2,
      count: 2,
      inlineValue: ref.charCodeAt(0),
    });
    entries.push({
      tag: 0x0002,
      type: 5,
      count: 3,
      data: toDmsRationals(Math.abs(opts.latDeg)),
    });
  }

  if (opts.lonDeg !== undefined) {
    const ref = opts.lonRef ?? (opts.lonDeg >= 0 ? 'E' : 'W');
    entries.push({
      tag: 0x0003,
      type: 2,
      count: 2,
      inlineValue: ref.charCodeAt(0),
    });
    entries.push({
      tag: 0x0004,
      type: 5,
      count: 3,
      data: toDmsRationals(Math.abs(opts.lonDeg)),
    });
  }

  if (opts.imgDirectionDeg !== undefined) {
    const ref = opts.imgDirectionRef ?? 'T';
    entries.push({
      tag: 0x0010,
      type: 2,
      count: 2,
      inlineValue: ref.charCodeAt(0),
    });
    const dirBuf = new Uint8Array(8);
    const dv = new DataView(dirBuf.buffer);
    dv.setUint32(0, Math.round(opts.imgDirectionDeg * 100), true);
    dv.setUint32(4, 100, true);
    entries.push({
      tag: 0x0011,
      type: 5,
      count: 1,
      data: dirBuf,
    });
  }

  // Write GPS IFD
  view.setUint16(cursor, entries.length, true);
  cursor += 2;
  let dataOffset = cursor + entries.length * 12 + 4;

  for (const entry of entries) {
    view.setUint16(cursor, entry.tag, true);
    view.setUint16(cursor + 2, entry.type, true);
    view.setUint32(cursor + 4, entry.count, true);
    if (entry.data) {
      view.setUint32(cursor + 8, dataOffset, true);
      tiff.set(entry.data, dataOffset);
      dataOffset += entry.data.length;
    } else {
      view.setUint32(cursor + 8, entry.inlineValue ?? 0, true);
    }
    cursor += 12;
  }
  view.setUint32(cursor, 0, true);

  const tiffUsed = tiff.slice(0, dataOffset);
  const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const app1Length = 2 + exifHeader.length + tiffUsed.length;

  const jpeg = new Uint8Array(2 + 2 + app1Length + 2);
  jpeg[0] = 0xff;
  jpeg[1] = 0xd8; // SOI
  jpeg[2] = 0xff;
  jpeg[3] = 0xe1; // APP1
  jpeg[4] = (app1Length >> 8) & 0xff;
  jpeg[5] = app1Length & 0xff;
  jpeg.set(exifHeader, 6);
  jpeg.set(tiffUsed, 6 + exifHeader.length);
  jpeg[jpeg.length - 2] = 0xff;
  jpeg[jpeg.length - 1] = 0xd9; // EOI
  return jpeg;
}

describe('EXIF parsing and property coordinate mapping', () => {
  it('extracts GPS coordinates and GPSImgDirection compass heading from JPEG EXIF bytes', async () => {
    const jpeg = buildExifJpeg({
      latDeg: 35.7801,
      latRef: 'N',
      lonDeg: 78.6402,
      lonRef: 'W',
      imgDirectionDeg: 327.5,
      imgDirectionRef: 'T',
    });

    const parsed = await parseSitePhotoExif(jpeg);

    expect(parsed.exifDetected).toBe(true);
    expect(parsed.latitude).toBeCloseTo(35.7801, 4);
    expect(parsed.longitude).toBeCloseTo(-78.6402, 4);
    expect(parsed.headingDeg).toBeCloseTo(327.5, 1);
    expect(parsed.headingRef).toBe('T');
  });

  it('falls back gracefully when EXIF data is absent or buffer is not a JPEG', async () => {
    const emptyBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const parsedPng = await parseSitePhotoExif(emptyBytes);
    expect(parsedPng.exifDetected).toBe(false);
    expect(parsedPng.latitude).toBeUndefined();
    expect(parsedPng.longitude).toBeUndefined();
    expect(parsedPng.headingDeg).toBeUndefined();

    const corrupt = await parseSitePhotoExif(new Uint8Array([1, 2, 3]));
    expect(corrupt.exifDetected).toBe(false);
  });

  it('handles partial EXIF with compass heading only and no GPS', async () => {
    const jpeg = buildExifJpeg({
      imgDirectionDeg: 92,
      imgDirectionRef: 'M',
    });

    const parsed = await parseSitePhotoExif(jpeg);
    expect(parsed.exifDetected).toBe(true);
    expect(parsed.latitude).toBeUndefined();
    expect(parsed.longitude).toBeUndefined();
    expect(parsed.headingDeg).toBeCloseTo(92, 1);
    expect(parsed.headingRef).toBe('M');
  });

  it('maps compass heading to screen heading accounting for site northAngleDeg', () => {
    // True North (0°) points 18° clockwise from screen top when northAngleDeg = 18
    expect(compassHeadingToScreenHeading(0, 18)).toBe(18);
    expect(compassHeadingToScreenHeading(342, 18)).toBe(0);
    expect(compassHeadingToScreenHeading(350, 25)).toBe(15);
  });

  it('projects GPS coordinates near site center into property feet accounting for northAngleDeg', () => {
    const site = {
      latitude: 35.78,
      longitude: -78.64,
      lotWidthFt: 80,
      lotHeightFt: 110,
      northAngleDeg: 0,
    };

    // Exact site center GPS -> (40, 55)
    const center = gpsToPropertyPosition(35.78, -78.64, site);
    expect(center.inBounds).toBe(true);
    expect(center.position.x).toBeCloseTo(40, 2);
    expect(center.position.y).toBeCloseTo(55, 2);

    // Slightly south of center -> higher Y (screen Y points down)
    const south = gpsToPropertyPosition(35.78 - 0.0001, -78.64, site);
    expect(south.inBounds).toBe(true);
    expect(south.position.x).toBeCloseTo(40, 1);
    expect(south.position.y).toBeGreaterThan(80);

    // Far-away GPS clamps safely inside lot bounds and flags inBounds = false
    const farAway = gpsToPropertyPosition(34.0, -78.64, site);
    expect(farAway.inBounds).toBe(false);
    expect(farAway.position.x).toBeGreaterThanOrEqual(4);
    expect(farAway.position.x).toBeLessThanOrEqual(76);
    expect(farAway.position.y).toBeGreaterThanOrEqual(4);
    expect(farAway.position.y).toBeLessThanOrEqual(106);
  });

  it('estimates horizontal FOV from 35mm equivalent focal length with sensible clamp', () => {
    expect(estimateFovFromFocalLength35mm(26)).toBeGreaterThan(60);
    expect(estimateFovFromFocalLength35mm(50)).toBeCloseTo(39.6, 0);
    expect(estimateFovFromFocalLength35mm(undefined)).toBe(56);
  });

  it('extracts EXIF Orientation without falsely flagging exifDetected and spreads overlapping pins', async () => {
    const rotatedNoGps = buildExifJpeg({ orientation: 6 });
    const parsed = await parseSitePhotoExif(rotatedNoGps);
    expect(parsed.orientation).toBe(6);
    expect(parsed.exifDetected).toBe(false);

    const occupied = [{ x: 4, y: 4 }];
    const p2 = spreadOverlappingPinPosition({ x: 4, y: 4 }, occupied, 80, 100, 6);
    expect(Math.hypot(p2.x - 4, p2.y - 4)).toBeGreaterThanOrEqual(5.9);
    expect(p2.x).toBeGreaterThanOrEqual(4);
    expect(p2.y).toBeGreaterThanOrEqual(4);
  });

  it('detects blank default coordinates and computes outlier-resistant median EXIF GPS', () => {
    expect(isDefaultBlankCoordinates(39.83, -98.58)).toBe(true);
    expect(isDefaultBlankCoordinates(39.76, -75.51)).toBe(false);

    expect(computeMedianGps([{ exifLatitude: undefined }])).toBeNull();
    expect(
      computeMedianGps([
        { exifLatitude: 39.7592, exifLongitude: -75.5082 },
        { exifLatitude: 39.7594, exifLongitude: -75.5081 },
        { exifLatitude: 45.0, exifLongitude: -90.0 },
      ]),
    ).toEqual({ latitude: 39.7594, longitude: -75.5082 });

    expect(
      computeMedianGps([
        { exifLatitude: 39.759, exifLongitude: -75.508 },
        { exifLatitude: 39.76, exifLongitude: -75.509 },
      ]),
    ).toEqual({ latitude: 39.7595, longitude: -75.5085 });
  });
});

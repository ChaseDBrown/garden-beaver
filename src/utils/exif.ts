import * as exifr from 'exifr';
import type { Point } from '../types/domain';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const FEET_PER_DEG_LAT = 364_000;
const DEFAULT_FOV_DEG = 56;

export const DEFAULT_BLANK_LATITUDE = 39.83;
export const DEFAULT_BLANK_LONGITUDE = -98.58;

export function isDefaultBlankCoordinates(latitude: number, longitude: number): boolean {
  return (
    Math.abs(latitude - DEFAULT_BLANK_LATITUDE) < 0.01 &&
    Math.abs(longitude - DEFAULT_BLANK_LONGITUDE) < 0.01
  );
}

/**
 * Computes the median latitude and longitude across photos containing valid EXIF GPS tags.
 */
export function computeMedianGps(
  photos: ReadonlyArray<{ exifLatitude?: number; exifLongitude?: number }>,
): { latitude: number; longitude: number } | null {
  const lats: number[] = [];
  const lons: number[] = [];
  for (const photo of photos) {
    if (
      typeof photo.exifLatitude === 'number' &&
      Number.isFinite(photo.exifLatitude) &&
      typeof photo.exifLongitude === 'number' &&
      Number.isFinite(photo.exifLongitude)
    ) {
      lats.push(photo.exifLatitude);
      lons.push(photo.exifLongitude);
    }
  }
  if (lats.length === 0 || lons.length === 0) return null;

  lats.sort((a, b) => a - b);
  lons.sort((a, b) => a - b);
  const mid = Math.floor(lats.length / 2);
  const medianLat =
    lats.length % 2 === 1 ? lats[mid]! : (lats[mid - 1]! + lats[mid]!) / 2;
  const medianLon =
    lons.length % 2 === 1 ? lons[mid]! : (lons[mid - 1]! + lons[mid]!) / 2;

  return {
    latitude: Math.round(medianLat * 1_000_000) / 1_000_000,
    longitude: Math.round(medianLon * 1_000_000) / 1_000_000,
  };
}

export interface ParsedPhotoExif {
  exifDetected: boolean;
  latitude?: number;
  longitude?: number;
  headingDeg?: number;
  headingRef?: 'T' | 'M';
  focalLength35mm?: number;
  takenAt?: string;
  orientation?: number;
}

export interface SiteProjectionReference {
  latitude: number;
  longitude: number;
  lotWidthFt: number;
  lotHeightFt: number;
  northAngleDeg: number;
}

export interface ProjectedGpsPosition {
  position: Point;
  inBounds: boolean;
}

/**
 * Extracts GPS coordinates and compass heading (`GPSImgDirection`) from a Site Photo
 * binary buffer or File/Blob, returning a safe fallback when EXIF is missing or unreadable.
 */
export async function parseSitePhotoExif(
  input: Blob | ArrayBuffer | Uint8Array,
): Promise<ParsedPhotoExif> {
  try {
    const tags = (await exifr.parse(input, {
      gps: true,
      exif: true,
      tiff: true,
      xmp: false,
      icc: false,
      iptc: false,
    })) as Record<string, unknown> | undefined;

    const rawOrientation = await exifr.orientation(input).catch(() => undefined);
    const orientation =
      typeof rawOrientation === 'number' &&
      Number.isInteger(rawOrientation) &&
      rawOrientation >= 1 &&
      rawOrientation <= 8
        ? rawOrientation
        : undefined;

    if (!tags) {
      return { exifDetected: false, ...(orientation !== undefined ? { orientation } : {}) };
    }

    const latitude =
      typeof tags.latitude === 'number' && Number.isFinite(tags.latitude)
        ? tags.latitude
        : undefined;
    const longitude =
      typeof tags.longitude === 'number' && Number.isFinite(tags.longitude)
        ? tags.longitude
        : undefined;

    const rawDirection = tags.GPSImgDirection;
    const headingDeg =
      typeof rawDirection === 'number' && Number.isFinite(rawDirection)
        ? normalizeDegrees(rawDirection)
        : undefined;

    const rawRef = tags.GPSImgDirectionRef;
    const headingRef: 'T' | 'M' | undefined =
      rawRef === 'T' || rawRef === 'M' ? rawRef : undefined;

    const rawFocal = tags.FocalLengthIn35mmFilm;
    const focalLength35mm =
      typeof rawFocal === 'number' && Number.isFinite(rawFocal) && rawFocal > 0
        ? rawFocal
        : undefined;

    const rawDate = tags.DateTimeOriginal ?? tags.CreateDate;
    const takenAt =
      rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
        ? rawDate.toISOString()
        : typeof rawDate === 'string'
          ? rawDate
          : undefined;

    const hasGps = latitude !== undefined && longitude !== undefined;
    const exifDetected = hasGps || headingDeg !== undefined;

    return {
      exifDetected,
      latitude,
      longitude,
      headingDeg,
      headingRef,
      focalLength35mm,
      takenAt,
      orientation,
    };
  } catch {
    return { exifDetected: false };
  }
}

export function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Converts a compass bearing (degrees clockwise from True North) to canvas screen
 * heading (degrees clockwise from screen top) using the site's `northAngleDeg`.
 */
export function compassHeadingToScreenHeading(
  compassHeadingDeg: number,
  northAngleDeg: number,
): number {
  return normalizeDegrees(compassHeadingDeg + northAngleDeg);
}

/**
 * Estimates horizontal field-of-view angle in degrees from a 35mm-equivalent focal length.
 */
export function estimateFovFromFocalLength35mm(focalLength35mm?: number): number {
  if (!focalLength35mm || !Number.isFinite(focalLength35mm) || focalLength35mm <= 0) {
    return DEFAULT_FOV_DEG;
  }
  const fov = 2 * Math.atan(36 / (2 * focalLength35mm)) * RAD_TO_DEG;
  return Math.max(25, Math.min(110, Math.round(fov * 10) / 10));
}

/**
 * Projects EXIF GPS coordinates onto the calibrated property canvas (feet, SVG Y-down),
 * clamping safely inside the lot margin if the photo was captured far outside the site.
 */
export function gpsToPropertyPosition(
  latitude: number,
  longitude: number,
  site: SiteProjectionReference,
): ProjectedGpsPosition {
  const northFt = (latitude - site.latitude) * FEET_PER_DEG_LAT;
  const eastFt =
    (longitude - site.longitude) * FEET_PER_DEG_LAT * Math.cos(site.latitude * DEG_TO_RAD);

  const theta = site.northAngleDeg * DEG_TO_RAD;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const screenDx = eastFt * cosT + northFt * sinT;
  const screenDy = eastFt * sinT - northFt * cosT;

  const rawX = site.lotWidthFt / 2 + screenDx;
  const rawY = site.lotHeightFt / 2 + screenDy;

  const margin = 4;
  const minX = Math.min(margin, site.lotWidthFt / 2);
  const maxX = Math.max(minX, site.lotWidthFt - margin);
  const minY = Math.min(margin, site.lotHeightFt / 2);
  const maxY = Math.max(minY, site.lotHeightFt - margin);

  const inBounds =
    rawX >= 0 && rawX <= site.lotWidthFt && rawY >= 0 && rawY <= site.lotHeightFt;

  return {
    position: {
      x: Math.round(Math.max(minX, Math.min(maxX, rawX)) * 10) / 10,
      y: Math.round(Math.max(minY, Math.min(maxY, rawY)) * 10) / 10,
    },
    inBounds,
  };
}

/**
 * Offsets a candidate Site Photo pin position using an expanding ring search whenever
 * it would overlap any occupied pin within `minSpacingFt`, clamped inside the lot margin.
 */
export function spreadOverlappingPinPosition(
  candidate: Point,
  occupied: readonly Point[],
  lotWidthFt: number,
  lotHeightFt: number,
  minSpacingFt = Math.max(4, Math.min(lotWidthFt, lotHeightFt) * 0.05),
): Point {
  const margin = Math.min(4, lotWidthFt / 2, lotHeightFt / 2);
  const minX = margin;
  const maxX = Math.max(minX, lotWidthFt - margin);
  const minY = margin;
  const maxY = Math.max(minY, lotHeightFt - margin);

  const clampPt = (pt: Point): Point => ({
    x: Math.round(Math.max(minX, Math.min(maxX, pt.x)) * 10) / 10,
    y: Math.round(Math.max(minY, Math.min(maxY, pt.y)) * 10) / 10,
  });

  const minDistToOccupied = (pt: Point): number => {
    let minD = Infinity;
    for (const other of occupied) {
      const d = Math.hypot(pt.x - other.x, pt.y - other.y);
      if (d < minD) minD = d;
    }
    return minD;
  };

  const base = clampPt(candidate);
  if (occupied.length === 0 || minDistToOccupied(base) >= minSpacingFt) {
    return base;
  }

  let best = base;
  let bestDist = minDistToOccupied(base);
  const stepsPerRing = 12;

  for (let ring = 1; ring <= 8; ring++) {
    const radius = ring * minSpacingFt;
    for (let step = 0; step < stepsPerRing; step++) {
      const angle = (step / stepsPerRing) * Math.PI * 2 + ring * 0.35;
      const testPt = clampPt({
        x: base.x + Math.cos(angle) * radius,
        y: base.y + Math.sin(angle) * radius,
      });
      const dist = minDistToOccupied(testPt);
      if (dist >= minSpacingFt) {
        return testPt;
      }
      if (dist > bestDist) {
        bestDist = dist;
        best = testPt;
      }
    }
  }

  return best;
}

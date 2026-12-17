import * as exifr from 'exifr';
import type { Point } from '../types/domain';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const FEET_PER_DEG_LAT = 364_000;
const DEFAULT_FOV_DEG = 56;

export interface ParsedPhotoExif {
  exifDetected: boolean;
  latitude?: number;
  longitude?: number;
  headingDeg?: number;
  headingRef?: 'T' | 'M';
  focalLength35mm?: number;
  takenAt?: string;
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

    if (!tags) {
      return { exifDetected: false };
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

import {
  distancePointToPolygonEdges,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
} from '../engine/geometry';
import type {
  ExtractionRunMetadata,
  Point,
  PropertySurvey,
  SiteBase,
  SitePhoto,
} from '../types/domain';
import {
  compassHeadingToScreenHeading,
  estimateFovFromFocalLength35mm,
  gpsToPropertyPosition,
  normalizeDegrees,
  parseSitePhotoExif,
  spreadOverlappingPinPosition,
  type SiteProjectionReference,
} from '../utils/exif';
import {
  cropImageBlob,
  type CropImageResult,
  DEFAULT_VISION_MAX_JSON_BYTES,
  drawCoordinateGridOverlay,
  drawVerificationOverlayImage,
  fitImagesToPayloadBudget,
  HARD_VISION_MAX_JSON_BYTES,
  isUsableLotBoundingBox,
  normalizeImageOrientation,
  snapAxisAlignedLotBoundary,
  snapPolygonEdgesToCadSegments,
} from '../utils/imageProcessing';
import { toProviderTargetConfig, type VisionSettings } from './appPrefs';
import {
  buildOfflineFixtureExtraction,
  buildOfflineFixturePhotoAnalysis,
} from './offlineFixtures';
import type {
  ExistingSiteSummary,
  ProviderTargetConfig,
  VisionExtractionTask,
  VisionImageInput,
  VisionMediaResolution,
  VisionSiteContext,
  VisionSitePhotoInput,
} from './providerTransport';
import {
  extractSurveyPdfSegments,
  getSurveyPdfPageDimensions,
  processSurveyUpload,
  renderSurveyPdfPage,
  type CadSegmentPx,
} from './surveyPdf';
import {
  extractJsonCandidate,
  LocateLotOutputSchema,
  mapExtractionPoints,
  parseSitePhotoAnalysisResponse,
  parseVisionExtractionResponse,
  roundTenths,
  type LocateLotOutput,
  type SitePhotoAnalysisOutput,
  type VisionExtractionOutput,
} from './visionSchemas';

// ---------------------------------------------------------------------------
// Narrow Adapter Interfaces (AssetStore & VisionTransport)
// ---------------------------------------------------------------------------

export interface SiteAssetStore {
  saveAsset(assetId: string, blob: Blob): Promise<string | undefined>;
  loadAsset(assetId: string): Promise<Blob | null>;
}

export interface VisionTransportRequest {
  provider: ProviderTargetConfig;
  task: VisionExtractionTask;
  mediaResolution?: VisionMediaResolution;
  surveyImage?: VisionImageInput;
  sitePhotos?: VisionSitePhotoInput[];
  siteContext?: VisionSiteContext;
}

export interface VisionTransportResponse {
  ok: boolean;
  status: number;
  rawText?: string;
  errorMessage?: string;
}

export interface VisionTransport {
  extract(request: VisionTransportRequest): Promise<VisionTransportResponse>;
}

export function createFetchVisionTransport(
  fetchImpl: typeof fetch = globalThis.fetch,
): VisionTransport {
  return {
    async extract(request) {
      const res = await fetchImpl('/api/vision/extract', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        rawText?: string;
        error?: { message?: string };
      } | null;
      return {
        ok: Boolean(res.ok && json?.ok && typeof json.rawText === 'string'),
        status: res.status,
        rawText: typeof json?.rawText === 'string' ? json.rawText : undefined,
        errorMessage: json?.error?.message,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Patch & Result Contracts
// ---------------------------------------------------------------------------

export interface IngestionSummary {
  kind: 'ok' | 'partial';
  headline: string;
  details?: string;
}

export interface SiteExtractionPatch {
  extraction: Partial<VisionExtractionOutput>;
  surveyPatch?: Partial<PropertySurvey>;
  summary: IngestionSummary;
  warnings: string[];
  resizeNotice?: string;
}

export type ExtractSiteFromSurveyResult =
  | { status: 'ok' | 'partial'; patch: SiteExtractionPatch }
  | {
      status: 'error';
      errorCode:
        | 'MISSING_MEDIA'
        | 'PAYLOAD_TOO_LARGE'
        | 'PROXY_ERROR'
        | 'NETWORK_ERROR'
        | 'INVALID_JSON'
        | 'SCHEMA_VALIDATION_FAILED';
      message: string;
      warnings: string[];
    };

export interface PhotoAnalysisPatch {
  analysis: SitePhotoAnalysisOutput;
  summary: {
    kind: 'ok';
    headline: string;
    details?: string;
  };
  warnings: string[];
  resizeNotice?: string;
  provider?: string;
  model?: string;
}

export type AnalyzePlacedPhotosResult =
  | { status: 'ok'; patch: PhotoAnalysisPatch }
  | {
      status: 'error';
      errorCode:
        | 'MISSING_MEDIA'
        | 'PAYLOAD_TOO_LARGE'
        | 'PROXY_ERROR'
        | 'NETWORK_ERROR'
        | 'INVALID_JSON'
        | 'SCHEMA_VALIDATION_FAILED';
      message: string;
      warnings: string[];
    };

export interface IngestSurveyFileOptions {
  assetStore: SiteAssetStore;
  existingOpacity?: number;
  processUploadImpl?: typeof processSurveyUpload;
}

export interface IngestSurveyFileResult {
  survey: PropertySurvey;
}

export interface SelectSurveyPdfPageOptions {
  assetStore: SiteAssetStore;
  renderPdfPageImpl?: typeof renderSurveyPdfPage;
}

export interface SelectSurveyPdfPageResult {
  surveyPatch: Partial<PropertySurvey>;
}

export interface IngestSitePhotosOptions {
  assetStore: SiteAssetStore;
  parseExifImpl?: typeof parseSitePhotoExif;
  normalizeOrientationImpl?: typeof normalizeImageOrientation;
}

export interface IngestSitePhotosResult {
  photos: SitePhoto[];
}

// ---------------------------------------------------------------------------
// Internal ID & Binary Helpers
// ---------------------------------------------------------------------------

function makeAssetId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Site Photo';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(
    typeof blob.arrayBuffer === 'function'
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer(),
  );
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resolveProviderMeta(provider: ProviderTargetConfig): {
  providerLabel: string;
  activeModel: string;
} {
  if (provider.mode === 'offline-fixture') {
    return { providerLabel: 'offline-fixture', activeModel: 'deterministic-fixture-v1' };
  }
  if (provider.mode === 'local-openai') {
    return { providerLabel: 'local-openai', activeModel: provider.model };
  }
  return { providerLabel: provider.byokProvider, activeModel: provider.model };
}

// ---------------------------------------------------------------------------
// Shared Site Photo GPS Pin Projection & Insights Formatting
// ---------------------------------------------------------------------------

/**
 * Formats a single Existing Feature into a concise insight string for SitePhoto.extractedInsights.
 */
export function formatExistingFeatureInsight(feat: {
  name: string;
  stratum: string;
  canopyRadiusFt: number;
  heightFt: number;
}): string {
  return `${feat.name} (${feat.stratum}, ~${Math.round(feat.canopyRadiusFt * 2)} ft spread, ~${Math.round(feat.heightFt)} ft tall)`;
}

/**
 * Attaches formatted Existing Feature insights onto their matching source Site Photos,
 * deduplicating against existing insights.
 */
export function attachPhotoInsights(
  photos: readonly SitePhoto[],
  features: ReadonlyArray<{
    sourcePhotoId?: string;
    name: string;
    stratum: string;
    canopyRadiusFt: number;
    heightFt: number;
  }>,
): SitePhoto[] {
  const insightsByPhoto = new Map<string, string[]>();
  for (const feat of features) {
    if (!feat.sourcePhotoId) continue;
    const summary = formatExistingFeatureInsight(feat);
    const existing = insightsByPhoto.get(feat.sourcePhotoId) ?? [];
    existing.push(summary);
    insightsByPhoto.set(feat.sourcePhotoId, existing);
  }

  return photos.map((photo) => {
    const newInsights = insightsByPhoto.get(photo.id);
    if (!newInsights || newInsights.length === 0) return photo;
    return {
      ...photo,
      extractedInsights: Array.from(new Set([...photo.extractedInsights, ...newInsights])),
    };
  });
}

/**
 * Re-projects all unmoved EXIF GPS Site Photos onto updated lot bounds / coordinates
 * and updates EXIF compass headings when Compass North changes.
 */
export function reprojectUnmovedGpsPhotos(
  photos: readonly SitePhoto[],
  siteRef: SiteProjectionReference,
  prevNorth: number,
  nextNorth: number,
): SitePhoto[] {
  const northDelta = nextNorth - prevNorth;
  const occupied: Point[] = [];
  for (const photo of photos) {
    const hasGps = photo.exifLatitude !== undefined && photo.exifLongitude !== undefined;
    if (!hasGps || photo.manualPosition) {
      occupied.push(photo.position);
    }
  }

  return photos.map((photo) => {
    let nextHeading = photo.headingDeg;
    if (photo.exifHeadingDeg !== undefined) {
      nextHeading = compassHeadingToScreenHeading(photo.exifHeadingDeg, nextNorth);
    } else if (photo.exifDetected && northDelta !== 0) {
      nextHeading = normalizeDegrees(photo.headingDeg + northDelta);
    }

    const hasGps = photo.exifLatitude !== undefined && photo.exifLongitude !== undefined;
    if (!hasGps || photo.manualPosition) {
      return nextHeading === photo.headingDeg ? photo : { ...photo, headingDeg: nextHeading };
    }

    const projected = gpsToPropertyPosition(photo.exifLatitude!, photo.exifLongitude!, siteRef);
    const spreadPos = spreadOverlappingPinPosition(
      projected.position,
      occupied,
      siteRef.lotWidthFt,
      siteRef.lotHeightFt,
    );
    occupied.push(spreadPos);

    return {
      ...photo,
      position: spreadPos,
      headingDeg: nextHeading,
      exifClamped: !projected.inBounds,
    };
  });
}

// ---------------------------------------------------------------------------
// Internal Geometry, Clutter Filtering, Setbacks & CAD Loop Helpers
// (Folded from visionGeometry.ts and cadRegions.ts)
// ---------------------------------------------------------------------------

// glossary-ok
const CLUTTER_NAME_REGEX = /\b(compass|north\s+arrow|scale\s+bar|legend|title\s+block|surveyor|stamp|seal|signature|vicinity|key\s+map|sheet\s+border|revision\s+block|easement|setback|right[\s-]+of[\s-]+way|r\.?o\.?w\.?|public\s+street|roadway|neighbor(?:ing)?|adjacent\s+(?:lot|property|parcel))\b/i;

const LOT_BOUNDARY_TOLERANCE_FT = 3;

function isPointOnOrNearLot(pt: Point, lotBoundary: readonly Point[]): boolean {
  return (
    pointInPolygon(pt, lotBoundary) ||
    distancePointToPolygonEdges(pt, lotBoundary) <= LOT_BOUNDARY_TOLERANCE_FT
  );
}

function isPolygonOnOrNearLot(points: readonly Point[], lotBoundary: readonly Point[]): boolean {
  if (points.length === 0) return false;
  const centroid = polygonCentroid(points);
  if (isPointOnOrNearLot(centroid, lotBoundary)) return true;
  return points.some((pt) => isPointOnOrNearLot(pt, lotBoundary));
}

// glossary-ok
const TOPOGRAPHIC_SLOPE_CUE_REGEX = /\b(contour|elevation|spot\s+grade|grade\s+arrow|topograph(?:y|ic)?)\b/i;

function stripExtraneousExtractedItems(
  data: Partial<VisionExtractionOutput>,
  options: { suppressWholeLotSlope?: boolean } = {},
): { data: Partial<VisionExtractionOutput>; strippedNames: string[] } {
  const strippedNames: string[] = [];
  const hasLotBoundary = Boolean(data.lotBoundary && data.lotBoundary.length >= 3);
  const lotBoundary = data.lotBoundary ?? [];

  const nextObstacles = data.obstacles?.filter((obs) => {
    if (CLUTTER_NAME_REGEX.test(obs.name)) {
      strippedNames.push(obs.name);
      return false;
    }
    if (hasLotBoundary && !isPolygonOnOrNearLot(obs.points, lotBoundary)) {
      strippedNames.push(`${obs.name} (outside lot)`);
      return false;
    }
    return true;
  });

  const housePolygons = (nextObstacles ?? data.obstacles ?? []).filter(
    (obs) => obs.kind === 'house' && obs.points.length >= 3,
  );

  const nextFeatures = data.existingFeatures?.filter((feat) => {
    if (CLUTTER_NAME_REGEX.test(feat.name)) {
      strippedNames.push(feat.name);
      return false;
    }
    if (hasLotBoundary && !isPointOnOrNearLot(feat.center, lotBoundary)) {
      strippedNames.push(`${feat.name} (outside lot)`);
      return false;
    }
    if (housePolygons.some((house) => pointInPolygon(feat.center, house.points))) {
      strippedNames.push(`${feat.name} (inside house footprint)`);
      return false;
    }
    return true;
  });

  const lotArea = hasLotBoundary ? polygonArea(lotBoundary) : 0;
  const nextSlopeZones = data.slopeZones?.filter((zone) => {
    if (CLUTTER_NAME_REGEX.test(zone.name)) {
      strippedNames.push(zone.name);
      return false;
    }
    if (hasLotBoundary && !isPolygonOnOrNearLot(zone.points, lotBoundary)) {
      strippedNames.push(`${zone.name} (outside lot)`);
      return false;
    }
    if (options.suppressWholeLotSlope && lotArea > 10) {
      const zoneArea = polygonArea(zone.points);
      if (zoneArea >= lotArea * 0.85 && !TOPOGRAPHIC_SLOPE_CUE_REGEX.test(zone.notes ?? '')) {
        strippedNames.push(`${zone.name} (unverified whole-lot slope)`);
        return false;
      }
    }
    return true;
  });

  const mergedClutter = Array.from(
    new Set([...(data.strippedClutter ?? []), ...strippedNames]),
  );

  return {
    data: {
      ...data,
      ...(nextObstacles !== undefined ? { obstacles: nextObstacles } : {}),
      ...(nextFeatures !== undefined ? { existingFeatures: nextFeatures } : {}),
      ...(nextSlopeZones !== undefined ? { slopeZones: nextSlopeZones } : {}),
      ...(data.strippedClutter !== undefined || strippedNames.length > 0
        ? { strippedClutter: mergedClutter }
        : {}),
    },
    strippedNames,
  };
}

function parsePrintedScaleFtPerInch(
  scaleText: string | undefined,
): { ftPerInch: number; normalizedLabel: string } | null {
  if (!scaleText || !scaleText.trim()) return null;
  const cleaned = scaleText.trim();

  const fracMatch = cleaned.match(
    /(\d+)\s*\/\s*(\d+)\s*(?:"|in\.?|inch(?:es)?)\s*=\s*(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet)(?:\s*-?\s*0+(?:"|in\.?)?)?/i,
  );
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    const feet = Number(fracMatch[3]);
    if (den > 0 && num > 0 && feet > 0) {
      const inches = num / den;
      const ftPerInch = feet / inches;
      if (Number.isFinite(ftPerInch) && ftPerInch >= 1 && ftPerInch <= 500) {
        return { ftPerInch, normalizedLabel: `${num}/${den}" = ${feet}'` };
      }
    }
  }

  const engMatch = cleaned.match(
    /\b1(?:\.0+)?\s*(?:"|in\.?|inch(?:es)?)\s*=\s*(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet)(?:\s*-?\s*0+(?:"|in\.?)?)?/i,
  );
  if (engMatch) {
    const ftPerInch = Number(engMatch[1]);
    if (Number.isFinite(ftPerInch) && ftPerInch >= 1 && ftPerInch <= 500) {
      return { ftPerInch, normalizedLabel: `1" = ${ftPerInch}'` };
    }
  }

  const ratioMatch = cleaned.match(/\b1\s*:\s*(\d+(?:\.\d+)?)\b/);
  if (ratioMatch) {
    const ratio = Number(ratioMatch[1]);
    if (Number.isFinite(ratio) && ratio >= 24 && ratio <= 12_000) {
      const ftPerInch = ratio / 12;
      if (Number.isFinite(ftPerInch) && ftPerInch >= 1 && ftPerInch <= 500) {
        return { ftPerInch, normalizedLabel: `1:${ratio}` };
      }
    }
  }

  return null;
}

function reoriginExtractionToLot(
  data: Partial<VisionExtractionOutput>,
  marginFt = 4,
): { data: Partial<VisionExtractionOutput>; shiftXFt: number; shiftYFt: number } {
  if (!data.lotBoundary || data.lotBoundary.length < 3) {
    return { data, shiftXFt: 0, shiftYFt: 0 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of data.lotBoundary) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const shiftXFt = roundTenths(minX - marginFt);
  const shiftYFt = roundTenths(minY - marginFt);
  const needsShift = Math.abs(shiftXFt) > 0.2 || Math.abs(shiftYFt) > 0.2;

  const shifted = needsShift
    ? mapExtractionPoints(data, (pt) => ({
        x: roundTenths(pt.x - shiftXFt),
        y: roundTenths(pt.y - shiftYFt),
      }))
    : data;

  return {
    data: {
      ...shifted,
      lotWidthFt: roundTenths(Math.max(10, maxX - minX + marginFt * 2)),
      lotHeightFt: roundTenths(Math.max(10, maxY - minY + marginFt * 2)),
    },
    shiftXFt: needsShift ? shiftXFt : 0,
    shiftYFt: needsShift ? shiftYFt : 0,
  };
}

function normalizeSignedDeg(deg: number): number {
  let d = ((deg % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

function computeNorthAngleFromBearing(
  edge: 'left' | 'right' | 'top' | 'bottom',
  bearing: string,
  hintNorthDeg?: number,
): number | null {
  const match = bearing.match(
    /^\s*([NS])\s*(\d+(?:\.\d+)?)\s*(?:°|deg)?\s*(?:(\d+(?:\.\d+)?)\s*(?:'|m|′)?)?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|s|″)?)?\s*([EW])\s*$/i,
  );
  if (!match) return null;

  const ns = match[1]!.toUpperCase();
  const ew = match[5]!.toUpperCase();
  const deg = Number(match[2]);
  const min = match[3] ? Number(match[3]) : 0;
  const sec = match[4] ? Number(match[4]) : 0;
  if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) {
    return null;
  }

  const angle = deg + min / 60 + sec / 3600;
  if (angle < 0 || angle > 90) return null;

  let azimuth: number;
  if (ns === 'N' && ew === 'E') azimuth = angle;
  else if (ns === 'S' && ew === 'E') azimuth = 180 - angle;
  else if (ns === 'S' && ew === 'W') azimuth = 180 + angle;
  else azimuth = 360 - angle;

  const edgeScreenAngle = edge === 'left' || edge === 'right' ? 0 : 90;
  const cand1 = normalizeSignedDeg(-(azimuth - edgeScreenAngle));
  const cand2 = normalizeSignedDeg(cand1 + 180);

  let chosen: number;
  if (hintNorthDeg !== undefined && Number.isFinite(hintNorthDeg)) {
    const dist1 = Math.abs(normalizeSignedDeg(cand1 - hintNorthDeg));
    const dist2 = Math.abs(normalizeSignedDeg(cand2 - hintNorthDeg));
    chosen = dist1 <= dist2 ? cand1 : cand2;
  } else {
    chosen = Math.abs(cand1) <= Math.abs(cand2) ? cand1 : cand2;
  }

  return roundTenths(chosen);
}

function applyObstacleSetbacks(
  data: Partial<VisionExtractionOutput>,
): Partial<VisionExtractionOutput> {
  const lot = data.lotBoundary;
  if (!lot || lot.length !== 4 || !data.obstacles || data.obstacles.length === 0) {
    return data;
  }

  const slopeLimit = Math.tan((2.5 * Math.PI) / 180);
  const edgeKinds: Array<'horizontal' | 'vertical'> = [];
  for (let i = 0; i < 4; i++) {
    const a = lot[i]!;
    const b = lot[(i + 1) % 4]!;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx < 1 && dy < 1) return data;
    if (dx >= dy) {
      if (dy > dx * slopeLimit) return data;
      edgeKinds.push('horizontal');
    } else {
      if (dx > dy * slopeLimit) return data;
      edgeKinds.push('vertical');
    }
  }
  if (edgeKinds[0] === edgeKinds[1] || edgeKinds[0] !== edgeKinds[2] || edgeKinds[1] !== edgeKinds[3]) {
    return data;
  }

  const lotXs = lot.map((p) => p.x);
  const lotYs = lot.map((p) => p.y);
  const lotMinX = Math.min(...lotXs);
  const lotMaxX = Math.max(...lotXs);
  const lotMinY = Math.min(...lotYs);
  const lotMaxY = Math.max(...lotYs);

  const nextObstacles = data.obstacles.map((obs) => {
    if ((obs.kind !== 'house' && obs.kind !== 'porch') || !obs.setbacks || obs.points.length < 3) {
      return obs;
    }

    const xs = obs.points.map((p) => p.x);
    const ys = obs.points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const s = obs.setbacks;
    const minSpan = obs.kind === 'porch' ? 2 : 8;

    const candidateMinY =
      s.rearFt !== undefined ? roundTenths(lotMinY + s.rearFt) : undefined;
    const candidateMaxY =
      s.frontFt !== undefined ? roundTenths(lotMaxY - s.frontFt) : undefined;
    const candidateMinX =
      s.leftFt !== undefined ? roundTenths(lotMinX + s.leftFt) : undefined;
    const candidateMaxX =
      s.rightFt !== undefined ? roundTenths(lotMaxX - s.rightFt) : undefined;

    let targetMinY =
      candidateMinY !== undefined &&
      candidateMinY >= lotMinY &&
      candidateMinY <= lotMaxY &&
      Math.abs(minY - candidateMinY) <= 20
        ? candidateMinY
        : undefined;
    let targetMaxY =
      candidateMaxY !== undefined &&
      candidateMaxY >= lotMinY &&
      candidateMaxY <= lotMaxY &&
      Math.abs(maxY - candidateMaxY) <= 20
        ? candidateMaxY
        : undefined;
    if ((targetMaxY ?? maxY) - (targetMinY ?? minY) < minSpan) {
      targetMinY = undefined;
      targetMaxY = undefined;
    }

    let targetMinX =
      candidateMinX !== undefined &&
      candidateMinX >= lotMinX &&
      candidateMinX <= lotMaxX &&
      Math.abs(minX - candidateMinX) <= 20
        ? candidateMinX
        : undefined;
    let targetMaxX =
      candidateMaxX !== undefined &&
      candidateMaxX >= lotMinX &&
      candidateMaxX <= lotMaxX &&
      Math.abs(maxX - candidateMaxX) <= 20
        ? candidateMaxX
        : undefined;
    if ((targetMaxX ?? maxX) - (targetMinX ?? minX) < minSpan) {
      targetMinX = undefined;
      targetMaxX = undefined;
    }

    if (
      targetMinY === undefined &&
      targetMaxY === undefined &&
      targetMinX === undefined &&
      targetMaxX === undefined
    ) {
      return obs;
    }

    const updatedPoints = obs.points.map((pt) => {
      let x = pt.x;
      let y = pt.y;

      if (targetMinX !== undefined && (Math.abs(pt.x - minX) <= 1.0 || pt.x < targetMinX)) {
        x = targetMinX;
      }
      if (targetMaxX !== undefined && (Math.abs(pt.x - maxX) <= 1.0 || pt.x > targetMaxX)) {
        x = targetMaxX;
      }
      if (targetMinY !== undefined && (Math.abs(pt.y - minY) <= 1.0 || pt.y < targetMinY)) {
        y = targetMinY;
      }
      if (targetMaxY !== undefined && (Math.abs(pt.y - maxY) <= 1.0 || pt.y > targetMaxY)) {
        y = targetMaxY;
      }

      return { x: roundTenths(x), y: roundTenths(y) };
    });

    return {
      ...obs,
      points: updatedPoints,
    };
  });

  return {
    ...data,
    obstacles: nextObstacles,
  };
}

interface ClosedCadLoop {
  lineWidthPt: number;
  pointsPx: Point[];
  areaPx2: number;
}

function extractClosedCadLoopsByLineWidth(
  segments: readonly CadSegmentPx[],
  options: {
    minLineWidthPt?: number;
    maxLineWidthPt?: number;
    endpointTolPx?: number;
    minAreaPx2?: number;
    maxBucketSegments?: number;
  } = {},
): ClosedCadLoop[] {
  const minLineWidthPt = options.minLineWidthPt ?? 0.45;
  const maxLineWidthPt = options.maxLineWidthPt ?? 0.85;
  const endpointTolPx = options.endpointTolPx ?? 1.2;
  const minAreaPx2 = options.minAreaPx2 ?? 400;
  const maxBucketSegments = options.maxBucketSegments ?? 400;

  const buckets = new Map<string, CadSegmentPx[]>();
  for (const seg of segments) {
    if (seg.lineWidthPt < minLineWidthPt || seg.lineWidthPt > maxLineWidthPt) continue;
    const key = seg.lineWidthPt.toFixed(2);
    const list = buckets.get(key);
    if (list) {
      list.push(seg);
    } else {
      buckets.set(key, [seg]);
    }
  }

  const loops: ClosedCadLoop[] = [];

  for (const [lwKey, bucket] of buckets.entries()) {
    if (bucket.length < 3 || bucket.length > maxBucketSegments) continue;

    const vertices: Array<{ sumX: number; sumY: number; count: number; x: number; y: number }> = [];
    const getOrCreateVertex = (px: number, py: number): number => {
      let bestIdx = -1;
      let bestDist = endpointTolPx;
      for (let i = 0; i < vertices.length; i++) {
        const v = vertices[i]!;
        const d = Math.hypot(px - v.x, py - v.y);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const v = vertices[bestIdx]!;
        v.sumX += px;
        v.sumY += py;
        v.count += 1;
        v.x = v.sumX / v.count;
        v.y = v.sumY / v.count;
        return bestIdx;
      }
      vertices.push({ sumX: px, sumY: py, count: 1, x: px, y: py });
      return vertices.length - 1;
    };

    const rawEdges: Array<[number, number]> = [];
    for (const seg of bucket) {
      const u = getOrCreateVertex(seg.x1, seg.y1);
      const v = getOrCreateVertex(seg.x2, seg.y2);
      if (u !== v) {
        rawEdges.push([u, v]);
      }
    }

    const adj: number[][] = Array.from({ length: vertices.length }, () => []);
    for (const [u, v] of rawEdges) {
      if (!adj[u]!.includes(v)) adj[u]!.push(v);
      if (!adj[v]!.includes(u)) adj[v]!.push(u);
    }

    const visited = new Uint8Array(vertices.length);
    for (let start = 0; start < vertices.length; start++) {
      if (visited[start]) continue;
      const comp: number[] = [];
      const queue = [start];
      visited[start] = 1;
      let allDegreeTwo = true;

      while (queue.length > 0) {
        const u = queue.pop()!;
        comp.push(u);
        const neighbors = adj[u]!;
        if (neighbors.length !== 2) {
          allDegreeTwo = false;
        }
        for (const v of neighbors) {
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }

      if (!allDegreeTwo || comp.length < 4) continue;

      const pointsPx: Point[] = [];
      let prev = -1;
      let curr = comp[0]!;
      for (let step = 0; step < comp.length; step++) {
        const v = vertices[curr]!;
        pointsPx.push({ x: v.x, y: v.y });
        const neighbors = adj[curr]!;
        const next = neighbors[0] === prev ? neighbors[1]! : neighbors[0]!;
        prev = curr;
        curr = next;
        if (curr === comp[0] && step < comp.length - 1) {
          break;
        }
      }

      if (pointsPx.length !== comp.length) continue;
      const areaPx2 = polygonArea(pointsPx);
      if (areaPx2 >= minAreaPx2) {
        loops.push({
          lineWidthPt: Number(lwKey),
          pointsPx,
          areaPx2,
        });
      }
    }
  }

  return loops.sort((a, b) => b.areaPx2 - a.areaPx2);
}

function matchPolygonToClosedCadLoop(
  pointsPx: readonly Point[],
  closedLoops: readonly ClosedCadLoop[],
  renderScale: number,
): ClosedCadLoop | null {
  if (pointsPx.length < 3 || closedLoops.length === 0) return null;
  const polyArea = polygonArea(pointsPx);
  if (polyArea <= 0) return null;

  const safeScale = Math.max(0.25, renderScale);
  const bboxTol = Math.max(12, 8 * safeScale);

  const pXs = pointsPx.map((p) => p.x);
  const pYs = pointsPx.map((p) => p.y);
  const pMinX = Math.min(...pXs);
  const pMaxX = Math.max(...pXs);
  const pMinY = Math.min(...pYs);
  const pMaxY = Math.max(...pYs);
  const polyCentroid = polygonCentroid(pointsPx);

  let bestLoop: ClosedCadLoop | null = null;
  let bestAreaDiff = Infinity;

  for (const loop of closedLoops) {
    if (loop.pointsPx.length < 3) continue;
    const areaDiff = Math.abs(loop.areaPx2 - polyArea) / Math.max(loop.areaPx2, polyArea, 1);
    if (areaDiff > 0.18) continue;

    const loopCentroid = polygonCentroid(loop.pointsPx);
    const centroidAligned =
      pointInPolygon(loopCentroid, pointsPx) || pointInPolygon(polyCentroid, loop.pointsPx);
    if (!centroidAligned) continue;

    const lXs = loop.pointsPx.map((p) => p.x);
    const lYs = loop.pointsPx.map((p) => p.y);
    const lMinX = Math.min(...lXs);
    const lMaxX = Math.max(...lXs);
    const lMinY = Math.min(...lYs);
    const lMaxY = Math.max(...lYs);

    if (
      Math.abs(lMinX - pMinX) <= bboxTol &&
      Math.abs(lMaxX - pMaxX) <= bboxTol &&
      Math.abs(lMinY - pMinY) <= bboxTol &&
      Math.abs(lMaxY - pMaxY) <= bboxTol &&
      areaDiff < bestAreaDiff
    ) {
      bestAreaDiff = areaDiff;
      bestLoop = loop;
    }
  }

  return bestLoop;
}

interface UnderlayPlacement {
  offsetXFt: number;
  offsetYFt: number;
  widthFt: number;
  heightFt: number;
}

function resolveExtractionCoordinates(
  data: Partial<VisionExtractionOutput>,
  surveyDims?: { widthPx: number; heightPx: number },
  options: {
    reorigin?: boolean;
    marginFt?: number;
    pdfRenderScale?: number;
    scaleText?: string;
    suppressWholeLotSlope?: boolean;
    cadSegmentsPx?: readonly CadSegmentPx[];
    skipCadSnapObstacleIndices?: ReadonlySet<number>;
  } = {},
): {
  data: Partial<VisionExtractionOutput>;
  warnings: string[];
  underlayPlacement?: UnderlayPlacement;
  scaleSource?: string;
  scaleText?: string;
} {
  const warnings: string[] = [];
  let resolved: Partial<VisionExtractionOutput> = { ...data };

  const hasValidSurveyDims =
    surveyDims !== undefined && surveyDims.widthPx > 0 && surveyDims.heightPx > 0;

  let sheetWidthFt = resolved.lotWidthFt;
  let sheetHeightFt = resolved.lotHeightFt;
  let scaleSource: string | undefined;
  const rawScaleText = options.scaleText ?? resolved.scaleText;
  const parsedPdfScale = parsePrintedScaleFtPerInch(rawScaleText);
  const resolvedScaleText = parsedPdfScale?.normalizedLabel ?? rawScaleText;

  if (resolved.coordinateSpace === 'normalized-1000' && hasValidSurveyDims) {
    const { widthPx, heightPx } = surveyDims;
    const toPx = (pt: Point): Point => ({
      x: (pt.x / 1000) * widthPx,
      y: (pt.y / 1000) * heightPx,
    });

    const pixelData = mapExtractionPoints(resolved, toPx);

    let calibFtPerPx: number | undefined;
    if (pixelData.calibration && pixelData.calibration.knownDistanceFt > 0) {
      const spanPx = Math.hypot(
        pixelData.calibration.p2.x - pixelData.calibration.p1.x,
        pixelData.calibration.p2.y - pixelData.calibration.p1.y,
      );
      if (spanPx > 1) {
        calibFtPerPx = pixelData.calibration.knownDistanceFt / spanPx;
      }
    }

    let ftPerPx: number | undefined;
    if (options.pdfRenderScale && options.pdfRenderScale > 0 && parsedPdfScale) {
      ftPerPx = parsedPdfScale.ftPerInch / (72 * options.pdfRenderScale);
      scaleSource = `${parsedPdfScale.normalizedLabel} (PDF)`;
      if (calibFtPerPx !== undefined) {
        const diffRatio = Math.abs(calibFtPerPx - ftPerPx) / ftPerPx;
        if (diffRatio > 0.05) {
          warnings.push(
            `2-point calibration differed from printed PDF scale (${parsedPdfScale.normalizedLabel}) by ${Math.round(diffRatio * 100)}% — using exact PDF scale.`,
          );
        }
      }
    } else if (calibFtPerPx !== undefined) {
      ftPerPx = calibFtPerPx;
      scaleSource = '2-point calibration';
    }

    if (
      ftPerPx !== undefined &&
      pixelData.lotWidthFt &&
      pixelData.lotWidthFt > 0 &&
      pixelData.lotBoundary &&
      pixelData.lotBoundary.length >= 3
    ) {
      const xs = pixelData.lotBoundary.map((p) => p.x);
      const pxWidth = Math.max(...xs) - Math.min(...xs);
      if (pxWidth > 1) {
        const impliedLotWidthFt = pxWidth * ftPerPx;
        if (Math.abs(impliedLotWidthFt - pixelData.lotWidthFt) / pixelData.lotWidthFt > 0.25) {
          warnings.push(
            'Calibration ruler and declared lot width differ by more than 25% — verify with the 2-point calibration ruler.',
          );
        }
      }
    }

    if (ftPerPx === undefined && pixelData.lotWidthFt && pixelData.lotWidthFt > 0) {
      if (pixelData.lotBoundary && pixelData.lotBoundary.length >= 3) {
        const xs = pixelData.lotBoundary.map((p) => p.x);
        const pxWidth = Math.max(...xs) - Math.min(...xs);
        if (pxWidth > 1) {
          ftPerPx = pixelData.lotWidthFt / pxWidth;
        }
      }
      if (ftPerPx === undefined) {
        ftPerPx = pixelData.lotWidthFt / widthPx;
      }
      scaleSource = 'declared lot width';
    }

    if (ftPerPx === undefined && pixelData.lotHeightFt && pixelData.lotHeightFt > 0) {
      ftPerPx = pixelData.lotHeightFt / heightPx;
      scaleSource = 'declared lot height';
    }

    if (ftPerPx === undefined || !Number.isFinite(ftPerPx) || ftPerPx <= 0) {
      ftPerPx = 100 / Math.max(widthPx, heightPx);
      scaleSource = 'estimated';
      warnings.push(
        'Could not determine survey scale automatically — verify with the 2-point calibration ruler.',
      );
    }

    sheetWidthFt = roundTenths(widthPx * ftPerPx);
    sheetHeightFt = roundTenths(heightPx * ftPerPx);

    resolved = {
      ...mapExtractionPoints(pixelData, (px) => ({
        x: roundTenths(px.x * ftPerPx!),
        y: roundTenths(px.y * ftPerPx!),
      })),
      lotWidthFt: sheetWidthFt,
      lotHeightFt: sheetHeightFt,
      coordinateSpace: 'feet',
    };

    if (options.cadSegmentsPx && options.cadSegmentsPx.length > 0 && resolved.obstacles) {
      const cadSegmentsFt = options.cadSegmentsPx.map((s) => ({
        x1: s.x1 * ftPerPx!,
        y1: s.y1 * ftPerPx!,
        x2: s.x2 * ftPerPx!,
        y2: s.y2 * ftPerPx!,
      }));
      resolved = {
        ...resolved,
        obstacles: resolved.obstacles.map((obs, obsIdx) =>
          obs.kind === 'fence' || options.skipCadSnapObstacleIndices?.has(obsIdx)
            ? obs
            : {
                ...obs,
                points: snapPolygonEdgesToCadSegments(obs.points, cadSegmentsFt),
              },
        ),
      };
    }
  } else {
    scaleSource = resolved.calibration ? '2-point calibration' : 'extracted dimensions';
    if (resolved.calibration && resolved.calibration.knownDistanceFt > 0) {
      const span = Math.hypot(
        resolved.calibration.p2.x - resolved.calibration.p1.x,
        resolved.calibration.p2.y - resolved.calibration.p1.y,
      );
      if (span > 1e-3) {
        const factor = resolved.calibration.knownDistanceFt / span;
        if (Math.abs(factor - 1) > 0.02) {
          resolved = {
            ...mapExtractionPoints(resolved, (pt) => ({
              x: roundTenths(pt.x * factor),
              y: roundTenths(pt.y * factor),
            })),
            ...(resolved.lotWidthFt !== undefined
              ? { lotWidthFt: roundTenths(resolved.lotWidthFt * factor) }
              : {}),
            ...(resolved.lotHeightFt !== undefined
              ? { lotHeightFt: roundTenths(resolved.lotHeightFt * factor) }
              : {}),
          };
          sheetWidthFt = resolved.lotWidthFt;
          sheetHeightFt = resolved.lotHeightFt;
        }
      }
    }

    if (
      resolved.lotBoundary &&
      resolved.lotBoundary.length >= 3 &&
      (resolved.lotWidthFt || resolved.lotHeightFt)
    ) {
      const maxX = Math.max(...resolved.lotBoundary.map((p) => p.x));
      const maxY = Math.max(...resolved.lotBoundary.map((p) => p.y));
      const maxDeclared = Math.max(resolved.lotWidthFt ?? 0, resolved.lotHeightFt ?? 0);
      if (maxDeclared > 0 && Math.max(maxX, maxY) > maxDeclared * 1.5) {
        warnings.push(
          'Extracted boundary exceeds declared lot bounds — check the 2-point calibration ruler.',
        );
      }
    }
  }

  resolved = applyObstacleSetbacks(resolved);

  resolved = stripExtraneousExtractedItems(resolved, {
    suppressWholeLotSlope: options.suppressWholeLotSlope,
  }).data;

  let underlayPlacement: UnderlayPlacement | undefined;
  if (options.reorigin) {
    const preShiftWidth = sheetWidthFt ?? resolved.lotWidthFt;
    const preShiftHeight = sheetHeightFt ?? resolved.lotHeightFt;
    const reorigined = reoriginExtractionToLot(resolved, options.marginFt ?? 4);
    resolved = reorigined.data;
    if (preShiftWidth && preShiftHeight) {
      underlayPlacement = {
        offsetXFt: roundTenths(-reorigined.shiftXFt),
        offsetYFt: roundTenths(-reorigined.shiftYFt),
        widthFt: preShiftWidth,
        heightFt: preShiftHeight,
      };
    }
  }

  const w = resolved.lotWidthFt;
  const h = resolved.lotHeightFt;
  if (
    (w !== undefined && (w > 2000 || w < 5)) ||
    (h !== undefined && (h > 2000 || h < 5))
  ) {
    warnings.push(
      'Extracted dimensions look unusually large or small — verify with the 2-point calibration ruler.',
    );
  }

  return {
    data: resolved,
    warnings,
    underlayPlacement,
    scaleSource,
    scaleText: resolvedScaleText,
  };
}

function buildExistingSiteSummary(site: SiteBase): ExistingSiteSummary {
  return {
    lotBoundary: site.lotBoundary.map((pt) => ({ x: pt.x, y: pt.y })),
    lotWidthFt: site.lotWidthFt,
    lotHeightFt: site.lotHeightFt,
    northAngleDeg: site.northAngleDeg,
    obstacles: site.obstacles.map((obs) => ({
      id: obs.id,
      name: obs.name,
      kind: obs.kind,
      heightFt: obs.heightFt,
      points: obs.points.map((pt) => ({ x: pt.x, y: pt.y })),
    })),
    existingFeatures: site.existingFeatures.map((feat) => ({
      id: feat.id,
      name: feat.name,
      kind: feat.kind,
      center: { x: feat.center.x, y: feat.center.y },
    })),
    slopeZones: site.slopeZones.map((zone) => ({
      id: zone.id,
      name: zone.name,
    })),
  };
}

function filterSitePhotoAnalysisToLockedSite(
  raw: SitePhotoAnalysisOutput,
  site: SiteBase,
): { data: SitePhotoAnalysisOutput; warnings: string[] } {
  const warnings: string[] = [];
  const hasLotBoundary = site.lotBoundary.length >= 3;
  const obstacleIds = new Set(site.obstacles.map((o) => o.id));
  const housePolygons = site.obstacles.filter(
    (obs) => obs.kind === 'house' && obs.points.length >= 3,
  );

  const heightUpdates = raw.heightUpdates.filter((u) => {
    if (!obstacleIds.has(u.obstacleId)) {
      warnings.push(`Ignored height update for unknown obstacle "${u.obstacleId}".`);
      return false;
    }
    return true;
  });

  const newObstacles = raw.newObstacles.filter((obs) => {
    if (obs.kind === 'house') {
      warnings.push(`Ignored "${obs.name}" because existing house footprints are locked.`);
      return false;
    }
    if (CLUTTER_NAME_REGEX.test(obs.name)) {
      warnings.push(`Ignored sheet clutter "${obs.name}".`);
      return false;
    }
    if (hasLotBoundary && !isPolygonOnOrNearLot(obs.points, site.lotBoundary)) {
      warnings.push(`Ignored outside-lot obstacle "${obs.name}".`);
      return false;
    }
    return true;
  });

  const newExistingFeatures = raw.newExistingFeatures.filter((feat) => {
    if (CLUTTER_NAME_REGEX.test(feat.name)) {
      warnings.push(`Ignored clutter feature "${feat.name}".`);
      return false;
    }
    if (hasLotBoundary && !isPointOnOrNearLot(feat.center, site.lotBoundary)) {
      warnings.push(`Ignored outside-lot Existing Feature "${feat.name}".`);
      return false;
    }
    if (housePolygons.some((house) => pointInPolygon(feat.center, house.points))) {
      warnings.push(`Ignored Existing Feature "${feat.name}" placed inside a house footprint.`);
      return false;
    }
    return true;
  });

  const newSlopeZones = raw.newSlopeZones.filter((zone) => {
    if (CLUTTER_NAME_REGEX.test(zone.name)) {
      warnings.push(`Ignored clutter Slope Zone "${zone.name}".`);
      return false;
    }
    if (hasLotBoundary && !isPolygonOnOrNearLot(zone.points, site.lotBoundary)) {
      warnings.push(`Ignored outside-lot Slope Zone "${zone.name}".`);
      return false;
    }
    return true;
  });

  return {
    data: {
      heightUpdates,
      newObstacles,
      newExistingFeatures,
      newSlopeZones,
    },
    warnings,
  };
}

function buildExtractionSummary(
  status: 'ok' | 'partial',
  data: Partial<VisionExtractionOutput>,
  warnings: readonly string[],
  options: { scaleSource?: string; model?: string; resizeNotice?: string },
): IngestionSummary {
  const obsCount = data.obstacles?.length ?? 0;
  const featCount = data.existingFeatures?.length ?? 0;
  const slopeCount = data.slopeZones?.length ?? 0;
  const clutterCount = data.strippedClutter?.length ?? 0;
  const metaParts = [
    ...(options.scaleSource ? [`Scale: ${options.scaleSource}`] : []),
    ...(options.model ? [`Model: ${options.model}`] : []),
  ];

  if (status === 'partial') {
    const detailParts = [
      ...metaParts,
      ...warnings.slice(0, 3),
      ...(options.resizeNotice ? [options.resizeNotice] : []),
    ];
    return {
      kind: 'partial',
      headline: `Partial extraction applied (${obsCount} Obstacles, ${featCount} Existing Features, ${slopeCount} Slope Zones).`,
      details: detailParts.length > 0 ? detailParts.join(' · ') : undefined,
    };
  }

  const detailParts: string[] = [...metaParts];
  if (clutterCount > 0 && data.strippedClutter) {
    detailParts.push(
      `Stripped ${clutterCount} survey clutter items (${data.strippedClutter.slice(0, 3).join(', ')}).`,
    );
  }
  if (warnings.length > 0) {
    detailParts.push(...warnings.slice(0, 2));
  }
  if (options.resizeNotice) {
    detailParts.push(options.resizeNotice);
  }
  return {
    kind: 'ok',
    headline: `Extracted ${obsCount} Obstacles, ${featCount} Existing Features, ${slopeCount} Slope Zones.`,
    details: detailParts.length > 0 ? detailParts.join(' · ') : undefined,
  };
}

// ---------------------------------------------------------------------------
// Public SiteIngestion Module Surface
// ---------------------------------------------------------------------------

export async function ingestSurveyFile(
  file: File,
  {
    assetStore,
    existingOpacity,
    processUploadImpl = processSurveyUpload,
  }: IngestSurveyFileOptions,
): Promise<IngestSurveyFileResult> {
  const processed = await processUploadImpl(file);
  const rasterAssetId = makeAssetId('survey-img');
  await assetStore.saveAsset(rasterAssetId, processed.rasterBlob);

  let pdfAssetId: string | undefined;
  if (processed.pdfBlob) {
    pdfAssetId = makeAssetId('survey-pdf');
    await assetStore.saveAsset(pdfAssetId, processed.pdfBlob);
  }

  return {
    survey: {
      assetId: rasterAssetId,
      pdfAssetId,
      fileName: processed.fileName,
      mimeType: processed.mimeType,
      sourceType: processed.sourceType,
      pageCount: processed.pageCount,
      selectedPage: processed.selectedPage,
      widthPx: processed.widthPx,
      heightPx: processed.heightPx,
      ...(processed.pdfRenderScale !== undefined
        ? { pdfRenderScale: processed.pdfRenderScale }
        : {}),
      opacity: existingOpacity ?? 0.68,
      visible: true,
    },
  };
}

export async function selectSurveyPdfPage(
  survey: PropertySurvey,
  pageNumber: number,
  {
    assetStore,
    renderPdfPageImpl = renderSurveyPdfPage,
  }: SelectSurveyPdfPageOptions,
): Promise<SelectSurveyPdfPageResult> {
  if (!survey.pdfAssetId) {
    throw new Error('Original PDF asset is unavailable in local storage.');
  }

  const pdfBlob = await assetStore.loadAsset(survey.pdfAssetId);
  if (!pdfBlob) {
    throw new Error('Original PDF asset is unavailable in local storage.');
  }

  const rendered = await renderPdfPageImpl(pdfBlob, pageNumber);
  const nextAssetId = makeAssetId('survey-img');
  await assetStore.saveAsset(nextAssetId, rendered.blob);

  return {
    surveyPatch: {
      assetId: nextAssetId,
      mimeType: rendered.mimeType,
      pageCount: rendered.pageCount,
      selectedPage: rendered.pageNumber,
      widthPx: rendered.widthPx,
      heightPx: rendered.heightPx,
      pdfRenderScale: rendered.renderScale,
      croppedAssetId: undefined,
      croppedWidthPx: undefined,
      croppedHeightPx: undefined,
      underlayOffsetXFt: undefined,
      underlayOffsetYFt: undefined,
      underlayWidthFt: undefined,
      underlayHeightFt: undefined,
      lastExtraction: undefined,
    },
  };
}

export async function ingestSitePhotos(
  files: readonly File[],
  site: SiteBase,
  {
    assetStore,
    parseExifImpl = parseSitePhotoExif,
    normalizeOrientationImpl = normalizeImageOrientation,
  }: IngestSitePhotosOptions,
): Promise<IngestSitePhotosResult> {
  const existingCount = site.sitePhotos.length;
  const occupied = site.sitePhotos.map((p) => p.position);
  const photos: SitePhoto[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const exif = await parseExifImpl(file);
    const { blob: normalizedBlob } = await normalizeOrientationImpl(file, exif.orientation);
    const assetId = makeAssetId('photo');
    await assetStore.saveAsset(assetId, normalizedBlob);

    const hasGps = exif.latitude !== undefined && exif.longitude !== undefined;
    const hasCompass = exif.headingDeg !== undefined;

    let candidatePos = {
      x: Math.round((site.lotWidthFt * 0.5 + ((existingCount + i) % 3 - 1) * 6) * 10) / 10,
      y: Math.round((site.lotHeightFt * 0.55 + Math.floor((existingCount + i) / 3) * 6) * 10) / 10,
    };
    let exifClamped = false;
    const noteParts: string[] = [];

    if (hasGps) {
      const projected = gpsToPropertyPosition(exif.latitude!, exif.longitude!, site);
      candidatePos = projected.position;
      exifClamped = !projected.inBounds;
      noteParts.push(
        projected.inBounds
          ? 'EXIF GPS auto-pinned'
          : 'EXIF GPS detected (clamped to lot bounds — drag pin if needed)',
      );
    } else {
      noteParts.push('Manual pin placement (no EXIF GPS)');
    }

    const position = spreadOverlappingPinPosition(
      candidatePos,
      occupied,
      site.lotWidthFt,
      site.lotHeightFt,
    );
    occupied.push(position);

    const headingDeg = hasCompass
      ? Math.round(compassHeadingToScreenHeading(exif.headingDeg!, site.northAngleDeg))
      : 0;
    if (hasCompass) {
      noteParts.push(`Compass ${Math.round(exif.headingDeg!)}°`);
    }

    photos.push({
      id: makeAssetId('site-photo'),
      title: stripExtension(file.name),
      position,
      headingDeg,
      fovDeg: estimateFovFromFocalLength35mm(exif.focalLength35mm),
      exifDetected: exif.exifDetected,
      capturedNote: noteParts.join(' · '),
      extractedInsights: [],
      assetId,
      fileName: file.name,
      mimeType: normalizedBlob.type || file.type || 'image/jpeg',
      exifLatitude: exif.latitude,
      exifLongitude: exif.longitude,
      exifHeadingDeg: exif.headingDeg,
      takenAt: exif.takenAt,
      manualPosition: false,
      exifClamped,
    });
  }

  return { photos };
}

export interface ExtractSiteFromSurveyInput {
  settings: VisionSettings;
  site: SiteBase;
  assetStore: SiteAssetStore;
  transport?: VisionTransport;
  autoCropSurvey?: boolean;
  refineAlignment?: boolean;
  onProgress?: (message: string) => void;
  cropImpl?: typeof cropImageBlob;
  gridOverlayImpl?: typeof drawCoordinateGridOverlay;
  verifyOverlayImpl?: typeof drawVerificationOverlayImage;
  snapLotImpl?: typeof snapAxisAlignedLotBoundary;
  extractPdfSegmentsImpl?: typeof extractSurveyPdfSegments;
  getPdfDimensionsImpl?: typeof getSurveyPdfPageDimensions;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

export async function extractSiteFromSurvey({
  settings,
  site,
  assetStore,
  transport = createFetchVisionTransport(),
  autoCropSurvey = true,
  refineAlignment = true,
  onProgress,
  cropImpl = cropImageBlob,
  gridOverlayImpl = drawCoordinateGridOverlay,
  verifyOverlayImpl = drawVerificationOverlayImage,
  snapLotImpl = snapAxisAlignedLotBoundary,
  extractPdfSegmentsImpl = extractSurveyPdfSegments,
  getPdfDimensionsImpl = getSurveyPdfPageDimensions,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: ExtractSiteFromSurveyInput): Promise<ExtractSiteFromSurveyResult> {
  if (settings.mode === 'offline-fixture') {
    const fixture = buildOfflineFixtureExtraction({
      propertyName: site.propertyName,
      address: site.address,
      lotWidthFt: site.lotWidthFt,
      lotHeightFt: site.lotHeightFt,
      surveyWidthPx: site.propertySurvey?.widthPx,
      surveyHeightPx: site.propertySurvey?.heightPx,
      sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
    });
    const parsed = parseVisionExtractionResponse(fixture);
    if (parsed.status === 'error') {
      return parsed;
    }

    const runMetadata: ExtractionRunMetadata = {
      provider: 'offline-fixture',
      model: 'deterministic-fixture-v1',
      method: 'extract',
      scaleSource: '2-point calibration',
      extractedAt: new Date().toISOString(),
    };

    return {
      status: parsed.status,
      patch: {
        extraction: parsed.data,
        ...(site.propertySurvey ? { surveyPatch: { lastExtraction: runMetadata } } : {}),
        summary: buildExtractionSummary(parsed.status, parsed.data, parsed.warnings, {
          scaleSource: '2-point calibration',
          model: 'deterministic-fixture-v1',
        }),
        warnings: parsed.warnings,
      },
    };
  }

  const survey = site.propertySurvey;
  const surveyBlob = survey?.assetId
    ? await assetStore.loadAsset(survey.assetId).catch(() => null)
    : null;

  if (!surveyBlob) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload a Property Survey first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  const pdfBlob =
    survey?.sourceType === 'pdf' && survey.pdfAssetId
      ? await assetStore.loadAsset(survey.pdfAssetId).catch(() => null)
      : null;

  let effectivePdfRenderScale = survey?.pdfRenderScale;
  let computedPdfRenderScale: number | undefined;
  if (survey?.sourceType === 'pdf' && !effectivePdfRenderScale && pdfBlob) {
    try {
      const dims = await getPdfDimensionsImpl(pdfBlob, survey.selectedPage);
      if (dims.widthPt > 0) {
        effectivePdfRenderScale = Math.round((survey.widthPx / dims.widthPt) * 100) / 100;
        computedPdfRenderScale = effectivePdfRenderScale;
      }
    } catch {
      // Fall back cleanly if legacy PDF base size cannot be read
    }
  }

  const provider = toProviderTargetConfig(settings);
  const { providerLabel, activeModel } = resolveProviderMeta(provider);
  const passWarnings: string[] = [];
  let locateData: LocateLotOutput | undefined;
  let croppedResult: CropImageResult | null = null;

  // Pass 1: Locate subject property lot, Compass North, scale text, and address on full sheet
  if (autoCropSurvey) {
    onProgress?.('Locating property lot on Property Survey…');
    try {
      const pass1Fitted = await fitImagesToPayloadBudget({
        surveyBlob,
        photoBlobs: [],
        maxJsonBytes,
        hardMaxJsonBytes,
      });
      if (!pass1Fitted.exceedsHardLimit && pass1Fitted.surveyBlob) {
        const pass1SurveyImage: VisionImageInput = {
          id: survey?.assetId ?? 'survey-upload',
          label: survey?.fileName ?? 'Property Survey',
          mimeType: pass1Fitted.surveyBlob.type || survey?.mimeType || 'image/png',
          base64Data: await blobToBase64(pass1Fitted.surveyBlob),
        };
        const pass1Res = await transport.extract({
          provider,
          task: 'locate-lot',
          surveyImage: pass1SurveyImage,
          siteContext: {
            propertyName: site.propertyName,
            address: site.address,
            surveyWidthPx: survey?.widthPx,
            surveyHeightPx: survey?.heightPx,
          },
        });

        if (pass1Res.ok && typeof pass1Res.rawText === 'string') {
          const parsedLocate = LocateLotOutputSchema.safeParse(
            extractJsonCandidate(pass1Res.rawText),
          );
          if (parsedLocate.success && isUsableLotBoundingBox(parsedLocate.data.lotBoundingBox)) {
            locateData = parsedLocate.data;
            croppedResult = await cropImpl(surveyBlob, parsedLocate.data.lotBoundingBox, 0.04);
          } else {
            passWarnings.push(
              'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
            );
          }
        } else {
          passWarnings.push(
            'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
          );
        }
      }
    } catch {
      passWarnings.push(
        'Auto-crop could not isolate the lot; extracted from the full Property Survey instead.',
      );
    }
  }

  onProgress?.('Extracting Site Base geometry & structures from Property Survey…');

  const workingSurveyBlob = croppedResult ? croppedResult.blob : surveyBlob;
  const workingSurveyWidthPx = croppedResult?.widthPx ?? survey?.widthPx;
  const workingSurveyHeightPx = croppedResult?.heightPx ?? survey?.heightPx;

  const griddedSurveyBlob = await gridOverlayImpl(workingSurveyBlob).catch(() => workingSurveyBlob);
  const hasGridOverlay = griddedSurveyBlob !== workingSurveyBlob;

  const fitted = await fitImagesToPayloadBudget({
    surveyBlob: griddedSurveyBlob,
    photoBlobs: [],
    maxJsonBytes,
    hardMaxJsonBytes,
  });

  if (fitted.exceedsHardLimit) {
    const mb = (fitted.finalJsonBytes / (1024 * 1024)).toFixed(1);
    return {
      status: 'error',
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: `Property Survey still exceeds the 25 MB upload limit after automatic resizing (~${mb} MB).`,
      warnings: [],
    };
  }

  let surveyImage: VisionImageInput | undefined;
  if (fitted.surveyBlob) {
    surveyImage = {
      id: croppedResult
        ? `${survey?.assetId ?? 'survey'}-crop`
        : (survey?.assetId ?? 'survey-upload'),
      label: survey?.fileName ?? 'Property Survey',
      mimeType: fitted.surveyBlob.type || survey?.mimeType || 'image/png',
      base64Data: await blobToBase64(fitted.surveyBlob),
    };
  }

  const resizeNotice = fitted.wasResized
    ? `Automatically resized ${fitted.resizedCount} image${fitted.resizedCount === 1 ? '' : 's'} to fit the 25 MB upload limit (${(fitted.finalJsonBytes / (1024 * 1024)).toFixed(1)} MB sent; originals preserved).`
    : undefined;

  const isGemini = provider.mode === 'byok' && provider.byokProvider === 'gemini';

  try {
    const res = await transport.extract({
      provider,
      task: 'extract',
      ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
      surveyImage,
      sitePhotos: [],
      siteContext: {
        propertyName: locateData?.propertyName ?? site.propertyName,
        address: locateData?.address ?? site.address,
        lotWidthFt: site.lotWidthFt,
        lotHeightFt: site.lotHeightFt,
        surveyWidthPx: workingSurveyWidthPx,
        surveyHeightPx: workingSurveyHeightPx,
        scaleText: locateData?.scaleText,
        northAngleDegHint: locateData?.northAngleDeg,
        isCroppedSurvey: Boolean(croppedResult),
        hasGridOverlay,
        sitePhotoIds: [],
      },
    });

    if (!res.ok || typeof res.rawText !== 'string') {
      return {
        status: 'error',
        errorCode: 'PROXY_ERROR',
        message: res.errorMessage ?? `Vision extraction failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseVisionExtractionResponse(res.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const hintNorth = locateData?.northAngleDeg ?? parsed.data.northAngleDeg;
    const bearingInfo = locateData?.lotEdgeBearing ?? parsed.data.lotEdgeBearing;
    const derivedBearingNorth = bearingInfo
      ? computeNorthAngleFromBearing(bearingInfo.edge, bearingInfo.bearing, hintNorth)
      : null;

    let mergedRawData: Partial<VisionExtractionOutput> = {
      ...parsed.data,
      propertyName: parsed.data.propertyName ?? locateData?.propertyName,
      address: parsed.data.address ?? locateData?.address,
      latitude: parsed.data.latitude ?? locateData?.latitude,
      longitude: parsed.data.longitude ?? locateData?.longitude,
      usdaZone: parsed.data.usdaZone ?? locateData?.usdaZone,
      usdaSubzone: parsed.data.usdaSubzone ?? locateData?.usdaSubzone,
      scaleText: locateData?.scaleText ?? parsed.data.scaleText,
      northAngleDeg: derivedBearingNorth ?? hintNorth,
      lotEdgeBearing: bearingInfo,
      strippedClutter: Array.from(
        new Set([...(locateData?.strippedClutter ?? []), ...(parsed.data.strippedClutter ?? [])]),
      ),
    };

    if (
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      mergedRawData.lotBoundary &&
      mergedRawData.lotBoundary.length === 4
    ) {
      const snappedLot = await snapLotImpl(workingSurveyBlob, mergedRawData.lotBoundary).catch(
        () => null,
      );
      if (snappedLot && snappedLot.snappedCount > 0) {
        mergedRawData = {
          ...mergedRawData,
          lotBoundary: snappedLot.points,
        };
      }
    }

    let finalStatus: 'ok' | 'partial' = parsed.status;
    let parseWarnings = parsed.warnings;
    let extractionMethod: 'extract' | 'refine' = 'extract';

    // Pass 2b: Visual self-check refinement pass (local models only; skipped for BYOK)
    if (
      provider.mode === 'local-openai' &&
      refineAlignment &&
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      (mergedRawData.obstacles?.length ?? 0) > 0
    ) {
      try {
        const verifyBlob = await verifyOverlayImpl(workingSurveyBlob, {
          lotBoundary: mergedRawData.lotBoundary,
          obstacles: mergedRawData.obstacles,
        }).catch(() => workingSurveyBlob);

        if (verifyBlob && verifyBlob !== workingSurveyBlob) {
          onProgress?.('Refining alignment against Property Survey…');
          const refineFitted = await fitImagesToPayloadBudget({
            surveyBlob: verifyBlob,
            photoBlobs: [],
            maxJsonBytes,
            hardMaxJsonBytes,
          });

          if (!refineFitted.exceedsHardLimit && refineFitted.surveyBlob) {
            const draftSummary = JSON.stringify({
              lotBoundary: mergedRawData.lotBoundary,
              obstacles: (mergedRawData.obstacles ?? []).map((obs, index) => ({
                index,
                id: obs.id,
                name: obs.name,
                kind: obs.kind,
                heightFt: obs.heightFt,
                ...(obs.setbacks ? { setbacks: obs.setbacks } : {}),
                points: obs.points,
              })),
            });

            const refineImage: VisionImageInput = {
              id: `${survey?.assetId ?? 'survey'}-verify`,
              label: survey?.fileName ?? 'Property Survey',
              mimeType: refineFitted.surveyBlob.type || 'image/png',
              base64Data: await blobToBase64(refineFitted.surveyBlob),
            };

            const refineRes = await transport.extract({
              provider,
              task: 'refine',
              surveyImage: refineImage,
              sitePhotos: [],
              siteContext: {
                propertyName: mergedRawData.propertyName ?? site.propertyName,
                address: mergedRawData.address ?? site.address,
                surveyWidthPx: workingSurveyWidthPx,
                surveyHeightPx: workingSurveyHeightPx,
                scaleText: mergedRawData.scaleText,
                northAngleDegHint: mergedRawData.northAngleDeg,
                isCroppedSurvey: Boolean(croppedResult),
                hasGridOverlay: true,
                draftExtractionJson: draftSummary,
              },
            });

            if (refineRes.ok && typeof refineRes.rawText === 'string') {
              const refineParsed = parseVisionExtractionResponse(refineRes.rawText);
              if (
                refineParsed.status === 'ok' ||
                (refineParsed.status === 'partial' &&
                  Array.isArray(refineParsed.data.obstacles) &&
                  refineParsed.data.obstacles.length > 0)
              ) {
                mergedRawData = {
                  ...mergedRawData,
                  obstacles: refineParsed.data.obstacles,
                  ...(refineParsed.data.existingFeatures !== undefined
                    ? { existingFeatures: refineParsed.data.existingFeatures }
                    : {}),
                  ...(refineParsed.data.slopeZones !== undefined
                    ? { slopeZones: refineParsed.data.slopeZones }
                    : {}),
                  ...(refineParsed.data.strippedClutter !== undefined
                    ? {
                        strippedClutter: Array.from(
                          new Set([
                            ...(mergedRawData.strippedClutter ?? []),
                            ...refineParsed.data.strippedClutter,
                          ]),
                        ),
                      }
                    : {}),
                };
                extractionMethod = 'refine';
                if (refineParsed.status === 'ok') {
                  finalStatus = 'ok';
                  parseWarnings = [];
                } else {
                  parseWarnings = refineParsed.warnings;
                }
              } else {
                passWarnings.push(
                  'Alignment refinement pass could not be applied; kept initial extraction.',
                );
              }
            } else {
              passWarnings.push(
                'Alignment refinement pass could not be applied; kept initial extraction.',
              );
            }
          }
        }
      } catch {
        passWarnings.push(
          'Alignment refinement pass could not be applied; kept initial extraction.',
        );
      }
    }

    let cadSegmentsPx: CadSegmentPx[] | undefined;
    if (
      pdfBlob &&
      effectivePdfRenderScale &&
      effectivePdfRenderScale > 0 &&
      survey?.sourceType === 'pdf'
    ) {
      const rawSegs = await extractPdfSegmentsImpl(
        pdfBlob,
        survey.selectedPage ?? 1,
        effectivePdfRenderScale,
        {
          cropBoxPx: croppedResult?.cropBoxPx,
          includeThinFills: true,
          minKeepLenPx: 0.5 * effectivePdfRenderScale,
        },
      ).catch(() => []);
      if (rawSegs.length > 0) {
        if (croppedResult) {
          const { x: cx, y: cy, width: cw, height: ch } = croppedResult.cropBoxPx;
          const pad = 20;
          cadSegmentsPx = rawSegs
            .map((s) => ({
              ...s,
              x1: s.x1 - cx,
              y1: s.y1 - cy,
              x2: s.x2 - cx,
              y2: s.y2 - cy,
            }))
            .filter(
              (s) =>
                Math.max(s.x1, s.x2) >= -pad &&
                Math.min(s.x1, s.x2) <= cw + pad &&
                Math.max(s.y1, s.y2) >= -pad &&
                Math.min(s.y1, s.y2) <= ch + pad,
            );
        } else {
          cadSegmentsPx = rawSegs;
        }
      }
    }

    const skipCadSnapObstacleIndices = new Set<number>();
    let houseLoopSnapped = false;
    if (
      cadSegmentsPx &&
      cadSegmentsPx.length > 0 &&
      effectivePdfRenderScale &&
      effectivePdfRenderScale > 0 &&
      mergedRawData.coordinateSpace === 'normalized-1000' &&
      workingSurveyWidthPx &&
      workingSurveyWidthPx > 0 &&
      workingSurveyHeightPx &&
      workingSurveyHeightPx > 0 &&
      mergedRawData.obstacles &&
      mergedRawData.obstacles.length > 0
    ) {
      const closedLoops = extractClosedCadLoopsByLineWidth(cadSegmentsPx);
      if (closedLoops.length > 0) {
        const nextObstacles = mergedRawData.obstacles.map((obs, obsIdx) => {
          if (obs.kind !== 'house' || obs.points.length < 3) {
            return obs;
          }
          const ptsPx = obs.points.map((pt) => ({
            x: (pt.x / 1000) * workingSurveyWidthPx,
            y: (pt.y / 1000) * workingSurveyHeightPx,
          }));
          const matchedLoop = matchPolygonToClosedCadLoop(
            ptsPx,
            closedLoops,
            effectivePdfRenderScale,
          );
          if (!matchedLoop || matchedLoop.pointsPx.length < 3) {
            return obs;
          }
          skipCadSnapObstacleIndices.add(obsIdx);
          houseLoopSnapped = true;
          const nextObs = {
            ...obs,
            points: matchedLoop.pointsPx.map((pt) => ({
              x: roundTenths((pt.x / workingSurveyWidthPx) * 1000),
              y: roundTenths((pt.y / workingSurveyHeightPx) * 1000),
            })),
          };
          delete nextObs.setbacks;
          return nextObs;
        });
        if (houseLoopSnapped) {
          mergedRawData = { ...mergedRawData, obstacles: nextObstacles };
        }
      }
    }

    const minEdgeSnapSegLenPx = 3 * Math.max(0.5, effectivePdfRenderScale ?? 1);
    const edgeSnapSegmentsPx = cadSegmentsPx
      ? cadSegmentsPx.filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= minEdgeSnapSegLenPx)
      : undefined;
    const cadSnapped = houseLoopSnapped || Boolean(edgeSnapSegmentsPx && edgeSnapSegmentsPx.length > 0);

    const surveyDims =
      workingSurveyWidthPx &&
      workingSurveyHeightPx &&
      workingSurveyWidthPx > 0 &&
      workingSurveyHeightPx > 0
        ? { widthPx: workingSurveyWidthPx, heightPx: workingSurveyHeightPx }
        : undefined;
    const resolved = resolveExtractionCoordinates(mergedRawData, surveyDims, {
      reorigin: true,
      pdfRenderScale: effectivePdfRenderScale,
      scaleText: locateData?.scaleText ?? mergedRawData.scaleText,
      suppressWholeLotSlope: true,
      ...(edgeSnapSegmentsPx && edgeSnapSegmentsPx.length > 0
        ? { cadSegmentsPx: edgeSnapSegmentsPx }
        : {}),
      ...(skipCadSnapObstacleIndices.size > 0 ? { skipCadSnapObstacleIndices } : {}),
    });

    const runMetadata: ExtractionRunMetadata = {
      provider: providerLabel,
      model: activeModel,
      method: extractionMethod,
      ...(cadSnapped ? { cadSnapped: true } : {}),
      ...(resolved.scaleSource ? { scaleSource: resolved.scaleSource } : {}),
      ...(resolved.scaleText ? { scaleText: resolved.scaleText } : {}),
      extractedAt: new Date().toISOString(),
    };

    let surveyPatch: Partial<PropertySurvey> | undefined;
    if (survey) {
      if (croppedResult) {
        const croppedAssetId = makeAssetId('survey-crop');
        await assetStore.saveAsset(croppedAssetId, croppedResult.blob);
        surveyPatch = {
          ...(computedPdfRenderScale !== undefined ? { pdfRenderScale: computedPdfRenderScale } : {}),
          croppedAssetId,
          croppedWidthPx: croppedResult.widthPx,
          croppedHeightPx: croppedResult.heightPx,
          ...(resolved.underlayPlacement
            ? {
                underlayOffsetXFt: resolved.underlayPlacement.offsetXFt,
                underlayOffsetYFt: resolved.underlayPlacement.offsetYFt,
                underlayWidthFt: resolved.underlayPlacement.widthFt,
                underlayHeightFt: resolved.underlayPlacement.heightFt,
              }
            : {}),
          lastExtraction: runMetadata,
        };
      } else {
        surveyPatch = {
          ...(computedPdfRenderScale !== undefined ? { pdfRenderScale: computedPdfRenderScale } : {}),
          croppedAssetId: undefined,
          croppedWidthPx: undefined,
          croppedHeightPx: undefined,
          ...(resolved.underlayPlacement
            ? {
                underlayOffsetXFt: resolved.underlayPlacement.offsetXFt,
                underlayOffsetYFt: resolved.underlayPlacement.offsetYFt,
                underlayWidthFt: resolved.underlayPlacement.widthFt,
                underlayHeightFt: resolved.underlayPlacement.heightFt,
              }
            : {}),
          lastExtraction: runMetadata,
        };
      }
    }

    const allWarnings = [...passWarnings, ...parseWarnings, ...resolved.warnings];
    const summary = buildExtractionSummary(finalStatus, resolved.data, allWarnings, {
      scaleSource: resolved.scaleSource,
      model: activeModel,
      resizeNotice,
    });

    return {
      status: finalStatus,
      patch: {
        extraction: resolved.data,
        ...(surveyPatch ? { surveyPatch } : {}),
        summary,
        warnings: allWarnings,
        ...(resizeNotice ? { resizeNotice } : {}),
      },
    };
  } catch (err) {
    return {
      status: 'error',
      errorCode: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Vision extraction request failed: ${err.message}`
          : 'Vision extraction request failed.',
      warnings: [],
    };
  }
}

export interface AnalyzePlacedPhotosInput {
  settings: VisionSettings;
  site: SiteBase;
  assetStore: SiteAssetStore;
  transport?: VisionTransport;
  onProgress?: (message: string) => void;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

function buildPhotoAnalysisSummary(
  data: SitePhotoAnalysisOutput,
  warnings: readonly string[],
  options: { model?: string; resizeNotice?: string },
): PhotoAnalysisPatch['summary'] {
  const featCount = data.newExistingFeatures.length;
  const obsCount = data.newObstacles.length;
  const slopeCount = data.newSlopeZones.length;
  const heightCount = data.heightUpdates.length;
  const detailParts: string[] = [
    ...(options.model ? [`Model: ${options.model}`] : []),
    ...warnings.slice(0, 2),
    ...(options.resizeNotice ? [options.resizeNotice] : []),
  ];
  return {
    kind: 'ok',
    headline: `Added ${featCount} Existing Features, ${obsCount} minor Obstacles, ${slopeCount} Slope Zones; refined ${heightCount} Obstacle heights.`,
    details: detailParts.length > 0 ? detailParts.join(' · ') : undefined,
  };
}

export async function analyzePlacedPhotos({
  settings,
  site,
  assetStore,
  transport = createFetchVisionTransport(),
  onProgress,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: AnalyzePlacedPhotosInput): Promise<AnalyzePlacedPhotosResult> {
  if (settings.mode === 'offline-fixture') {
    const fixture = buildOfflineFixturePhotoAnalysis({
      propertyName: site.propertyName,
      address: site.address,
      lotWidthFt: site.lotWidthFt,
      lotHeightFt: site.lotHeightFt,
      existingSiteSummary: buildExistingSiteSummary(site),
      sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
    });
    const filtered = filterSitePhotoAnalysisToLockedSite(fixture, site);
    return {
      status: 'ok',
      patch: {
        analysis: filtered.data,
        summary: buildPhotoAnalysisSummary(filtered.data, filtered.warnings, {
          model: 'deterministic-fixture-v1',
        }),
        warnings: filtered.warnings,
        provider: 'offline-fixture',
        model: 'deterministic-fixture-v1',
      },
    };
  }

  const activePhotos: Array<{ photo: SitePhoto; blob: Blob }> = [];
  for (const photo of site.sitePhotos) {
    if (!photo.assetId) continue;
    const blob = await assetStore.loadAsset(photo.assetId).catch(() => null);
    if (blob) {
      activePhotos.push({ photo, blob });
    }
  }

  if (activePhotos.length === 0) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload at least one Site Photo first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  onProgress?.(
    `Analyzing ${activePhotos.length} placed Site Photo${activePhotos.length === 1 ? '' : 's'}…`,
  );

  const fitted = await fitImagesToPayloadBudget({
    surveyBlob: null,
    photoBlobs: activePhotos.map(({ photo, blob }) => ({ id: photo.id, blob })),
    maxJsonBytes,
    hardMaxJsonBytes,
  });

  if (fitted.exceedsHardLimit) {
    const mb = (fitted.finalJsonBytes / (1024 * 1024)).toFixed(1);
    return {
      status: 'error',
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: `Site Photos still exceed the 25 MB upload limit after automatic resizing (~${mb} MB). Remove a few Site Photos and try again.`,
      warnings: [],
    };
  }

  const fittedPhotoMap = new Map(fitted.photoBlobs.map((entry) => [entry.id, entry.blob]));
  const sitePhotos: VisionSitePhotoInput[] = [];
  for (const { photo } of activePhotos) {
    const blob = fittedPhotoMap.get(photo.id);
    if (!blob) continue;
    sitePhotos.push({
      id: photo.id,
      label: photo.title,
      title: photo.title,
      headingDeg: photo.headingDeg,
      fovDeg: photo.fovDeg,
      positionFt: { x: photo.position.x, y: photo.position.y },
      exifClamped: photo.exifClamped,
      capturedNote: photo.capturedNote,
      mimeType: blob.type || photo.mimeType || 'image/jpeg',
      base64Data: await blobToBase64(blob),
    });
  }

  const resizeNotice = fitted.wasResized
    ? `Automatically resized ${fitted.resizedCount} Site Photo${fitted.resizedCount === 1 ? '' : 's'} to fit the 25 MB upload limit (${(fitted.finalJsonBytes / (1024 * 1024)).toFixed(1)} MB sent; originals preserved).`
    : undefined;

  const provider = toProviderTargetConfig(settings);
  const { providerLabel, activeModel } = resolveProviderMeta(provider);
  const isGemini = provider.mode === 'byok' && provider.byokProvider === 'gemini';

  try {
    const res = await transport.extract({
      provider,
      task: 'analyze-photos',
      ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
      sitePhotos,
      siteContext: {
        propertyName: site.propertyName,
        address: site.address,
        lotWidthFt: site.lotWidthFt,
        lotHeightFt: site.lotHeightFt,
        northAngleDegHint: site.northAngleDeg,
        existingSiteSummary: buildExistingSiteSummary(site),
        sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
      },
    });

    if (!res.ok || typeof res.rawText !== 'string') {
      return {
        status: 'error',
        errorCode: 'PROXY_ERROR',
        message: res.errorMessage ?? `Site Photo analysis failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseSitePhotoAnalysisResponse(res.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const filtered = filterSitePhotoAnalysisToLockedSite(parsed.data, site);
    const warnings = [...parsed.warnings, ...filtered.warnings];
    return {
      status: 'ok',
      patch: {
        analysis: filtered.data,
        summary: buildPhotoAnalysisSummary(filtered.data, warnings, {
          model: activeModel,
          resizeNotice,
        }),
        warnings,
        ...(resizeNotice ? { resizeNotice } : {}),
        provider: providerLabel,
        model: activeModel,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      errorCode: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Site Photo analysis request failed: ${err.message}`
          : 'Site Photo analysis request failed.',
      warnings: [],
    };
  }
}


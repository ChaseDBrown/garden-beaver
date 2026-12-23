import {
  distancePointToPolygonEdges,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
} from '../engine/geometry';
import type { Point, SiteBase } from '../types/domain';
import { snapPolygonEdgesToCadSegments } from '../utils/imageProcessing';
import type { CadSegmentPx } from './surveyPdf';
import type { ExistingSiteSummary } from './providerTransport';
import {
  mapExtractionPoints,
  roundTenths,
  type SitePhotoAnalysisOutput,
  type VisionExtractionOutput,
} from './visionSchemas';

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

/**
 * Strips sheet clutter items (compass rose, title block, legend, easements, streets, etc.),
 * any extracted Obstacles, Existing Features, or Slope Zones located outside `lotBoundary`,
 * Existing Features placed strictly inside a house footprint, and unverified whole-lot Slope Zones.
 */
export function stripExtraneousExtractedItems(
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

/**
 * Parses printed architectural/engineering Property Survey scale strings
 * (e.g. `1" = 30'`, `SCALE: 1 in = 20 ft`, `1/4" = 1'-0"`, `1:360`) into feet per inch.
 */
export function parsePrintedScaleFtPerInch(
  scaleText: string | undefined,
): { ftPerInch: number; normalizedLabel: string } | null {
  if (!scaleText || !scaleText.trim()) return null;
  const cleaned = scaleText.trim();

  // Architectural fractional scale: e.g. 1/4" = 1'-0" or 1/8" = 1'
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

  // Engineering scale: e.g. 1" = 30' or 1 in = 30 ft or 1" = 30'-0"
  const engMatch = cleaned.match(
    /\b1(?:\.0+)?\s*(?:"|in\.?|inch(?:es)?)\s*=\s*(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet)(?:\s*-?\s*0+(?:"|in\.?)?)?/i,
  );
  if (engMatch) {
    const ftPerInch = Number(engMatch[1]);
    if (Number.isFinite(ftPerInch) && ftPerInch >= 1 && ftPerInch <= 500) {
      return { ftPerInch, normalizedLabel: `1" = ${ftPerInch}'` };
    }
  }

  // Bare ratio scale: e.g. 1:360 or SCALE 1:240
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

/**
 * Translates extracted geometry so the property lot starts at `(marginFt, marginFt)`
 * and tightens `lotWidthFt`/`lotHeightFt` around the lot, removing sheet whitespace.
 */
export function reoriginExtractionToLot(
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

/**
 * Computes Compass North angle (`northAngleDeg`, clockwise from screen top) from a printed
 * surveyor metes-and-bounds bearing along an axis-aligned lot edge, disambiguating 180° reversal
 * via `hintNorthDeg` (or choosing the upright orientation with |angle| <= 90°).
 */
export function computeNorthAngleFromBearing(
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

/**
 * Anchors `house` and `porch` obstacle outer faces onto exact printed setback distances
 * inside a 4-vertex axis-aligned `lotBoundary` (feet space).
 */
export function applyObstacleSetbacks(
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

export interface ResolveExtractionCoordinatesOptions {
  reorigin?: boolean;
  marginFt?: number;
  pdfRenderScale?: number;
  scaleText?: string;
  suppressWholeLotSlope?: boolean;
  cadSegmentsPx?: readonly CadSegmentPx[];
  skipCadSnapObstacleIndices?: ReadonlySet<number>;
}

export interface UnderlayPlacement {
  offsetXFt: number;
  offsetYFt: number;
  widthFt: number;
  heightFt: number;
}

/**
 * Converts normalized 0..1000 image coordinates (or applies extracted scale calibration)
 * deterministically into real-world feet aligned with the Property Survey aspect ratio,
 * preferring exact PDF scale ratio when available, strips sheet clutter / outside-lot items,
 * and optionally re-origins to `(0, 0)`.
 */
export function resolveExtractionCoordinates(
  data: Partial<VisionExtractionOutput>,
  surveyDims?: { widthPx: number; heightPx: number },
  options: ResolveExtractionCoordinatesOptions = {},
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

export function buildExistingSiteSummary(site: SiteBase): ExistingSiteSummary {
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

export function filterSitePhotoAnalysisToLockedSite(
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

import { z } from 'zod';
import type { Point } from '../types/domain';

export const PointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const ScaleCalibrationSchema = z.object({
  p1: PointSchema,
  p2: PointSchema,
  knownDistanceFt: z.number().finite().positive(),
});

export const ObstacleSetbacksSchema = z.object({
  rearFt: z.number().finite().min(0).optional(),
  frontFt: z.number().finite().min(0).optional(),
  leftFt: z.number().finite().min(0).optional(),
  rightFt: z.number().finite().min(0).optional(),
});

export const LotEdgeBearingSchema = z.object({
  edge: z.enum(['left', 'right', 'top', 'bottom']),
  bearing: z.string().min(1),
});

export const ExtractedObstacleSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  kind: z.enum(['house', 'porch', 'hardscape', 'fence']),
  points: z.array(PointSchema).min(3),
  heightFt: z.number().finite().min(0),
  setbacks: ObstacleSetbacksSchema.optional(),
  castsShadow: z.boolean().optional(),
  isFoundation: z.boolean().optional(),
  isHardscape: z.boolean().optional(),
});

export const ExtractedExistingFeatureSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  kind: z.enum(['tree', 'shrub', 'perennial', 'existing-bed']),
  stratum: z.enum(['Groundcover', 'Perennial', 'Shrub', 'Tree']),
  center: PointSchema,
  canopyRadiusFt: z.number().finite().positive(),
  trunkRadiusFt: z.number().finite().min(0),
  heightFt: z.number().finite().positive(),
  transmission: z.enum(['Full Shade', 'Dappled']),
  sourcePhotoId: z.string().min(1).optional(),
  notes: z.string().optional(),
});

export const ExtractedSlopeZoneSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  points: z.array(PointSchema).min(3),
  steepness: z.enum(['Flat', 'Gentle', 'Moderate', 'Steep']),
  drainage: z.enum(['Dry', 'Average', 'Wet']),
  flowAngleDeg: z.number().finite(),
  notes: z.string().optional(),
});

const LotBoundarySchema = z.array(PointSchema).min(3);

export const VisionExtractionOutputSchema = z.object({
  coordinateSpace: z.enum(['normalized-1000', 'feet']).optional(),
  propertyName: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  usdaZone: z.number().int().min(3).max(11).optional(),
  usdaSubzone: z.enum(['a', 'b']).optional(),
  scaleText: z.string().min(1).optional(),
  lotWidthFt: z.number().finite().positive(),
  lotHeightFt: z.number().finite().positive(),
  northAngleDeg: z.number().finite().min(-180).max(360),
  lotEdgeBearing: LotEdgeBearingSchema.optional(),
  calibration: ScaleCalibrationSchema.optional(),
  lotBoundary: LotBoundarySchema,
  obstacles: z.array(ExtractedObstacleSchema).default([]),
  existingFeatures: z.array(ExtractedExistingFeatureSchema).default([]),
  slopeZones: z.array(ExtractedSlopeZoneSchema).default([]),
  strippedClutter: z.array(z.string()).default([]),
});

export type ExtractedObstacle = z.infer<typeof ExtractedObstacleSchema>;
export type ExtractedExistingFeature = z.infer<typeof ExtractedExistingFeatureSchema>;
export type ExtractedSlopeZone = z.infer<typeof ExtractedSlopeZoneSchema>;
export type VisionExtractionOutput = z.infer<typeof VisionExtractionOutputSchema>;

export const SitePhotoHeightUpdateSchema = z.object({
  obstacleId: z.string().min(1),
  heightFt: z.number().finite().min(0),
  notes: z.string().optional(),
});

export const SitePhotoAnalysisOutputSchema = z.object({
  heightUpdates: z.array(SitePhotoHeightUpdateSchema).default([]),
  newObstacles: z.array(ExtractedObstacleSchema).default([]),
  newExistingFeatures: z.array(ExtractedExistingFeatureSchema).default([]),
  newSlopeZones: z.array(ExtractedSlopeZoneSchema).default([]),
});

export type SitePhotoHeightUpdate = z.infer<typeof SitePhotoHeightUpdateSchema>;
export type SitePhotoAnalysisOutput = z.infer<typeof SitePhotoAnalysisOutputSchema>;

export type ParseSitePhotoAnalysisResult =
  | {
      status: 'ok';
      data: SitePhotoAnalysisOutput;
      warnings: string[];
      resizeNotice?: string;
      provider?: string;
      model?: string;
    }
  | {
      status: 'error';
      errorCode:
        | 'INVALID_JSON'
        | 'SCHEMA_VALIDATION_FAILED'
        | 'MISSING_MEDIA'
        | 'PAYLOAD_TOO_LARGE'
        | 'PROXY_ERROR'
        | 'NETWORK_ERROR';
      message: string;
      warnings: string[];
    };

export const LocateLotOutputSchema = z.object({
  propertyName: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  usdaZone: z.number().int().min(3).max(11).optional(),
  usdaSubzone: z.enum(['a', 'b']).optional(),
  northAngleDeg: z.number().finite().min(-180).max(360).optional(),
  lotEdgeBearing: LotEdgeBearingSchema.optional(),
  scaleText: z.string().min(1).optional(),
  lotBoundingBox: z.object({
    xMin: z.number().finite(),
    yMin: z.number().finite(),
    xMax: z.number().finite(),
    yMax: z.number().finite(),
  }),
  strippedClutter: z.array(z.string()).default([]),
});

export type LocateLotOutput = z.infer<typeof LocateLotOutputSchema>;

export interface UnderlayUpdatePayload {
  croppedBlob?: Blob;
  croppedWidthPx?: number;
  croppedHeightPx?: number;
  underlayOffsetXFt?: number;
  underlayOffsetYFt?: number;
  underlayWidthFt?: number;
  underlayHeightFt?: number;
  clearCrop?: boolean;
}

export type ParseVisionExtractionResult =
  | {
      status: 'ok';
      data: VisionExtractionOutput;
      warnings: string[];
      resizeNotice?: string;
      underlayUpdate?: UnderlayUpdatePayload;
      scaleSource?: string;
      scaleText?: string;
      provider?: string;
      model?: string;
      extractionMethod?: 'extract' | 'refine';
      cadSnapped?: boolean;
    }
  | {
      status: 'partial';
      data: Partial<VisionExtractionOutput>;
      warnings: string[];
      resizeNotice?: string;
      underlayUpdate?: UnderlayUpdatePayload;
      scaleSource?: string;
      scaleText?: string;
      provider?: string;
      model?: string;
      extractionMethod?: 'extract' | 'refine';
      cadSnapped?: boolean;
    }
  | {
      status: 'error';
      errorCode:
        | 'INVALID_JSON'
        | 'SCHEMA_VALIDATION_FAILED'
        | 'MISSING_MEDIA'
        | 'PAYLOAD_TOO_LARGE'
        | 'PROXY_ERROR'
        | 'NETWORK_ERROR';
      message: string;
      warnings: string[];
    };

export function roundTenths(value: number): number {
  return Math.round(value * 10) / 10;
}

export function extractJsonCandidate(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('No JSON object found');
  }
}

function formatZodIssues(prefix: string, issues: readonly z.ZodIssue[]): string {
  return issues
    .map((issue) => `${prefix}${issue.path.length > 0 ? `.${issue.path.join('.')}` : ''}: ${issue.message}`)
    .join('; ');
}

function recoverArrayItems<T>(
  rawArray: unknown,
  itemSchema: z.ZodType<T>,
  label: string,
  warnings: string[],
): T[] {
  if (!Array.isArray(rawArray)) {
    if (rawArray !== undefined) {
      warnings.push(`${label}: expected an array and skipped invalid value.`);
    }
    return [];
  }

  const valid: T[] = [];
  rawArray.forEach((item, index) => {
    const res = itemSchema.safeParse(item);
    if (res.success) {
      valid.push(res.data);
    } else {
      warnings.push(`Skipped ${label}[${index}] (${formatZodIssues(label, res.error.issues)})`);
    }
  });
  return valid;
}

function recoverPartialExtraction(
  obj: Record<string, unknown>,
): { data: Partial<VisionExtractionOutput>; warnings: string[]; recoveredCount: number } {
  const warnings: string[] = [];
  const data: Partial<VisionExtractionOutput> = {};
  let recoveredCount = 0;

  const scalarSchemas: Array<{
    key: keyof Pick<
      VisionExtractionOutput,
      | 'coordinateSpace'
      | 'propertyName'
      | 'address'
      | 'latitude'
      | 'longitude'
      | 'usdaZone'
      | 'usdaSubzone'
      | 'scaleText'
      | 'lotWidthFt'
      | 'lotHeightFt'
      | 'northAngleDeg'
      | 'lotEdgeBearing'
      | 'calibration'
      | 'lotBoundary'
    >;
    schema: z.ZodTypeAny;
    countsTowardSite: boolean;
  }> = [
    { key: 'coordinateSpace', schema: z.enum(['normalized-1000', 'feet']), countsTowardSite: false },
    { key: 'propertyName', schema: z.string().min(1), countsTowardSite: true },
    { key: 'address', schema: z.string().min(1), countsTowardSite: true },
    { key: 'latitude', schema: z.number().finite().min(-90).max(90), countsTowardSite: true },
    { key: 'longitude', schema: z.number().finite().min(-180).max(180), countsTowardSite: true },
    { key: 'usdaZone', schema: z.number().int().min(3).max(11), countsTowardSite: false },
    { key: 'usdaSubzone', schema: z.enum(['a', 'b']), countsTowardSite: false },
    { key: 'scaleText', schema: z.string().min(1), countsTowardSite: false },
    { key: 'lotWidthFt', schema: z.number().finite().positive(), countsTowardSite: false },
    { key: 'lotHeightFt', schema: z.number().finite().positive(), countsTowardSite: false },
    { key: 'northAngleDeg', schema: z.number().finite().min(-180).max(360), countsTowardSite: true },
    { key: 'lotEdgeBearing', schema: LotEdgeBearingSchema, countsTowardSite: false },
    { key: 'calibration', schema: ScaleCalibrationSchema, countsTowardSite: true },
    { key: 'lotBoundary', schema: LotBoundarySchema, countsTowardSite: true },
  ];

  for (const entry of scalarSchemas) {
    if (obj[entry.key] === undefined) continue;
    const res = entry.schema.safeParse(obj[entry.key]);
    if (res.success) {
      (data as Record<string, unknown>)[entry.key] = res.data;
      if (entry.countsTowardSite) {
        recoveredCount += 1;
      }
    } else {
      warnings.push(formatZodIssues(String(entry.key), res.error.issues));
    }
  }

  const obstacles = recoverArrayItems(obj.obstacles, ExtractedObstacleSchema, 'obstacles', warnings);
  const existingFeatures = recoverArrayItems(
    obj.existingFeatures,
    ExtractedExistingFeatureSchema,
    'existingFeatures',
    warnings,
  );
  const slopeZones = recoverArrayItems(obj.slopeZones, ExtractedSlopeZoneSchema, 'slopeZones', warnings);

  if (obj.obstacles !== undefined) data.obstacles = obstacles;
  if (obj.existingFeatures !== undefined) data.existingFeatures = existingFeatures;
  if (obj.slopeZones !== undefined) data.slopeZones = slopeZones;

  recoveredCount += obstacles.length + existingFeatures.length + slopeZones.length;

  const clutterRes = z.array(z.string()).safeParse(obj.strippedClutter);
  if (clutterRes.success) {
    data.strippedClutter = clutterRes.data;
  }

  return { data, warnings, recoveredCount };
}

/**
 * Expands 2-point line-segment `fence` or `hardscape` obstacles (e.g. fences, retaining walls)
 * into thin 4-point rectangular polygons so they pass 3-point polygon validation cleanly.
 */
function thickenLineObstacles(
  rawObj: Record<string, unknown>,
  key: 'obstacles' | 'newObstacles',
  coordinateSpace: 'normalized-1000' | 'feet',
): Record<string, unknown> {
  const list = rawObj[key];
  if (!Array.isArray(list)) return rawObj;

  const halfWidth = coordinateSpace === 'normalized-1000' ? 4 : 0.4;
  let changed = false;

  const nextList = list.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const obs = item as Record<string, unknown>;
    if (obs.kind !== 'fence' && obs.kind !== 'hardscape') return item;
    if (!Array.isArray(obs.points) || obs.points.length !== 2) return item;

    const p1 = obs.points[0] as { x?: unknown; y?: unknown } | undefined;
    const p2 = obs.points[1] as { x?: unknown; y?: unknown } | undefined;
    if (
      !p1 ||
      !p2 ||
      typeof p1.x !== 'number' ||
      typeof p1.y !== 'number' ||
      typeof p2.x !== 'number' ||
      typeof p2.y !== 'number' ||
      !Number.isFinite(p1.x) ||
      !Number.isFinite(p1.y) ||
      !Number.isFinite(p2.x) ||
      !Number.isFinite(p2.y)
    ) {
      return item;
    }

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len <= 1e-4) return item;

    const nx = (-dy / len) * halfWidth;
    const ny = (dx / len) * halfWidth;
    changed = true;
    return {
      ...obs,
      points: [
        { x: roundTenths(p1.x + nx), y: roundTenths(p1.y + ny) },
        { x: roundTenths(p2.x + nx), y: roundTenths(p2.y + ny) },
        { x: roundTenths(p2.x - nx), y: roundTenths(p2.y - ny) },
        { x: roundTenths(p1.x - nx), y: roundTenths(p1.y - ny) },
      ],
    };
  });

  return changed ? { ...rawObj, [key]: nextList } : rawObj;
}

export function parseVisionExtractionResponse(
  raw: string | unknown,
): ParseVisionExtractionResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = extractJsonCandidate(raw);
    } catch {
      return {
        status: 'error',
        errorCode: 'INVALID_JSON',
        message: 'Vision provider returned malformed JSON that could not be parsed.',
        warnings: [],
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      status: 'error',
      errorCode: 'SCHEMA_VALIDATION_FAILED',
      message: 'Vision extraction payload must be a JSON object.',
      warnings: [],
    };
  }

  const rawObj = parsed as Record<string, unknown>;
  const coordSpace = rawObj.coordinateSpace === 'normalized-1000' ? 'normalized-1000' : 'feet';
  const normalizedObj = thickenLineObstacles(rawObj, 'obstacles', coordSpace);

  const strict = VisionExtractionOutputSchema.safeParse(normalizedObj);
  if (strict.success) {
    return {
      status: 'ok',
      data: strict.data,
      warnings: [],
    };
  }

  const recovered = recoverPartialExtraction(normalizedObj);
  if (recovered.recoveredCount > 0) {
    return {
      status: 'partial',
      data: recovered.data,
      warnings: recovered.warnings,
    };
  }

  return {
    status: 'error',
    errorCode: 'SCHEMA_VALIDATION_FAILED',
    message:
      recovered.warnings.join(' | ') ||
      formatZodIssues('extraction', strict.error.issues),
    warnings: recovered.warnings,
  };
}

export function parseSitePhotoAnalysisResponse(
  raw: string | unknown,
):
  | { status: 'ok'; data: SitePhotoAnalysisOutput; warnings: string[] }
  | {
      status: 'error';
      errorCode: 'INVALID_JSON' | 'SCHEMA_VALIDATION_FAILED';
      message: string;
      warnings: string[];
    } {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = extractJsonCandidate(raw);
    } catch {
      return {
        status: 'error',
        errorCode: 'INVALID_JSON',
        message: 'Vision provider returned malformed JSON for Site Photo analysis.',
        warnings: [],
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      status: 'error',
      errorCode: 'SCHEMA_VALIDATION_FAILED',
      message: 'Site Photo analysis payload must be a JSON object.',
      warnings: [],
    };
  }

  const normalizedObj = thickenLineObstacles(parsed as Record<string, unknown>, 'newObstacles', 'feet');

  const strict = SitePhotoAnalysisOutputSchema.safeParse(normalizedObj);
  if (strict.success) {
    return { status: 'ok', data: strict.data, warnings: [] };
  }

  const obj = normalizedObj;
  const warnings: string[] = [];
  const data: SitePhotoAnalysisOutput = {
    heightUpdates:
      obj.heightUpdates !== undefined
        ? recoverArrayItems(obj.heightUpdates, SitePhotoHeightUpdateSchema, 'heightUpdates', warnings)
        : [],
    newObstacles:
      obj.newObstacles !== undefined
        ? recoverArrayItems(obj.newObstacles, ExtractedObstacleSchema, 'newObstacles', warnings)
        : [],
    newExistingFeatures:
      obj.newExistingFeatures !== undefined
        ? recoverArrayItems(
            obj.newExistingFeatures,
            ExtractedExistingFeatureSchema,
            'newExistingFeatures',
            warnings,
          )
        : [],
    newSlopeZones:
      obj.newSlopeZones !== undefined
        ? recoverArrayItems(obj.newSlopeZones, ExtractedSlopeZoneSchema, 'newSlopeZones', warnings)
        : [],
  };

  if (
    obj.heightUpdates === undefined &&
    obj.newObstacles === undefined &&
    obj.newExistingFeatures === undefined &&
    obj.newSlopeZones === undefined
  ) {
    return {
      status: 'error',
      errorCode: 'SCHEMA_VALIDATION_FAILED',
      message: formatZodIssues('photoAnalysis', strict.error.issues),
      warnings,
    };
  }

  return { status: 'ok', data, warnings };
}

export function mapExtractionPoints(
  data: Partial<VisionExtractionOutput>,
  mapper: (pt: Point) => Point,
): Partial<VisionExtractionOutput> {
  return {
    ...data,
    ...(data.calibration
      ? {
          calibration: {
            ...data.calibration,
            p1: mapper(data.calibration.p1),
            p2: mapper(data.calibration.p2),
          },
        }
      : {}),
    ...(data.lotBoundary
      ? { lotBoundary: data.lotBoundary.map(mapper) }
      : {}),
    ...(data.obstacles
      ? {
          obstacles: data.obstacles.map((obs) => ({
            ...obs,
            points: obs.points.map(mapper),
          })),
        }
      : {}),
    ...(data.existingFeatures
      ? {
          existingFeatures: data.existingFeatures.map((feat) => ({
            ...feat,
            center: mapper(feat.center),
          })),
        }
      : {}),
    ...(data.slopeZones
      ? {
          slopeZones: data.slopeZones.map((zone) => ({
            ...zone,
            points: zone.points.map(mapper),
          })),
        }
      : {}),
  };
}

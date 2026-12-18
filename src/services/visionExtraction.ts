import { z } from 'zod';
import { VISION_SETTINGS_STORAGE_KEY } from '../constants/storageKeys';
import {
  distancePointToPolygonEdges,
  pointInPolygon,
  polygonCentroid,
} from '../engine/geometry';
import type { Point, SiteBase } from '../types/domain';
import {
  cropImageBlob,
  type CropImageResult,
  DEFAULT_VISION_MAX_JSON_BYTES,
  fitImagesToPayloadBudget,
  HARD_VISION_MAX_JSON_BYTES,
  isUsableLotBoundingBox,
} from '../utils/imageProcessing';
import {
  buildOfflineFixtureExtraction,
  type ByokProvider,
  type ProviderTargetConfig,
  type VisionImageInput,
  type VisionProviderMode,
  type VisionSitePhotoInput,
} from './visionProviders';

export { VISION_SETTINGS_STORAGE_KEY };

export const PointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const ScaleCalibrationSchema = z.object({
  p1: PointSchema,
  p2: PointSchema,
  knownDistanceFt: z.number().finite().positive(),
});

export const ExtractedObstacleSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  kind: z.enum(['house', 'porch', 'hardscape', 'fence']),
  points: z.array(PointSchema).min(3),
  heightFt: z.number().finite().min(0),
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
  lotWidthFt: z.number().finite().positive(),
  lotHeightFt: z.number().finite().positive(),
  northAngleDeg: z.number().finite().min(-180).max(360),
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

export const LocateLotOutputSchema = z.object({
  propertyName: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  usdaZone: z.number().int().min(3).max(11).optional(),
  usdaSubzone: z.enum(['a', 'b']).optional(),
  northAngleDeg: z.number().finite().min(-180).max(360).optional(),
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
    }
  | {
      status: 'partial';
      data: Partial<VisionExtractionOutput>;
      warnings: string[];
      resizeNotice?: string;
      underlayUpdate?: UnderlayUpdatePayload;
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

export interface VisionSettings {
  mode: VisionProviderMode;
  localEndpointUrl: string;
  localModel: string;
  byokProvider: ByokProvider;
  byokApiKeys: Record<ByokProvider, string>;
  byokModels: Record<ByokProvider, string>;
}

export interface VisionTestResult {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs?: number;
  message: string;
}

const inMemorySettingsFallback = new Map<string, string>();

export const DEFAULT_BYOK_MODELS: Record<ByokProvider, string> = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

export interface ByokModelPreset {
  id: string;
  label: string;
}

export const BYOK_MODEL_PRESETS: Partial<Record<ByokProvider, readonly ByokModelPreset[]>> = {
  gemini: [
    {
      id: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash-Lite — Lowest cost (previous gen)',
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash-Lite — Default (fastest/low cost)',
    },
    {
      id: 'gemini-3.6-flash',
      label: 'Gemini 3.6 Flash — Balanced',
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen — Higher accuracy (thinking)',
    },
  ],
};

export function getDefaultVisionSettings(): VisionSettings {
  return {
    mode: 'offline-fixture',
    localEndpointUrl: 'http://127.0.0.1:8080/v1',
    localModel: 'Qwen4-35B-A3B-GGUF',
    byokProvider: 'gemini',
    byokApiKeys: {
      gemini: '',
      openai: '',
      anthropic: '',
    },
    byokModels: { ...DEFAULT_BYOK_MODELS },
  };
}

function resolveBrowserStorage(storage?: Pick<Storage, 'getItem' | 'setItem'>): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage) return storage;
  try {
    if (
      typeof globalThis.localStorage !== 'undefined' &&
      typeof globalThis.localStorage?.getItem === 'function' &&
      typeof globalThis.localStorage?.setItem === 'function'
    ) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

export function loadVisionSettings(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): VisionSettings {
  const defaults = getDefaultVisionSettings();
  const target = resolveBrowserStorage(storage);
  const raw = target
    ? (() => {
        try {
          return target.getItem(VISION_SETTINGS_STORAGE_KEY);
        } catch {
          return null;
        }
      })()
    : (inMemorySettingsFallback.get(VISION_SETTINGS_STORAGE_KEY) ?? null);

  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw) as Partial<VisionSettings>;
    const mode: VisionProviderMode =
      parsed.mode === 'local-openai' || parsed.mode === 'byok' || parsed.mode === 'offline-fixture'
        ? parsed.mode
        : defaults.mode;
    const byokProvider: ByokProvider =
      parsed.byokProvider === 'gemini' ||
      parsed.byokProvider === 'openai' ||
      parsed.byokProvider === 'anthropic'
        ? parsed.byokProvider
        : defaults.byokProvider;

    return {
      mode,
      localEndpointUrl:
        typeof parsed.localEndpointUrl === 'string' && parsed.localEndpointUrl.trim()
          ? parsed.localEndpointUrl
          : defaults.localEndpointUrl,
      localModel:
        typeof parsed.localModel === 'string' && parsed.localModel.trim()
          ? parsed.localModel
          : defaults.localModel,
      byokProvider,
      byokApiKeys: {
        gemini:
          typeof parsed.byokApiKeys?.gemini === 'string'
            ? parsed.byokApiKeys.gemini
            : defaults.byokApiKeys.gemini,
        openai:
          typeof parsed.byokApiKeys?.openai === 'string'
            ? parsed.byokApiKeys.openai
            : defaults.byokApiKeys.openai,
        anthropic:
          typeof parsed.byokApiKeys?.anthropic === 'string'
            ? parsed.byokApiKeys.anthropic
            : defaults.byokApiKeys.anthropic,
      },
      byokModels: {
        gemini: (() => {
          const savedGemini = parsed.byokModels?.gemini?.trim();
          if (!savedGemini || savedGemini === 'gemini-2.5-flash') {
            return defaults.byokModels.gemini;
          }
          return savedGemini;
        })(),
        openai:
          typeof parsed.byokModels?.openai === 'string' && parsed.byokModels.openai.trim()
            ? parsed.byokModels.openai
            : defaults.byokModels.openai,
        anthropic:
          typeof parsed.byokModels?.anthropic === 'string' && parsed.byokModels.anthropic.trim()
            ? parsed.byokModels.anthropic
            : defaults.byokModels.anthropic,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveVisionSettings(
  settings: VisionSettings,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const serialized = JSON.stringify(settings);
  const target = resolveBrowserStorage(storage);
  if (target) {
    try {
      target.setItem(VISION_SETTINGS_STORAGE_KEY, serialized);
      return;
    } catch {
      // Fall back to in-memory map if quota/security blocks localStorage
    }
  }
  inMemorySettingsFallback.set(VISION_SETTINGS_STORAGE_KEY, serialized);
}

export function toProviderTargetConfig(settings: VisionSettings): ProviderTargetConfig {
  if (settings.mode === 'offline-fixture') {
    return { mode: 'offline-fixture' };
  }
  if (settings.mode === 'local-openai') {
    return {
      mode: 'local-openai',
      endpointUrl: settings.localEndpointUrl,
      model: settings.localModel,
    };
  }
  return {
    mode: 'byok',
    byokProvider: settings.byokProvider,
    apiKey: settings.byokApiKeys[settings.byokProvider],
    model: settings.byokModels[settings.byokProvider],
  };
}

export function formatVisionProviderSummary(settings: VisionSettings): string {
  if (settings.mode === 'offline-fixture') {
    return 'Offline Fixture';
  }
  if (settings.mode === 'local-openai') {
    return `Local VLM · ${settings.localModel}`;
  }
  const names: Record<ByokProvider, string> = {
    gemini: 'Gemini',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
  };
  return `BYOK · ${names[settings.byokProvider]}`;
}

function extractJsonCandidate(rawText: string): unknown {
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
      | 'lotWidthFt'
      | 'lotHeightFt'
      | 'northAngleDeg'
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
    { key: 'lotWidthFt', schema: z.number().finite().positive(), countsTowardSite: false },
    { key: 'lotHeightFt', schema: z.number().finite().positive(), countsTowardSite: false },
    { key: 'northAngleDeg', schema: z.number().finite().min(-180).max(360), countsTowardSite: true },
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

  const strict = VisionExtractionOutputSchema.safeParse(parsed);
  if (strict.success) {
    return {
      status: 'ok',
      data: strict.data,
      warnings: [],
    };
  }

  const recovered = recoverPartialExtraction(parsed as Record<string, unknown>);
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

export async function testVisionProvider(
  settings: VisionSettings,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<VisionTestResult> {
  if (settings.mode === 'offline-fixture') {
    return {
      ok: true,
      provider: 'offline-fixture',
      model: 'deterministic-fixture-v1',
      latencyMs: 1,
      message: 'Offline deterministic fixture provider is ready.',
    };
  }

  const provider = toProviderTargetConfig(settings);
  try {
    const res = await fetchImpl('/api/vision/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      provider?: string;
      model?: string;
      latencyMs?: number;
      message?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        provider: json.provider ?? settings.mode,
        model: json.model ?? '',
        message: json.error?.message ?? `Provider connection failed (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      provider: json.provider ?? settings.mode,
      model: json.model ?? '',
      latencyMs: json.latencyMs,
      message: json.message ?? 'Connected successfully.',
    };
  } catch (err) {
    return {
      ok: false,
      provider: settings.mode,
      model: settings.mode === 'local-openai' ? settings.localModel : settings.byokModels[settings.byokProvider],
      message:
        err instanceof Error
          ? `Unable to reach local vision proxy: ${err.message}`
          : 'Unable to reach local vision proxy.',
    };
  }
}

function roundTenths(value: number): number {
  return Math.round(value * 10) / 10;
}

function mapExtractionPoints(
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

/**
 * Strips sheet clutter items (compass rose, title block, legend, easements, streets, etc.)
 * and any extracted Obstacles, Existing Features, or Slope Zones located outside `lotBoundary`.
 */
export function stripExtraneousExtractedItems(
  data: Partial<VisionExtractionOutput>,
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

  const nextFeatures = data.existingFeatures?.filter((feat) => {
    if (CLUTTER_NAME_REGEX.test(feat.name)) {
      strippedNames.push(feat.name);
      return false;
    }
    if (hasLotBoundary && !isPointOnOrNearLot(feat.center, lotBoundary)) {
      strippedNames.push(`${feat.name} (outside lot)`);
      return false;
    }
    return true;
  });

  const nextSlopeZones = data.slopeZones?.filter((zone) => {
    if (CLUTTER_NAME_REGEX.test(zone.name)) {
      strippedNames.push(zone.name);
      return false;
    }
    if (hasLotBoundary && !isPolygonOnOrNearLot(zone.points, lotBoundary)) {
      strippedNames.push(`${zone.name} (outside lot)`);
      return false;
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

export interface ResolveExtractionCoordinatesOptions {
  reorigin?: boolean;
  marginFt?: number;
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
 * strips sheet clutter / outside-lot items, and optionally re-origins to `(0, 0)`.
 */
export function resolveExtractionCoordinates(
  data: Partial<VisionExtractionOutput>,
  surveyDims?: { widthPx: number; heightPx: number },
  options: ResolveExtractionCoordinatesOptions = {},
): {
  data: Partial<VisionExtractionOutput>;
  warnings: string[];
  underlayPlacement?: UnderlayPlacement;
} {
  const warnings: string[] = [];
  let resolved: Partial<VisionExtractionOutput> = { ...data };

  const hasValidSurveyDims =
    surveyDims !== undefined && surveyDims.widthPx > 0 && surveyDims.heightPx > 0;

  let sheetWidthFt = resolved.lotWidthFt;
  let sheetHeightFt = resolved.lotHeightFt;

  if (resolved.coordinateSpace === 'normalized-1000' && hasValidSurveyDims) {
    const { widthPx, heightPx } = surveyDims;
    const toPx = (pt: Point): Point => ({
      x: (pt.x / 1000) * widthPx,
      y: (pt.y / 1000) * heightPx,
    });

    const pixelData = mapExtractionPoints(resolved, toPx);

    let ftPerPx: number | undefined;
    if (pixelData.calibration && pixelData.calibration.knownDistanceFt > 0) {
      const spanPx = Math.hypot(
        pixelData.calibration.p2.x - pixelData.calibration.p1.x,
        pixelData.calibration.p2.y - pixelData.calibration.p1.y,
      );
      if (spanPx > 1) {
        ftPerPx = pixelData.calibration.knownDistanceFt / spanPx;
      }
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
    }

    if (ftPerPx === undefined && pixelData.lotHeightFt && pixelData.lotHeightFt > 0) {
      ftPerPx = pixelData.lotHeightFt / heightPx;
    }

    if (ftPerPx === undefined || !Number.isFinite(ftPerPx) || ftPerPx <= 0) {
      ftPerPx = 100 / Math.max(widthPx, heightPx);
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
  } else {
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

  resolved = stripExtraneousExtractedItems(resolved).data;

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

  return { data: resolved, warnings, underlayPlacement };
}

export interface RunVisionExtractionInput {
  settings: VisionSettings;
  site: SiteBase;
  surveyBlob?: Blob | null;
  photoBlobs?: Record<string, Blob>;
  autoCropSurvey?: boolean;
  onProgress?: (message: string) => void;
  cropImpl?: typeof cropImageBlob;
  fetchImpl?: typeof fetch;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

export async function runVisionExtraction({
  settings,
  site,
  surveyBlob,
  photoBlobs = {},
  autoCropSurvey = true,
  onProgress,
  cropImpl = cropImageBlob,
  fetchImpl = globalThis.fetch,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: RunVisionExtractionInput): Promise<ParseVisionExtractionResult> {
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
    return parseVisionExtractionResponse(fixture);
  }

  const activePhotos = site.sitePhotos.flatMap((photo) => {
    const blob = photo.assetId ? photoBlobs[photo.assetId] : undefined;
    return blob ? [{ photo, blob }] : [];
  });

  if (!surveyBlob && activePhotos.length === 0) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload a Property Survey or Site Photo first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  const provider = toProviderTargetConfig(settings);
  const passWarnings: string[] = [];
  let locateData: LocateLotOutput | undefined;
  let croppedResult: CropImageResult | null = null;

  // Pass 1: Locate subject property lot, Compass North, scale text, and address on full sheet
  if (surveyBlob && autoCropSurvey) {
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
          id: site.propertySurvey?.assetId ?? 'survey-upload',
          label: site.propertySurvey?.fileName ?? 'Property Survey',
          mimeType:
            pass1Fitted.surveyBlob.type || site.propertySurvey?.mimeType || 'image/png',
          base64Data: await blobToBase64(pass1Fitted.surveyBlob),
        };
        const pass1Res = await fetchImpl('/api/vision/extract', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            provider,
            task: 'locate-lot',
            surveyImage: pass1SurveyImage,
            siteContext: {
              propertyName: site.propertyName,
              address: site.address,
              surveyWidthPx: site.propertySurvey?.widthPx,
              surveyHeightPx: site.propertySurvey?.heightPx,
            },
          }),
        });
        const pass1Json = (await pass1Res.json().catch(() => null)) as {
          ok?: boolean;
          rawText?: string;
        } | null;

        if (pass1Res.ok && pass1Json?.ok && typeof pass1Json.rawText === 'string') {
          const parsedLocate = LocateLotOutputSchema.safeParse(
            extractJsonCandidate(pass1Json.rawText),
          );
          if (parsedLocate.success && isUsableLotBoundingBox(parsedLocate.data.lotBoundingBox)) {
            locateData = parsedLocate.data;
            croppedResult = await cropImpl(surveyBlob, parsedLocate.data.lotBoundingBox, 0.07);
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

  onProgress?.('Extracting Site Base geometry & structures…');

  const workingSurveyBlob = croppedResult ? croppedResult.blob : (surveyBlob ?? null);
  const workingSurveyWidthPx = croppedResult?.widthPx ?? site.propertySurvey?.widthPx;
  const workingSurveyHeightPx = croppedResult?.heightPx ?? site.propertySurvey?.heightPx;

  const fitted = await fitImagesToPayloadBudget({
    surveyBlob: workingSurveyBlob,
    photoBlobs: activePhotos.map(({ photo, blob }) => ({ id: photo.id, blob })),
    maxJsonBytes,
    hardMaxJsonBytes,
  });

  if (fitted.exceedsHardLimit) {
    const mb = (fitted.finalJsonBytes / (1024 * 1024)).toFixed(1);
    return {
      status: 'error',
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: `Images still exceed the 25 MB upload limit after automatic resizing (~${mb} MB). Remove a few Site Photos and try again.`,
      warnings: [],
    };
  }

  const fittedPhotoMap = new Map(fitted.photoBlobs.map((entry) => [entry.id, entry.blob]));

  let surveyImage: VisionImageInput | undefined;
  if (fitted.surveyBlob) {
    surveyImage = {
      id: croppedResult
        ? `${site.propertySurvey?.assetId ?? 'survey'}-crop`
        : (site.propertySurvey?.assetId ?? 'survey-upload'),
      label: site.propertySurvey?.fileName ?? 'Property Survey',
      mimeType: fitted.surveyBlob.type || site.propertySurvey?.mimeType || 'image/png',
      base64Data: await blobToBase64(fitted.surveyBlob),
    };
  }

  const sitePhotos: VisionSitePhotoInput[] = [];
  for (const { photo } of activePhotos) {
    const blob = fittedPhotoMap.get(photo.id);
    if (!blob) continue;
    sitePhotos.push({
      id: photo.id,
      label: photo.title,
      title: photo.title,
      headingDeg: photo.headingDeg,
      capturedNote: photo.capturedNote,
      mimeType: blob.type || photo.mimeType || 'image/jpeg',
      base64Data: await blobToBase64(blob),
    });
  }

  const resizeNotice = fitted.wasResized
    ? `Automatically resized ${fitted.resizedCount} image${fitted.resizedCount === 1 ? '' : 's'} to fit the 25 MB upload limit (${(fitted.finalJsonBytes / (1024 * 1024)).toFixed(1)} MB sent; originals preserved).`
    : undefined;

  const isGemini = provider.mode === 'byok' && provider.byokProvider === 'gemini';

  try {
    const res = await fetchImpl('/api/vision/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider,
        task: 'extract',
        ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
        surveyImage,
        sitePhotos,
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
          sitePhotoIds: site.sitePhotos.map((p) => ({ id: p.id, title: p.title })),
        },
      }),
    });

    const json = (await res.json()) as {
      ok?: boolean;
      rawText?: string;
      error?: { message?: string };
    };

    if (!res.ok || !json.ok || typeof json.rawText !== 'string') {
      return {
        status: 'error',
        errorCode: 'PROXY_ERROR',
        message: json.error?.message ?? `Vision extraction failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseVisionExtractionResponse(json.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const mergedRawData: Partial<VisionExtractionOutput> = {
      ...parsed.data,
      propertyName: parsed.data.propertyName ?? locateData?.propertyName,
      address: parsed.data.address ?? locateData?.address,
      latitude: parsed.data.latitude ?? locateData?.latitude,
      longitude: parsed.data.longitude ?? locateData?.longitude,
      usdaZone: parsed.data.usdaZone ?? locateData?.usdaZone,
      usdaSubzone: parsed.data.usdaSubzone ?? locateData?.usdaSubzone,
      northAngleDeg: locateData?.northAngleDeg ?? parsed.data.northAngleDeg,
      strippedClutter: Array.from(
        new Set([...(locateData?.strippedClutter ?? []), ...(parsed.data.strippedClutter ?? [])]),
      ),
    };

    const surveyDims =
      workingSurveyWidthPx &&
      workingSurveyHeightPx &&
      workingSurveyWidthPx > 0 &&
      workingSurveyHeightPx > 0
        ? { widthPx: workingSurveyWidthPx, heightPx: workingSurveyHeightPx }
        : undefined;
    const resolved = resolveExtractionCoordinates(mergedRawData, surveyDims, {
      reorigin: true,
    });

    const underlayUpdate: UnderlayUpdatePayload | undefined = surveyImage
      ? {
          ...(croppedResult
            ? {
                croppedBlob: croppedResult.blob,
                croppedWidthPx: croppedResult.widthPx,
                croppedHeightPx: croppedResult.heightPx,
              }
            : { clearCrop: true }),
          ...(resolved.underlayPlacement
            ? {
                underlayOffsetXFt: resolved.underlayPlacement.offsetXFt,
                underlayOffsetYFt: resolved.underlayPlacement.offsetYFt,
                underlayWidthFt: resolved.underlayPlacement.widthFt,
                underlayHeightFt: resolved.underlayPlacement.heightFt,
              }
            : {}),
        }
      : undefined;

    const allWarnings = [...passWarnings, ...parsed.warnings, ...resolved.warnings];

    if (parsed.status === 'ok') {
      return {
        status: 'ok',
        data: resolved.data as VisionExtractionOutput,
        warnings: allWarnings,
        ...(resizeNotice ? { resizeNotice } : {}),
        ...(underlayUpdate ? { underlayUpdate } : {}),
      };
    }

    return {
      status: 'partial',
      data: resolved.data,
      warnings: allWarnings,
      ...(resizeNotice ? { resizeNotice } : {}),
      ...(underlayUpdate ? { underlayUpdate } : {}),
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

import { z } from 'zod';
import { VISION_SETTINGS_STORAGE_KEY } from '../constants/storageKeys';
import {
  distancePointToPolygonEdges,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
} from '../engine/geometry';
import type { Point, SiteBase } from '../types/domain';
import {
  cropImageBlob,
  type CropImageResult,
  DEFAULT_VISION_MAX_JSON_BYTES,
  drawCoordinateGridOverlay,
  drawVerificationOverlayImage,
  fitImagesToPayloadBudget,
  HARD_VISION_MAX_JSON_BYTES,
  isUsableLotBoundingBox,
  snapAxisAlignedLotBoundary,
  snapPolygonEdgesToCadSegments,
} from '../utils/imageProcessing';
import { extractClosedCadLoopsByLineWidth, matchPolygonToClosedCadLoop } from '../utils/cadRegions';
import { extractSurveyPdfSegments, type CadSegmentPx } from './surveyPdf';
import {
  buildOfflineFixtureExtraction,
  buildOfflineFixturePhotoAnalysis,
  type ByokProvider,
  type ExistingSiteSummary,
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
  gemini: 'gemini-4-hydrogen',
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
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash-Lite — Lowest cost',
    },
    {
      id: 'gemini-3.8-flash',
      label: 'Gemini 3.8 Flash — Fast / balanced',
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen — Default (highest vision accuracy)',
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
          if (
            !savedGemini ||
            savedGemini === 'gemini-2.5-flash' ||
            savedGemini === 'gemini-3.1-flash-lite' ||
            savedGemini === 'gemini-3.6-flash'
          ) {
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

function roundTenths(value: number): number {
  return Math.round(value * 10) / 10;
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

export interface RunVisionExtractionInput {
  settings: VisionSettings;
  site: SiteBase;
  surveyBlob?: Blob | null;
  pdfBlob?: Blob | null;
  photoBlobs?: Record<string, Blob>;
  autoCropSurvey?: boolean;
  refineAlignment?: boolean;
  pdfRenderScale?: number;
  onProgress?: (message: string) => void;
  cropImpl?: typeof cropImageBlob;
  gridOverlayImpl?: typeof drawCoordinateGridOverlay;
  verifyOverlayImpl?: typeof drawVerificationOverlayImage;
  snapLotImpl?: typeof snapAxisAlignedLotBoundary;
  extractPdfSegmentsImpl?: typeof extractSurveyPdfSegments;
  fetchImpl?: typeof fetch;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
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

export async function runVisionExtraction({
  settings,
  site,
  surveyBlob,
  pdfBlob,
  autoCropSurvey = true,
  refineAlignment = true,
  pdfRenderScale,
  onProgress,
  cropImpl = cropImageBlob,
  gridOverlayImpl = drawCoordinateGridOverlay,
  verifyOverlayImpl = drawVerificationOverlayImage,
  snapLotImpl = snapAxisAlignedLotBoundary,
  extractPdfSegmentsImpl = extractSurveyPdfSegments,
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
    const parsed = parseVisionExtractionResponse(fixture);
    if (parsed.status === 'ok' || parsed.status === 'partial') {
      return {
        ...parsed,
        provider: 'offline-fixture',
        model: 'deterministic-fixture-v1',
        scaleSource: '2-point calibration',
        extractionMethod: 'extract',
      };
    }
    return parsed;
  }

  if (!surveyBlob) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload a Property Survey first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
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
  const workingSurveyWidthPx = croppedResult?.widthPx ?? site.propertySurvey?.widthPx;
  const workingSurveyHeightPx = croppedResult?.heightPx ?? site.propertySurvey?.heightPx;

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
        ? `${site.propertySurvey?.assetId ?? 'survey'}-crop`
        : (site.propertySurvey?.assetId ?? 'survey-upload'),
      label: site.propertySurvey?.fileName ?? 'Property Survey',
      mimeType: fitted.surveyBlob.type || site.propertySurvey?.mimeType || 'image/png',
      base64Data: await blobToBase64(fitted.surveyBlob),
    };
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
              id: `${site.propertySurvey?.assetId ?? 'survey'}-verify`,
              label: site.propertySurvey?.fileName ?? 'Property Survey',
              mimeType: refineFitted.surveyBlob.type || 'image/png',
              base64Data: await blobToBase64(refineFitted.surveyBlob),
            };

            const refineRes = await fetchImpl('/api/vision/extract', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                provider,
                task: 'refine',
                ...(isGemini ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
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
              }),
            });

            const refineJson = (await refineRes.json().catch(() => null)) as {
              ok?: boolean;
              rawText?: string;
            } | null;

            if (refineRes.ok && refineJson?.ok && typeof refineJson.rawText === 'string') {
              const refineParsed = parseVisionExtractionResponse(refineJson.rawText);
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

    const effectivePdfScale = pdfRenderScale ?? site.propertySurvey?.pdfRenderScale;
    let cadSegmentsPx: CadSegmentPx[] | undefined;
    if (
      pdfBlob &&
      effectivePdfScale &&
      effectivePdfScale > 0 &&
      site.propertySurvey?.sourceType === 'pdf'
    ) {
      const rawSegs = await extractPdfSegmentsImpl(
        pdfBlob,
        site.propertySurvey.selectedPage ?? 1,
        effectivePdfScale,
        {
          cropBoxPx: croppedResult?.cropBoxPx,
          includeThinFills: true,
          minKeepLenPx: 0.5 * effectivePdfScale,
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
      effectivePdfScale &&
      effectivePdfScale > 0 &&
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
          const matchedLoop = matchPolygonToClosedCadLoop(ptsPx, closedLoops, effectivePdfScale);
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

    const minEdgeSnapSegLenPx = 3 * Math.max(0.5, effectivePdfScale ?? 1);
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
      pdfRenderScale: effectivePdfScale,
      scaleText: locateData?.scaleText ?? mergedRawData.scaleText,
      suppressWholeLotSlope: true,
      ...(edgeSnapSegmentsPx && edgeSnapSegmentsPx.length > 0
        ? { cadSegmentsPx: edgeSnapSegmentsPx }
        : {}),
      ...(skipCadSnapObstacleIndices.size > 0 ? { skipCadSnapObstacleIndices } : {}),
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

    const allWarnings = [...passWarnings, ...parseWarnings, ...resolved.warnings];

    if (finalStatus === 'ok') {
      return {
        status: 'ok',
        data: resolved.data as VisionExtractionOutput,
        warnings: allWarnings,
        ...(resizeNotice ? { resizeNotice } : {}),
        ...(underlayUpdate ? { underlayUpdate } : {}),
        ...(resolved.scaleSource ? { scaleSource: resolved.scaleSource } : {}),
        ...(resolved.scaleText ? { scaleText: resolved.scaleText } : {}),
        provider: providerLabel,
        model: activeModel,
        extractionMethod,
        ...(cadSnapped ? { cadSnapped: true } : {}),
      };
    }

    return {
      status: 'partial',
      data: resolved.data,
      warnings: allWarnings,
      ...(resizeNotice ? { resizeNotice } : {}),
      ...(underlayUpdate ? { underlayUpdate } : {}),
      ...(resolved.scaleSource ? { scaleSource: resolved.scaleSource } : {}),
      ...(resolved.scaleText ? { scaleText: resolved.scaleText } : {}),
      provider: providerLabel,
      model: activeModel,
      extractionMethod,
      ...(cadSnapped ? { cadSnapped: true } : {}),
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

export function parseSitePhotoAnalysisResponse(
  raw: string | unknown,
): { status: 'ok'; data: SitePhotoAnalysisOutput; warnings: string[] } | {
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

export interface RunSitePhotoAnalysisInput {
  settings: VisionSettings;
  site: SiteBase;
  photoBlobs?: Record<string, Blob>;
  onProgress?: (message: string) => void;
  fetchImpl?: typeof fetch;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
}

export async function runSitePhotoAnalysis({
  settings,
  site,
  photoBlobs = {},
  onProgress,
  fetchImpl = globalThis.fetch,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
}: RunSitePhotoAnalysisInput): Promise<ParseSitePhotoAnalysisResult> {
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
      data: filtered.data,
      warnings: filtered.warnings,
      provider: 'offline-fixture',
      model: 'deterministic-fixture-v1',
    };
  }

  const activePhotos = site.sitePhotos.flatMap((photo) => {
    const blob = photo.assetId ? photoBlobs[photo.assetId] : undefined;
    return blob ? [{ photo, blob }] : [];
  });

  if (activePhotos.length === 0) {
    return {
      status: 'error',
      errorCode: 'MISSING_MEDIA',
      message:
        'Upload at least one Site Photo first, or switch Vision Provider Settings to Offline Fixture mode.',
      warnings: [],
    };
  }

  onProgress?.(`Analyzing ${activePhotos.length} placed Site Photo${activePhotos.length === 1 ? '' : 's'}…`);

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
    const res = await fetchImpl('/api/vision/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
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
        message: json.error?.message ?? `Site Photo analysis failed (HTTP ${res.status}).`,
        warnings: [],
      };
    }

    const parsed = parseSitePhotoAnalysisResponse(json.rawText);
    if (parsed.status === 'error') {
      return parsed;
    }

    const filtered = filterSitePhotoAnalysisToLockedSite(parsed.data, site);
    return {
      status: 'ok',
      data: filtered.data,
      warnings: [...parsed.warnings, ...filtered.warnings],
      ...(resizeNotice ? { resizeNotice } : {}),
      provider: providerLabel,
      model: activeModel,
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

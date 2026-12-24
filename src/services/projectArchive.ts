import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import type {
  BedVertex,
  ClearanceSettings,
  DesignScenario,
  ExistingFeature,
  ExtractionRunMetadata,
  GardenBed,
  MeasurementRuler,
  Obstacle,
  PlantPlacement,
  PlantSpecies,
  Point,
  PropertySurvey,
  ScaleCalibration,
  SiteBase,
  SitePhoto,
  SlopeZone,
  SunOverrideStroke,
} from '../types/domain';
import {
  collectReferencedAssetIds,
  type PersistedProjectRecord,
  type PersistedProjectSettings,
} from './persistence';
import { FT_TO_M } from '../utils/units';

export const ARCHIVE_FORMAT_ID = 'gardenbeaver-archive' as const;
export const ARCHIVE_SCHEMA_VERSION = 1 as const;
export const MAX_ARCHIVE_ENTRIES = 500;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;

export interface ArchiveAssetManifestEntry {
  path: string;
  mimeType: string;
  byteLength: number;
}

export interface ProjectArchiveManifest {
  format: typeof ARCHIVE_FORMAT_ID;
  schemaVersion: typeof ARCHIVE_SCHEMA_VERSION;
  exportedAt: string;
  site: SiteBase;
  scenarios: DesignScenario[];
  activeScenarioId: string;
  customSpecies: PlantSpecies[];
  settings: PersistedProjectSettings;
  assets: Record<string, ArchiveAssetManifestEntry>;
}

export type ExportableProjectData = Omit<
  PersistedProjectRecord,
  'id' | 'schemaVersion' | 'updatedAt'
>;

export interface ExportArchiveOptions {
  assetBlobs?: Readonly<Record<string, Blob>>;
}

export interface ArchiveValidationOptions {
  maxEntries?: number;
  maxUncompressedBytes?: number;
}

export interface UnpackedProjectArchive {
  payload: ExportableProjectData;
  manifest: ProjectArchiveManifest;
  assets: Array<{ assetId: string; blob: Blob }>;
}

export interface ImportedProjectArchive {
  record: PersistedProjectRecord;
  importedAssetIds: string[];
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('pdf')) return 'pdf';
  if (lower.includes('svg')) return 'svg';
  return 'bin';
}

function sanitizeArchiveSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'asset';
}

export async function readBlobAsUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Expected ArrayBuffer while reading binary asset.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read binary asset Blob.'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

/**
 * Builds a clean `.gardenbeaver` filename from the property name.
 */
export function buildArchiveFileName(propertyName: string): string {
  const slug = propertyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'gardenbeaver-project'}.gardenbeaver`;
}

/**
 * Packages the shared SiteBase, all DesignScenarios, custom PlantSpecies, settings,
 * and raw binary Property Survey / Site Photo assets into a `.gardenbeaver` ZIP archive.
 */
export async function packProjectArchiveBytes(
  projectData: ExportableProjectData,
  loadAsset: (assetId: string) => Promise<Blob | null>,
  options: ExportArchiveOptions = {},
): Promise<Uint8Array> {
  const assetIds = Array.from(collectReferencedAssetIds(projectData.site));

  const zipEntries: Zippable = {};
  const assetManifest: Record<string, ArchiveAssetManifestEntry> = {};

  for (const assetId of assetIds) {
    const blob = options.assetBlobs?.[assetId] ?? (await loadAsset(assetId));
    if (!blob) continue;

    const bytes = await readBlobAsUint8Array(blob);
    const mimeType = blob.type || 'application/octet-stream';
    const ext = extensionForMime(mimeType);
    const entryPath = `assets/${sanitizeArchiveSegment(assetId)}.${ext}`;

    assetManifest[assetId] = {
      path: entryPath,
      mimeType,
      byteLength: bytes.byteLength,
    };
    // Store binary media uncompressed inside the ZIP
    zipEntries[entryPath] = [bytes, { level: 0 }];
  }

  const manifest: ProjectArchiveManifest = {
    format: ARCHIVE_FORMAT_ID,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    site: projectData.site,
    scenarios: projectData.scenarios,
    activeScenarioId: projectData.activeScenarioId,
    customSpecies: projectData.customSpecies ?? [],
    settings: projectData.settings,
    assets: assetManifest,
  };

  zipEntries['project.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];
  return zipSync(zipEntries);
}

/**
 * Exports a `.gardenbeaver` ZIP archive as a Blob ready for download.
 */
export async function packProjectArchiveBlob(
  projectData: ExportableProjectData,
  loadAsset: (assetId: string) => Promise<Blob | null>,
  options: ExportArchiveOptions = {},
): Promise<Blob> {
  const bytes = await packProjectArchiveBytes(projectData, loadAsset, options);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: 'application/zip' });
}

const PointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
}) satisfies z.ZodType<Point>;

const BedVertexSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  smooth: z.boolean(),
}) satisfies z.ZodType<BedVertex>;

const ObstacleSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['house', 'porch', 'hardscape', 'fence']),
  points: z.array(PointSchema).min(3),
  heightFt: z.number().finite().min(0),
  castsShadow: z.boolean(),
  isFoundation: z.boolean().optional(),
  isHardscape: z.boolean().optional(),
  color: z.string().optional(),
  labelOffset: PointSchema.optional(),
  wrapLabel: z.boolean().optional(),
}) satisfies z.ZodType<Obstacle>;

const ExistingFeatureSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['tree', 'shrub', 'perennial', 'existing-bed']),
  stratum: z.enum(['Groundcover', 'Perennial', 'Shrub', 'Tree']),
  center: PointSchema,
  canopyRadiusFt: z.number().finite().min(0),
  trunkRadiusFt: z.number().finite().min(0),
  heightFt: z.number().finite().min(0),
  transmission: z.enum(['Full Shade', 'Dappled']),
  sourcePhotoId: z.string().optional(),
  color: z.string().optional(),
  notes: z.string(),
  labelOffset: PointSchema.optional(),
  wrapLabel: z.boolean().optional(),
}) satisfies z.ZodType<ExistingFeature>;

const SlopeZoneSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  points: z.array(PointSchema).min(3),
  steepness: z.enum(['Flat', 'Gentle', 'Moderate', 'Steep']),
  drainage: z.enum(['Dry', 'Average', 'Wet']),
  flowAngleDeg: z.number().finite(),
  notes: z.string(),
}) satisfies z.ZodType<SlopeZone>;

const ExtractionRunMetadataSchema = z.object({
  provider: z.string(),
  model: z.string(),
  method: z.enum(['extract', 'refine']).optional(),
  cadSnapped: z.boolean().optional(),
  scaleSource: z.string().optional(),
  scaleText: z.string().optional(),
  extractedAt: z.string(),
}) satisfies z.ZodType<ExtractionRunMetadata>;

const PropertySurveySchema = z.object({
  assetId: z.string().min(1),
  pdfAssetId: z.string().min(1).optional(),
  croppedAssetId: z.string().min(1).optional(),
  fileName: z.string(),
  mimeType: z.string(),
  sourceType: z.enum(['image', 'pdf']),
  pageCount: z.number().int().min(1),
  selectedPage: z.number().int().min(1),
  widthPx: z.number().finite().positive(),
  heightPx: z.number().finite().positive(),
  pdfRenderScale: z.number().finite().positive().optional(),
  croppedWidthPx: z.number().finite().positive().optional(),
  croppedHeightPx: z.number().finite().positive().optional(),
  underlayOffsetXFt: z.number().finite().optional(),
  underlayOffsetYFt: z.number().finite().optional(),
  underlayWidthFt: z.number().finite().positive().optional(),
  underlayHeightFt: z.number().finite().positive().optional(),
  opacity: z.number().finite().min(0).max(1),
  visible: z.boolean(),
  lastExtraction: ExtractionRunMetadataSchema.optional(),
}) satisfies z.ZodType<PropertySurvey>;

const SitePhotoSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  position: PointSchema,
  headingDeg: z.number().finite(),
  fovDeg: z.number().finite(),
  exifDetected: z.boolean(),
  capturedNote: z.string(),
  extractedInsights: z.array(z.string()),
  sceneKey: z.string().optional(),
  assetId: z.string().optional(),
  fileName: z.string().optional(),
  mimeType: z.string().optional(),
  exifLatitude: z.number().finite().optional(),
  exifLongitude: z.number().finite().optional(),
  exifHeadingDeg: z.number().finite().optional(),
  takenAt: z.string().optional(),
  manualPosition: z.boolean().optional(),
  exifClamped: z.boolean().optional(),
}) satisfies z.ZodType<SitePhoto>;

const ScaleCalibrationSchema = z.object({
  p1: PointSchema,
  p2: PointSchema,
  knownDistanceFt: z.number().finite().positive(),
}) satisfies z.ZodType<ScaleCalibration>;

const SiteBaseSchema = z.object({
  propertyName: z.string(),
  address: z.string(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  usdaZone: z.number().int().min(1).max(13),
  usdaSubzone: z.enum(['a', 'b']),
  lotWidthFt: z.number().finite().positive(),
  lotHeightFt: z.number().finite().positive(),
  northAngleDeg: z.number().finite(),
  calibration: ScaleCalibrationSchema,
  lotBoundary: z.array(PointSchema).min(3),
  obstacles: z.array(ObstacleSchema),
  existingFeatures: z.array(ExistingFeatureSchema),
  slopeZones: z.array(SlopeZoneSchema),
  sitePhotos: z.array(SitePhotoSchema),
  propertySurvey: PropertySurveySchema.optional(),
}) satisfies z.ZodType<SiteBase>;

const GardenBedSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  vertices: z.array(BedVertexSchema).min(3),
  cutouts: z.array(z.array(PointSchema).min(3)),
  mulchType: z.string(),
  mulchDepthInches: z.number().finite().min(0),
  moistureOverride: z.enum(['Dry', 'Medium', 'Wet']).optional(),
  defaultSpacingMode: z.enum(['Strict', 'Natural Touch', 'Massing Drift']),
}) satisfies z.ZodType<GardenBed>;

type MissingKeys<T, S> = Exclude<keyof T, keyof S>;
type AssertNoMissingKeys<T, S> = MissingKeys<T, S> extends never ? true : never;

const PlantPlacementSchema = z.object({
  id: z.string().min(1),
  bedId: z.string(),
  speciesId: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  spacingMode: z.enum(['Strict', 'Natural Touch', 'Massing Drift']).optional(),
  minClearanceFt: z.number().finite().min(-10).max(20).optional(),
  allowOverhang: z.boolean().optional(),
}) satisfies z.ZodType<PlantPlacement>;

const _assertPlantPlacementKeys: AssertNoMissingKeys<
  PlantPlacement,
  z.infer<typeof PlantPlacementSchema>
> = true;
void _assertPlantPlacementKeys;

const SunOverrideStrokeSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  radiusFt: z.number().finite().min(0),
  hours: z.number().finite().min(0).max(24),
}) satisfies z.ZodType<SunOverrideStroke>;

const MeasurementRulerSchema = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  p1: PointSchema,
  p2: PointSchema,
  startPlacementId: z.string().min(1).optional(),
  endPlacementId: z.string().min(1).optional(),
}) satisfies z.ZodType<MeasurementRuler>;

const DesignScenarioSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  featureStatuses: z.record(z.string(), z.enum(['Keep', 'Remove'])),
  gardenBeds: z.array(GardenBedSchema),
  plantPlacements: z.array(PlantPlacementSchema),
  sunOverrides: z.array(SunOverrideStrokeSchema),
  obstacleHeightOverrides: z.record(z.string(), z.number().finite().min(0)).optional(),
  featureHeightOverrides: z.record(z.string(), z.number().finite().min(0)).optional(),
  rulers: z.array(MeasurementRulerSchema).optional(),
}) satisfies z.ZodType<DesignScenario>;

const _assertDesignScenarioKeys: AssertNoMissingKeys<
  DesignScenario,
  z.infer<typeof DesignScenarioSchema>
> = true;
void _assertDesignScenarioKeys;

const PlantSpeciesSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  commonName: z.string().min(1),
  botanicalName: z.string(),
  stratum: z.enum(['Groundcover', 'Perennial', 'Shrub', 'Tree']),
  foliage: z.enum(['Evergreen', 'Deciduous']),
  matureWidthFt: z.number().finite().positive(),
  yearOneWidthFt: z.number().finite().positive(),
  matureHeightFt: z.number().finite().positive(),
  sunMinHours: z.number().finite().min(0).max(24),
  sunMaxHours: z.number().finite().min(0).max(24),
  zoneMin: z.number().int().min(1).max(13),
  zoneMax: z.number().int().min(1).max(13),
  moisture: z.array(z.enum(['Dry', 'Medium', 'Wet'])).min(1),
  bloomSeason: z.string(),
  bloomColor: z.string(),
  foliageColor: z.string(),
  isCustom: z.boolean().optional(),
  notes: z.string(),
}) satisfies z.ZodType<PlantSpecies>;

const ClearanceSettingsSchema = z.object({
  foundationBufferFt: z.number().finite().min(0),
  hardscapeBufferFt: z.number().finite().min(0),
  lotLineBufferFt: z.number().finite().min(0),
}) satisfies z.ZodType<ClearanceSettings>;

const PersistedProjectSettingsSchema = z.object({
  units: z.enum(['imperial', 'metric']),
  activeTab: z.enum(['site-review', 'sun-beds', 'planting']),
  siteReviewComplete: z.boolean(),
  snapToGrid: z.boolean(),
  gridStepFt: z.number().finite().positive().optional(),
  clearanceSettings: ClearanceSettingsSchema.optional(),
});

const ArchiveAssetManifestEntrySchema = z.object({
  path: z.string().min(1),
  mimeType: z.string(),
  byteLength: z.number().finite().min(0),
});

const ProjectArchiveManifestSchema = z.object({
  format: z.literal(ARCHIVE_FORMAT_ID),
  schemaVersion: z.literal(ARCHIVE_SCHEMA_VERSION),
  exportedAt: z.string().optional(),
  site: SiteBaseSchema,
  scenarios: z.array(DesignScenarioSchema).min(1),
  activeScenarioId: z.string().optional(),
  customSpecies: z.array(PlantSpeciesSchema).optional(),
  settings: PersistedProjectSettingsSchema,
  assets: z.record(z.string(), ArchiveAssetManifestEntrySchema).optional(),
});

function isSafeArchiveAssetPath(assetPath: string): boolean {
  if (!assetPath || assetPath.startsWith('/') || assetPath.includes('\\')) {
    return false;
  }
  if (!assetPath.startsWith('assets/')) {
    return false;
  }
  if (assetPath.includes('..')) {
    return false;
  }
  const segments = assetPath.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg === '__proto__' || seg === 'constructor' || seg === 'prototype')) {
    return false;
  }
  return true;
}

function validateArchiveManifest(parsed: unknown): ProjectArchiveManifest {
  const result = ProjectArchiveManifestSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    throw new Error(
      `Invalid .gardenbeaver archive: ${path}${issue?.message ?? 'project.json failed schema validation.'}`,
    );
  }
  const data = result.data;
  const activeScenarioId =
    data.activeScenarioId && data.scenarios.some((sc) => sc.id === data.activeScenarioId)
      ? data.activeScenarioId
      : data.scenarios[0]!.id;

  const settings: PersistedProjectSettings = {
    ...data.settings,
    gridStepFt:
      data.settings.gridStepFt ?? (data.settings.units === 'metric' ? 1 / FT_TO_M : 2),
  };

  return {
    format: ARCHIVE_FORMAT_ID,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: data.exportedAt ?? new Date().toISOString(),
    site: data.site,
    scenarios: data.scenarios,
    activeScenarioId,
    customSpecies: data.customSpecies ?? [],
    settings,
    assets: data.assets ?? {},
  };
}

/**
 * Unpacks and validates a `.gardenbeaver` ZIP archive against size/entry limits,
 * path traversal rules, and the Zod project manifest schema.
 */
export function unpackProjectArchiveBytes(
  archiveBytes: Uint8Array,
  options: ArchiveValidationOptions = {},
): UnpackedProjectArchive {
  const maxEntries = options.maxEntries ?? MAX_ARCHIVE_ENTRIES;
  const maxUncompressedBytes = options.maxUncompressedBytes ?? MAX_ARCHIVE_UNCOMPRESSED_BYTES;

  let entryCount = 0;
  let declaredTotalBytes = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(archiveBytes, {
      filter(file) {
        entryCount += 1;
        if (entryCount > maxEntries) {
          throw new Error(
            `Archive exceeds maximum allowed entry count (${maxEntries}).`,
          );
        }
        if (file.originalSize > maxUncompressedBytes) {
          throw new Error(
            `Archive entry "${file.name}" exceeds maximum allowed decompressed size (${maxUncompressedBytes} bytes).`,
          );
        }
        declaredTotalBytes += file.originalSize;
        if (declaredTotalBytes > maxUncompressedBytes) {
          throw new Error(
            `Archive exceeds maximum allowed total decompressed size (${maxUncompressedBytes} bytes).`,
          );
        }
        return true;
      },
    });
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Unable to read .gardenbeaver ZIP archive: ${err.message}`
        : 'Unable to read .gardenbeaver ZIP archive.',
    );
  }

  let actualTotalBytes = 0;
  for (const [name, bytes] of Object.entries(entries)) {
    if (!Object.hasOwn(entries, name)) continue;
    actualTotalBytes += bytes.byteLength;
    if (actualTotalBytes > maxUncompressedBytes) {
      throw new Error(
        `Unable to read .gardenbeaver ZIP archive: Archive exceeds maximum allowed total decompressed size (${maxUncompressedBytes} bytes).`,
      );
    }
  }

  const projectJsonBytes = Object.hasOwn(entries, 'project.json')
    ? entries['project.json']
    : undefined;
  if (!projectJsonBytes) {
    throw new Error('Invalid .gardenbeaver archive: missing project.json.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(strFromU8(projectJsonBytes));
  } catch {
    throw new Error('Invalid .gardenbeaver archive: project.json is not valid JSON.');
  }

  const manifest = validateArchiveManifest(parsedJson);
  const assets: Array<{ assetId: string; blob: Blob }> = [];

  for (const [assetId, meta] of Object.entries(manifest.assets)) {
    if (!Object.hasOwn(manifest.assets, assetId)) continue;
    if (!isSafeArchiveAssetPath(meta.path)) {
      throw new Error(
        `Invalid .gardenbeaver archive: unsafe asset path "${meta.path}" for asset "${assetId}".`,
      );
    }
    if (!Object.hasOwn(entries, meta.path)) continue;
    const rawBytes = entries[meta.path];
    if (!rawBytes) continue;
    const buffer = rawBytes.buffer.slice(
      rawBytes.byteOffset,
      rawBytes.byteOffset + rawBytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buffer], { type: meta.mimeType || 'application/octet-stream' });
    assets.push({ assetId, blob });
  }

  const payload: ExportableProjectData = {
    site: manifest.site,
    scenarios: manifest.scenarios,
    activeScenarioId: manifest.activeScenarioId,
    customSpecies: manifest.customSpecies,
    settings: manifest.settings,
  };

  return { payload, manifest, assets };
}

/**
 * Triggers a browser download for a Blob with the specified filename.
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }, 1000);
}

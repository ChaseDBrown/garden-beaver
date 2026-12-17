import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { DesignScenario, PlantSpecies, SiteBase } from '../types/domain';
import {
  collectReferencedAssetIds,
  DEFAULT_DB_NAME,
  loadAssetBlob,
  loadProjectRecord,
  pruneUnusedAssets,
  saveAssetBlob,
  saveProjectRecord,
  type PersistedProjectRecord,
  type PersistedProjectSettings,
} from './persistence';

export const ARCHIVE_FORMAT_ID = 'gardenbeaver-archive' as const;
export const ARCHIVE_SCHEMA_VERSION = 1 as const;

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
  dbName?: string;
  assetBlobs?: Readonly<Record<string, Blob>>;
}

export interface ImportArchiveOptions {
  dbName?: string;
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

async function readBlobAsUint8Array(blob: Blob): Promise<Uint8Array> {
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
export async function exportProjectArchiveBytes(
  projectData: ExportableProjectData,
  options: ExportArchiveOptions = {},
): Promise<Uint8Array> {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;
  const assetIds = Array.from(collectReferencedAssetIds(projectData.site));

  const zipEntries: Zippable = {};
  const assetManifest: Record<string, ArchiveAssetManifestEntry> = {};

  for (const assetId of assetIds) {
    const blob =
      options.assetBlobs?.[assetId] ?? (await loadAssetBlob(assetId, { dbName }));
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
export async function exportProjectArchiveBlob(
  projectData: ExportableProjectData,
  options: ExportArchiveOptions = {},
): Promise<Blob> {
  const bytes = await exportProjectArchiveBytes(projectData, options);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: 'application/zip' });
}

function validateArchiveManifest(parsed: unknown): ProjectArchiveManifest {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid .gardenbeaver archive: project.json is not an object.');
  }
  const candidate = parsed as Partial<ProjectArchiveManifest>;
  if (
    candidate.format !== ARCHIVE_FORMAT_ID ||
    candidate.schemaVersion !== ARCHIVE_SCHEMA_VERSION
  ) {
    throw new Error('Invalid .gardenbeaver archive: unsupported format or schema version.');
  }
  if (!candidate.site || typeof candidate.site !== 'object') {
    throw new Error('Invalid .gardenbeaver archive: missing SiteBase data.');
  }
  if (!Array.isArray(candidate.scenarios) || candidate.scenarios.length === 0) {
    throw new Error('Invalid .gardenbeaver archive: at least one Design Scenario is required.');
  }
  if (!candidate.settings || typeof candidate.settings !== 'object') {
    throw new Error('Invalid .gardenbeaver archive: missing project settings.');
  }
  return {
    format: ARCHIVE_FORMAT_ID,
    schemaVersion: ARCHIVE_SCHEMA_VERSION,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    site: candidate.site,
    scenarios: candidate.scenarios,
    activeScenarioId:
      typeof candidate.activeScenarioId === 'string' &&
      candidate.scenarios.some((sc) => sc.id === candidate.activeScenarioId)
        ? candidate.activeScenarioId
        : candidate.scenarios[0]!.id,
    customSpecies: Array.isArray(candidate.customSpecies) ? candidate.customSpecies : [],
    settings: candidate.settings,
    assets: candidate.assets && typeof candidate.assets === 'object' ? candidate.assets : {},
  };
}

/**
 * Unpacks a `.gardenbeaver` ZIP archive, persists the project record and raw binary
 * assets into IndexedDB, prunes stale assets, and returns the hydrated PersistedProjectRecord.
 */
export async function importProjectArchiveBytes(
  archiveBytes: Uint8Array,
  options: ImportArchiveOptions = {},
): Promise<ImportedProjectArchive> {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(archiveBytes);
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Unable to read .gardenbeaver ZIP archive: ${err.message}`
        : 'Unable to read .gardenbeaver ZIP archive.',
    );
  }

  const projectJsonBytes = entries['project.json'];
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
  const importedAssetIds: string[] = [];

  for (const [assetId, meta] of Object.entries(manifest.assets)) {
    if (!meta?.path) continue;
    const rawBytes = entries[meta.path];
    if (!rawBytes) continue;
    const buffer = rawBytes.buffer.slice(
      rawBytes.byteOffset,
      rawBytes.byteOffset + rawBytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buffer], { type: meta.mimeType || 'application/octet-stream' });
    await saveAssetBlob(assetId, blob, { dbName });
    importedAssetIds.push(assetId);
  }

  const payload: ExportableProjectData = {
    site: manifest.site,
    scenarios: manifest.scenarios,
    activeScenarioId: manifest.activeScenarioId,
    customSpecies: manifest.customSpecies,
    settings: manifest.settings,
  };

  await saveProjectRecord(payload, { dbName });
  await pruneUnusedAssets(manifest.site, { dbName });

  const stored = await loadProjectRecord({ dbName });
  const record: PersistedProjectRecord = stored ?? {
    id: 'active-project',
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    ...payload,
  };

  return { record, importedAssetIds };
}

/**
 * Imports a `.gardenbeaver` File or Blob into IndexedDB.
 */
export async function importProjectArchiveFile(
  file: Blob,
  options: ImportArchiveOptions = {},
): Promise<ImportedProjectArchive> {
  const bytes = await readBlobAsUint8Array(file);
  return importProjectArchiveBytes(bytes, options);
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

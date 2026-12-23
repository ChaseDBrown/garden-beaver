import type { SiteBase } from '../types/domain';
import {
  ACTIVE_PROJECT_KEY,
  blobToArrayBuffer,
  collectReferencedAssetIds,
  createDefaultStorageAdapter,
  createIndexedDbStorageAdapter,
  createMemoryStorageAdapter,
  type PersistedAssetRecord,
  type PersistedProjectRecord,
  type PersistedProjectSettings,
  type StorageAdapter,
} from './persistence';
import {
  buildArchiveFileName,
  packProjectArchiveBlob,
  packProjectArchiveBytes,
  readBlobAsUint8Array,
  triggerBlobDownload,
  unpackProjectArchiveBytes,
  type ArchiveValidationOptions,
  type ExportableProjectData,
  type ExportArchiveOptions,
  type ImportedProjectArchive,
} from './projectArchive';

export {
  buildArchiveFileName,
  createIndexedDbStorageAdapter,
  createMemoryStorageAdapter,
  triggerBlobDownload,
  type ArchiveValidationOptions,
  type ExportableProjectData,
  type ExportArchiveOptions,
  type ImportedProjectArchive,
  type PersistedProjectRecord,
  type PersistedProjectSettings,
  type StorageAdapter,
};

export interface ProjectStorage {
  loadProject(): Promise<PersistedProjectRecord | null>;
  saveProject(projectData: ExportableProjectData): Promise<void>;
  saveAsset(assetId: string, blob: Blob): Promise<string | undefined>;
  loadAsset(assetId: string): Promise<Blob | null>;
  exportArchiveBytes(
    projectData: ExportableProjectData,
    options?: ExportArchiveOptions,
  ): Promise<Uint8Array>;
  exportArchive(
    projectData: ExportableProjectData,
    options?: ExportArchiveOptions,
  ): Promise<Blob>;
  importArchive(
    input: Blob | Uint8Array,
    options?: ArchiveValidationOptions,
  ): Promise<ImportedProjectArchive>;
  subscribeAssetUrls(
    site: SiteBase,
    listener: (urls: Readonly<Record<string, string>>) => void,
  ): () => void;
  refreshAssetUrls(): void;
  clear(): Promise<void>;
}

function createObjectUrlSafe(blob: Blob): string | undefined {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return undefined;
  }
  return URL.createObjectURL(blob);
}

function revokeObjectUrlSafe(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

function collectDisplayAssetIds(site: SiteBase): string[] {
  const ids: string[] = [];
  if (site.propertySurvey?.assetId) {
    ids.push(site.propertySurvey.assetId);
  }
  if (site.propertySurvey?.croppedAssetId) {
    ids.push(site.propertySurvey.croppedAssetId);
  }
  for (const photo of site.sitePhotos) {
    if (photo.assetId) {
      ids.push(photo.assetId);
    }
  }
  return ids;
}

interface AssetSubscriber {
  site: SiteBase;
  listener: (urls: Readonly<Record<string, string>>) => void;
}

export function createProjectStorage(
  adapter: StorageAdapter = createDefaultStorageAdapter(),
): ProjectStorage {
  const urlCache = new Map<string, string>();
  const pendingLoads = new Set<string>();
  const subscribers = new Map<symbol, AssetSubscriber>();
  let generation = 0;

  const buildSnapshotForSite = (site: SiteBase): Record<string, string> => {
    const snapshot: Record<string, string> = {};
    for (const assetId of collectDisplayAssetIds(site)) {
      const url = urlCache.get(assetId);
      if (url) {
        snapshot[assetId] = url;
      }
    }
    return snapshot;
  };

  const notifyAllSubscribers = (): void => {
    for (const sub of subscribers.values()) {
      sub.listener(buildSnapshotForSite(sub.site));
    }
  };

  const loadAsset = async (assetId: string): Promise<Blob | null> => {
    const record = await adapter.loadAssetRecord(assetId);
    if (!record) return null;
    return new Blob([record.bytes], { type: record.mimeType });
  };

  const saveAssetRecordInternal = async (assetId: string, blob: Blob): Promise<void> => {
    const bytes = await blobToArrayBuffer(blob);
    const record: PersistedAssetRecord = {
      id: assetId,
      mimeType: blob.type || 'application/octet-stream',
      bytes,
      updatedAt: new Date().toISOString(),
    };
    await adapter.saveAssetRecord(record);
  };

  const pruneUnusedAssets = async (site: SiteBase): Promise<void> => {
    const referenced = collectReferencedAssetIds(site);
    const allKeys = await adapter.listAssetKeys();
    for (const key of allKeys) {
      if (!referenced.has(key)) {
        await adapter.deleteAssetRecord(key);
      }
    }
  };

  const reconcileAssetUrls = (): void => {
    const neededUnion = new Set<string>();
    for (const sub of subscribers.values()) {
      for (const id of collectDisplayAssetIds(sub.site)) {
        neededUnion.add(id);
      }
    }

    // Revoke object URLs no longer needed by any active subscriber
    for (const [assetId, url] of urlCache.entries()) {
      if (!neededUnion.has(assetId)) {
        revokeObjectUrlSafe(url);
        urlCache.delete(assetId);
      }
    }

    // Load any missing referenced assets
    const activeGen = generation;
    for (const assetId of neededUnion) {
      if (urlCache.has(assetId) || pendingLoads.has(assetId)) {
        continue;
      }
      pendingLoads.add(assetId);
      void loadAsset(assetId)
        .then((blob) => {
          pendingLoads.delete(assetId);
          if (activeGen !== generation || !blob) return;
          const objectUrl = createObjectUrlSafe(blob);
          if (!objectUrl) return;
          const prev = urlCache.get(assetId);
          if (prev) {
            revokeObjectUrlSafe(prev);
          }
          urlCache.set(assetId, objectUrl);
          notifyAllSubscribers();
        })
        .catch(() => {
          pendingLoads.delete(assetId);
        });
    }
  };

  const refreshAssetUrls = (): void => {
    generation += 1;
    for (const url of urlCache.values()) {
      revokeObjectUrlSafe(url);
    }
    urlCache.clear();
    pendingLoads.clear();
    notifyAllSubscribers();
    if (subscribers.size > 0) {
      reconcileAssetUrls();
    }
  };

  return {
    async loadProject(): Promise<PersistedProjectRecord | null> {
      return adapter.loadProjectRecord();
    },

    async saveProject(projectData: ExportableProjectData): Promise<void> {
      const record: PersistedProjectRecord = {
        id: ACTIVE_PROJECT_KEY,
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        ...projectData,
      };
      await adapter.saveProjectRecord(record);
      await pruneUnusedAssets(projectData.site);
    },

    async saveAsset(assetId: string, blob: Blob): Promise<string | undefined> {
      await saveAssetRecordInternal(assetId, blob);
      const existing = urlCache.get(assetId);
      if (existing) {
        revokeObjectUrlSafe(existing);
      }
      const nextUrl = createObjectUrlSafe(blob);
      if (nextUrl) {
        urlCache.set(assetId, nextUrl);
        notifyAllSubscribers();
      }
      return nextUrl;
    },

    loadAsset,

    async exportArchiveBytes(
      projectData: ExportableProjectData,
      options: ExportArchiveOptions = {},
    ): Promise<Uint8Array> {
      return packProjectArchiveBytes(projectData, loadAsset, options);
    },

    async exportArchive(
      projectData: ExportableProjectData,
      options: ExportArchiveOptions = {},
    ): Promise<Blob> {
      return packProjectArchiveBlob(projectData, loadAsset, options);
    },

    async importArchive(
      input: Blob | Uint8Array,
      options: ArchiveValidationOptions = {},
    ): Promise<ImportedProjectArchive> {
      const bytes = input instanceof Uint8Array ? input : await readBlobAsUint8Array(input);
      const { payload, assets } = unpackProjectArchiveBytes(bytes, options);

      const importedAssetIds: string[] = [];
      for (const { assetId, blob } of assets) {
        await saveAssetRecordInternal(assetId, blob);
        importedAssetIds.push(assetId);
      }

      const record: PersistedProjectRecord = {
        id: ACTIVE_PROJECT_KEY,
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        ...payload,
      };
      await adapter.saveProjectRecord(record);
      await pruneUnusedAssets(payload.site);

      refreshAssetUrls();

      const stored = await adapter.loadProjectRecord();
      return {
        record: stored ?? record,
        importedAssetIds,
      };
    },

    subscribeAssetUrls(
      site: SiteBase,
      listener: (urls: Readonly<Record<string, string>>) => void,
    ): () => void {
      const id = Symbol('asset-url-subscriber');
      subscribers.set(id, { site, listener });
      reconcileAssetUrls();
      listener(buildSnapshotForSite(site));

      return () => {
        subscribers.delete(id);
        queueMicrotask(() => {
          if (subscribers.size === 0) {
            for (const url of urlCache.values()) {
              revokeObjectUrlSafe(url);
            }
            urlCache.clear();
            pendingLoads.clear();
          } else {
            reconcileAssetUrls();
          }
        });
      };
    },

    refreshAssetUrls,

    async clear(): Promise<void> {
      await adapter.clear();
      refreshAssetUrls();
    },
  };
}

export const projectStorage: ProjectStorage = createProjectStorage();

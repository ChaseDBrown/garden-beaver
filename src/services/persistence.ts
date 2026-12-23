import type {
  ClearanceSettings,
  DesignScenario,
  PlantSpecies,
  SiteBase,
  UnitSystem,
  WorkflowTab,
} from '../types/domain';

export const DEFAULT_DB_NAME = 'garden-beaver-db';
const DB_VERSION = 1;
const PROJECT_STORE = 'projects';
const ASSET_STORE = 'assets';
export const ACTIVE_PROJECT_KEY = 'active-project';

export interface PersistedProjectSettings {
  units: UnitSystem;
  activeTab: WorkflowTab;
  siteReviewComplete: boolean;
  snapToGrid: boolean;
  gridStepFt: number;
  clearanceSettings?: ClearanceSettings;
}

export interface PersistedProjectRecord {
  id: string;
  schemaVersion: 1;
  updatedAt: string;
  site: SiteBase;
  scenarios: DesignScenario[];
  activeScenarioId: string;
  customSpecies?: PlantSpecies[];
  settings: PersistedProjectSettings;
}

export interface PersistedAssetRecord {
  id: string;
  mimeType: string;
  bytes: ArrayBuffer;
  updatedAt: string;
}

export interface StorageAdapter {
  loadProjectRecord(): Promise<PersistedProjectRecord | null>;
  saveProjectRecord(record: PersistedProjectRecord): Promise<void>;
  loadAssetRecord(assetId: string): Promise<PersistedAssetRecord | null>;
  saveAssetRecord(record: PersistedAssetRecord): Promise<void>;
  deleteAssetRecord(assetId: string): Promise<void>;
  listAssetKeys(): Promise<string[]>;
  clear(): Promise<void>;
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof globalThis.indexedDB === 'undefined') {
    return null;
  }
  return globalThis.indexedDB;
}

function openProjectDatabase(dbName = DEFAULT_DB_NAME): Promise<IDBDatabase | null> {
  const idb = getIndexedDbFactory();
  if (!idb) return Promise.resolve(null);

  return new Promise((resolve, reject) => {
    const request = idb.open(dbName, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) {
        db.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(ASSET_STORE)) {
        db.createObjectStore(ASSET_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function runRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function awaitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Expected ArrayBuffer from FileReader.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob.'));
    reader.readAsArrayBuffer(blob);
  });
}

export function collectReferencedAssetIds(site: SiteBase): Set<string> {
  const ids = new Set<string>();
  if (site.propertySurvey?.assetId) {
    ids.add(site.propertySurvey.assetId);
  }
  if (site.propertySurvey?.pdfAssetId) {
    ids.add(site.propertySurvey.pdfAssetId);
  }
  if (site.propertySurvey?.croppedAssetId) {
    ids.add(site.propertySurvey.croppedAssetId);
  }
  for (const photo of site.sitePhotos) {
    if (photo.assetId) {
      ids.add(photo.assetId);
    }
  }
  return ids;
}

export function createIndexedDbStorageAdapter(dbName = DEFAULT_DB_NAME): StorageAdapter {
  return {
    async loadProjectRecord(): Promise<PersistedProjectRecord | null> {
      const db = await openProjectDatabase(dbName);
      if (!db) return null;

      try {
        const tx = db.transaction(PROJECT_STORE, 'readonly');
        const result = await runRequest<PersistedProjectRecord | undefined>(
          tx.objectStore(PROJECT_STORE).get(ACTIVE_PROJECT_KEY) as IDBRequest<
            PersistedProjectRecord | undefined
          >,
        );
        return result ?? null;
      } finally {
        db.close();
      }
    },

    async saveProjectRecord(record: PersistedProjectRecord): Promise<void> {
      const db = await openProjectDatabase(dbName);
      if (!db) return;

      try {
        const tx = db.transaction(PROJECT_STORE, 'readwrite');
        tx.objectStore(PROJECT_STORE).put(record);
        await awaitTransaction(tx);
      } finally {
        db.close();
      }
    },

    async loadAssetRecord(assetId: string): Promise<PersistedAssetRecord | null> {
      const db = await openProjectDatabase(dbName);
      if (!db) return null;

      try {
        const tx = db.transaction(ASSET_STORE, 'readonly');
        const result = await runRequest<PersistedAssetRecord | undefined>(
          tx.objectStore(ASSET_STORE).get(assetId) as IDBRequest<PersistedAssetRecord | undefined>,
        );
        return result ?? null;
      } finally {
        db.close();
      }
    },

    async saveAssetRecord(record: PersistedAssetRecord): Promise<void> {
      const db = await openProjectDatabase(dbName);
      if (!db) return;

      try {
        const tx = db.transaction(ASSET_STORE, 'readwrite');
        tx.objectStore(ASSET_STORE).put(record);
        await awaitTransaction(tx);
      } finally {
        db.close();
      }
    },

    async deleteAssetRecord(assetId: string): Promise<void> {
      const db = await openProjectDatabase(dbName);
      if (!db) return;

      try {
        const tx = db.transaction(ASSET_STORE, 'readwrite');
        tx.objectStore(ASSET_STORE).delete(assetId);
        await awaitTransaction(tx);
      } finally {
        db.close();
      }
    },

    async listAssetKeys(): Promise<string[]> {
      const db = await openProjectDatabase(dbName);
      if (!db) return [];

      try {
        const tx = db.transaction(ASSET_STORE, 'readonly');
        const keys = await runRequest<IDBValidKey[]>(tx.objectStore(ASSET_STORE).getAllKeys());
        return keys.filter((key): key is string => typeof key === 'string');
      } finally {
        db.close();
      }
    },

    async clear(): Promise<void> {
      const db = await openProjectDatabase(dbName);
      if (!db) return;

      try {
        const tx = db.transaction([PROJECT_STORE, ASSET_STORE], 'readwrite');
        tx.objectStore(PROJECT_STORE).clear();
        tx.objectStore(ASSET_STORE).clear();
        await awaitTransaction(tx);
      } finally {
        db.close();
      }
    },
  };
}

export function createMemoryStorageAdapter(): StorageAdapter {
  let projectRecord: PersistedProjectRecord | null = null;
  const assets = new Map<string, PersistedAssetRecord>();

  return {
    async loadProjectRecord(): Promise<PersistedProjectRecord | null> {
      return projectRecord ? structuredClone(projectRecord) : null;
    },

    async saveProjectRecord(record: PersistedProjectRecord): Promise<void> {
      projectRecord = structuredClone(record);
    },

    async loadAssetRecord(assetId: string): Promise<PersistedAssetRecord | null> {
      const existing = assets.get(assetId);
      if (!existing) return null;
      return {
        ...existing,
        bytes: existing.bytes.slice(0),
      };
    },

    async saveAssetRecord(record: PersistedAssetRecord): Promise<void> {
      assets.set(record.id, {
        ...record,
        bytes: record.bytes.slice(0),
      });
    },

    async deleteAssetRecord(assetId: string): Promise<void> {
      assets.delete(assetId);
    },

    async listAssetKeys(): Promise<string[]> {
      return Array.from(assets.keys());
    },

    async clear(): Promise<void> {
      projectRecord = null;
      assets.clear();
    },
  };
}

export function createDefaultStorageAdapter(): StorageAdapter {
  return getIndexedDbFactory() ? createIndexedDbStorageAdapter() : createMemoryStorageAdapter();
}

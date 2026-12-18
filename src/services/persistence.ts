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
const ACTIVE_PROJECT_KEY = 'active-project';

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

interface PersistedAssetRecord {
  id: string;
  mimeType: string;
  bytes: ArrayBuffer;
  updatedAt: string;
}

export interface PersistenceOptions {
  dbName?: string;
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

export async function saveProjectRecord(
  projectData: Omit<PersistedProjectRecord, 'id' | 'schemaVersion' | 'updatedAt'>,
  options: PersistenceOptions = {},
): Promise<void> {
  const db = await openProjectDatabase(options.dbName);
  if (!db) return;

  try {
    const record: PersistedProjectRecord = {
      id: ACTIVE_PROJECT_KEY,
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      ...projectData,
    };
    const tx = db.transaction(PROJECT_STORE, 'readwrite');
    tx.objectStore(PROJECT_STORE).put(record);
    await awaitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function loadProjectRecord(
  options: PersistenceOptions = {},
): Promise<PersistedProjectRecord | null> {
  const db = await openProjectDatabase(options.dbName);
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
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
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

export async function saveAssetBlob(
  assetId: string,
  blob: Blob,
  options: PersistenceOptions = {},
): Promise<void> {
  const bytes = await blobToArrayBuffer(blob);
  const db = await openProjectDatabase(options.dbName);
  if (!db) return;

  try {
    const record: PersistedAssetRecord = {
      id: assetId,
      mimeType: blob.type || 'application/octet-stream',
      bytes,
      updatedAt: new Date().toISOString(),
    };
    const tx = db.transaction(ASSET_STORE, 'readwrite');
    tx.objectStore(ASSET_STORE).put(record);
    await awaitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function loadAssetBlob(
  assetId: string,
  options: PersistenceOptions = {},
): Promise<Blob | null> {
  const db = await openProjectDatabase(options.dbName);
  if (!db) return null;

  try {
    const tx = db.transaction(ASSET_STORE, 'readonly');
    const result = await runRequest<PersistedAssetRecord | undefined>(
      tx.objectStore(ASSET_STORE).get(assetId) as IDBRequest<PersistedAssetRecord | undefined>,
    );
    if (!result) return null;
    return new Blob([result.bytes], { type: result.mimeType });
  } finally {
    db.close();
  }
}

export async function deleteAssetBlob(
  assetId: string,
  options: PersistenceOptions = {},
): Promise<void> {
  const db = await openProjectDatabase(options.dbName);
  if (!db) return;

  try {
    const tx = db.transaction(ASSET_STORE, 'readwrite');
    tx.objectStore(ASSET_STORE).delete(assetId);
    await awaitTransaction(tx);
  } finally {
    db.close();
  }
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

export async function pruneUnusedAssets(
  site: SiteBase,
  options: PersistenceOptions = {},
): Promise<void> {
  const db = await openProjectDatabase(options.dbName);
  if (!db) return;

  const referenced = collectReferencedAssetIds(site);

  try {
    const tx = db.transaction(ASSET_STORE, 'readwrite');
    const store = tx.objectStore(ASSET_STORE);
    const allKeys = await runRequest<IDBValidKey[]>(store.getAllKeys());
    for (const key of allKeys) {
      if (typeof key === 'string' && !referenced.has(key)) {
        store.delete(key);
      }
    }
    await awaitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function clearProjectDb(options: PersistenceOptions = {}): Promise<void> {
  const db = await openProjectDatabase(options.dbName);
  if (!db) return;

  try {
    const tx = db.transaction([PROJECT_STORE, ASSET_STORE], 'readwrite');
    tx.objectStore(PROJECT_STORE).clear();
    tx.objectStore(ASSET_STORE).clear();
    await awaitTransaction(tx);
  } finally {
    db.close();
  }
}

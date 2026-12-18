import type { StorageKey } from '../constants/storageKeys';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'> &
  Partial<Pick<Storage, 'removeItem'>>;

const inMemoryFallback = new Map<StorageKey, string>();

function resolveStorage(storage?: StorageLike): StorageLike | null {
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

/** Read a value from browser storage (or the in-memory fallback when unavailable). */
export function readStorageItem(key: StorageKey, storage?: StorageLike): string | null {
  const target = resolveStorage(storage);
  if (target) {
    try {
      return target.getItem(key);
    } catch {
      return inMemoryFallback.get(key) ?? null;
    }
  }
  return inMemoryFallback.get(key) ?? null;
}

/** Persist a value to browser storage with an in-memory fallback if storage is blocked. */
export function writeStorageItem(
  key: StorageKey,
  value: string,
  storage?: StorageLike,
): void {
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(key, value);
      return;
    } catch {
      // Fall back to in-memory map if quota/security blocks localStorage
    }
  }
  inMemoryFallback.set(key, value);
}

/** Remove a value from both in-memory fallback and browser storage. */
export function removeStorageItem(key: StorageKey, storage?: StorageLike): void {
  inMemoryFallback.delete(key);
  const target = resolveStorage(storage);
  if (target && typeof target.removeItem === 'function') {
    try {
      target.removeItem(key);
    } catch {
      // Ignore restricted storage access
    }
  }
}

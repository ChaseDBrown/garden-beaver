import { describe, expect, it } from 'vitest';
import { CANVAS_VIEW_PREFS_STORAGE_KEY } from '../constants/storageKeys';
import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
  type StorageLike,
} from './storage';

function createMockStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('typed storage helper and test localStorage shim', () => {
  it('provides a working global localStorage in test setup', () => {
    expect(typeof globalThis.localStorage.getItem).toBe('function');
    globalThis.localStorage.setItem(CANVAS_VIEW_PREFS_STORAGE_KEY, '{"ok":true}');
    expect(globalThis.localStorage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBe('{"ok":true}');
    globalThis.localStorage.clear();
    expect(globalThis.localStorage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBeNull();
  });

  it('reads, writes, and removes items through StorageLike', () => {
    const storage = createMockStorage();
    expect(readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage)).toBeNull();

    writeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, 'saved-value', storage);
    expect(readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage)).toBe('saved-value');

    removeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage);
    expect(readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage)).toBeNull();
  });

  it('falls back to in-memory map when storage throws', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };

    writeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, 'fallback-val', broken);
    expect(readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, broken)).toBe('fallback-val');

    removeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, broken);
    expect(readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, broken)).toBeNull();
  });
});

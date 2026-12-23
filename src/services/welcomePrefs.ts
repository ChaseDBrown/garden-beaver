import { WELCOME_PREFS_STORAGE_KEY } from '../constants/storageKeys';
import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
  type StorageLike,
} from '../utils/storage';

/** Returns true when the user has already dismissed the first-load Welcome card. */
export function isWelcomeDismissed(storage?: StorageLike): boolean {
  return readStorageItem(WELCOME_PREFS_STORAGE_KEY, storage) === '1';
}

/** Persist that the user has dismissed the first-load Welcome card. */
export function markWelcomeDismissed(storage?: StorageLike): void {
  writeStorageItem(WELCOME_PREFS_STORAGE_KEY, '1', storage);
}

/** Clear the persisted Welcome dismissal flag (useful for tests/reset). */
export function clearWelcomeDismissed(storage?: StorageLike): void {
  removeStorageItem(WELCOME_PREFS_STORAGE_KEY, storage);
}

import { CANVAS_VIEW_PREFS_STORAGE_KEY } from '../constants/storageKeys';

export interface CanvasViewPrefs {
  showSunMap: boolean;
  showSlopeZones: boolean;
  showPlantLabels: boolean;
  showStructureLabels: boolean;
  showAreaLabels: boolean;
}

export const DEFAULT_CANVAS_VIEW_PREFS: CanvasViewPrefs = {
  showSunMap: true,
  showSlopeZones: true,
  showPlantLabels: false,
  showStructureLabels: false,
  showAreaLabels: false,
};

const inMemoryPrefsFallback = new Map<string, string>();

function resolveBrowserStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>,
): (Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>) | null {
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

/** Load persisted canvas overlay and label visibility preferences. */
export function loadCanvasViewPrefs(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): CanvasViewPrefs {
  const defaults = { ...DEFAULT_CANVAS_VIEW_PREFS };
  const target = resolveBrowserStorage(storage);
  const raw = target
    ? (() => {
        try {
          return target.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY);
        } catch {
          return null;
        }
      })()
    : (inMemoryPrefsFallback.get(CANVAS_VIEW_PREFS_STORAGE_KEY) ?? null);

  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw) as Partial<CanvasViewPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      showSunMap:
        typeof parsed.showSunMap === 'boolean' ? parsed.showSunMap : defaults.showSunMap,
      showSlopeZones:
        typeof parsed.showSlopeZones === 'boolean'
          ? parsed.showSlopeZones
          : defaults.showSlopeZones,
      showPlantLabels:
        typeof parsed.showPlantLabels === 'boolean'
          ? parsed.showPlantLabels
          : defaults.showPlantLabels,
      showStructureLabels:
        typeof parsed.showStructureLabels === 'boolean'
          ? parsed.showStructureLabels
          : defaults.showStructureLabels,
      showAreaLabels:
        typeof parsed.showAreaLabels === 'boolean'
          ? parsed.showAreaLabels
          : defaults.showAreaLabels,
    };
  } catch {
    return defaults;
  }
}

/** Persist canvas overlay and label visibility preferences. */
export function saveCanvasViewPrefs(
  prefs: CanvasViewPrefs,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const serialized = JSON.stringify(prefs);
  const target = resolveBrowserStorage(storage);
  if (target) {
    try {
      target.setItem(CANVAS_VIEW_PREFS_STORAGE_KEY, serialized);
      return;
    } catch {
      // Fall back to in-memory map if quota/security blocks localStorage
    }
  }
  inMemoryPrefsFallback.set(CANVAS_VIEW_PREFS_STORAGE_KEY, serialized);
}

/** Reset persisted canvas overlay and label visibility preferences. */
export function clearCanvasViewPrefs(
  storage?: Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>,
): void {
  inMemoryPrefsFallback.delete(CANVAS_VIEW_PREFS_STORAGE_KEY);
  const target = resolveBrowserStorage(storage);
  if (target && typeof target.removeItem === 'function') {
    try {
      target.removeItem(CANVAS_VIEW_PREFS_STORAGE_KEY);
    } catch {
      // Ignore restricted storage access
    }
  }
}

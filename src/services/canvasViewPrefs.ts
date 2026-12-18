import { CANVAS_VIEW_PREFS_STORAGE_KEY } from '../constants/storageKeys';
import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
  type StorageLike,
} from '../utils/storage';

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

/** Load persisted canvas overlay and label visibility preferences. */
export function loadCanvasViewPrefs(storage?: StorageLike): CanvasViewPrefs {
  const defaults = { ...DEFAULT_CANVAS_VIEW_PREFS };
  const raw = readStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage);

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
export function saveCanvasViewPrefs(prefs: CanvasViewPrefs, storage?: StorageLike): void {
  writeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, JSON.stringify(prefs), storage);
}

/** Reset persisted canvas overlay and label visibility preferences. */
export function clearCanvasViewPrefs(storage?: StorageLike): void {
  removeStorageItem(CANVAS_VIEW_PREFS_STORAGE_KEY, storage);
}

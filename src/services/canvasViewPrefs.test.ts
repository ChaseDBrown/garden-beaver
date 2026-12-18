import { beforeEach, describe, expect, it } from 'vitest';
import { CANVAS_VIEW_PREFS_STORAGE_KEY } from '../constants/storageKeys';
import {
  clearCanvasViewPrefs,
  DEFAULT_CANVAS_VIEW_PREFS,
  loadCanvasViewPrefs,
  saveCanvasViewPrefs,
} from './canvasViewPrefs';

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('canvasViewPrefs', () => {
  beforeEach(() => {
    clearCanvasViewPrefs();
  });

  it('returns default preferences when storage is empty', () => {
    const storage = createMockStorage();
    expect(loadCanvasViewPrefs(storage)).toEqual(DEFAULT_CANVAS_VIEW_PREFS);
    expect(loadCanvasViewPrefs()).toEqual(DEFAULT_CANVAS_VIEW_PREFS);
  });

  it('persists and reloads updated preferences', () => {
    const storage = createMockStorage();
    const next = {
      showSunMap: false,
      showSlopeZones: false,
      showPlantLabels: true,
      showStructureLabels: true,
      showAreaLabels: false,
    };
    saveCanvasViewPrefs(next, storage);
    expect(storage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBeTruthy();
    expect(loadCanvasViewPrefs(storage)).toEqual(next);

    saveCanvasViewPrefs(next);
    expect(loadCanvasViewPrefs()).toEqual(next);
  });

  it('falls back safely on malformed or partial JSON', () => {
    const storage = createMockStorage();
    storage.setItem(CANVAS_VIEW_PREFS_STORAGE_KEY, '{not-json');
    expect(loadCanvasViewPrefs(storage)).toEqual(DEFAULT_CANVAS_VIEW_PREFS);

    storage.setItem(
      CANVAS_VIEW_PREFS_STORAGE_KEY,
      JSON.stringify({ showPlantLabels: true, showSunMap: 'yes' }),
    );
    expect(loadCanvasViewPrefs(storage)).toEqual({
      ...DEFAULT_CANVAS_VIEW_PREFS,
      showPlantLabels: true,
    });
  });
});

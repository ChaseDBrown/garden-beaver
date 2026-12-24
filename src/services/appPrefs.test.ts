import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CANVAS_VIEW_PREFS_STORAGE_KEY,
  clearAllAppPrefs,
  clearCanvasViewPrefs,
  clearWelcomeDismissed,
  DEFAULT_BYOK_MODELS,
  DEFAULT_CANVAS_VIEW_PREFS,
  formatVisionProviderSummary,
  getDefaultVisionSettings,
  isWelcomeDismissed,
  loadCanvasViewPrefs,
  loadVisionSettings,
  markWelcomeDismissed,
  saveCanvasViewPrefs,
  saveVisionSettings,
  testVisionProvider,
  toProviderTargetConfig,
  VISION_SETTINGS_STORAGE_KEY,
  WELCOME_PREFS_STORAGE_KEY,
  type StorageLike,
} from './appPrefs';

function createMockStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('AppPrefs', () => {
  beforeEach(() => {
    clearAllAppPrefs();
  });

  it('provides a working global localStorage in test setup and falls back to in-memory map when storage throws', () => {
    expect(typeof globalThis.localStorage.getItem).toBe('function');
    globalThis.localStorage.setItem(CANVAS_VIEW_PREFS_STORAGE_KEY, '{"ok":true}');
    expect(globalThis.localStorage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBe('{"ok":true}');
    globalThis.localStorage.clear();
    expect(globalThis.localStorage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBeNull();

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

    markWelcomeDismissed(broken);
    expect(isWelcomeDismissed(broken)).toBe(true);

    clearWelcomeDismissed(broken);
    expect(isWelcomeDismissed(broken)).toBe(false);
  });

  it('persists and clears Welcome dismissal state through StorageLike', () => {
    const storage = createMockStorage();
    expect(isWelcomeDismissed(storage)).toBe(false);

    markWelcomeDismissed(storage);
    expect(storage.store.get(WELCOME_PREFS_STORAGE_KEY)).toBe('1');
    expect(isWelcomeDismissed(storage)).toBe(true);

    clearWelcomeDismissed(storage);
    expect(isWelcomeDismissed(storage)).toBe(false);
  });

  it('loads, saves, and validates CanvasViewPrefs with safe fallback on malformed or partial JSON', () => {
    const storage = createMockStorage();
    expect(loadCanvasViewPrefs(storage)).toEqual(DEFAULT_CANVAS_VIEW_PREFS);
    expect(loadCanvasViewPrefs()).toEqual(DEFAULT_CANVAS_VIEW_PREFS);

    const next = {
      showGrid: false,
      showSunMap: false,
      showSlopeZones: false,
      showRulers: false,
      showPlantLabels: true,
      showStructureLabels: true,
      showAreaLabels: false,
    };
    saveCanvasViewPrefs(next, storage);
    expect(storage.getItem(CANVAS_VIEW_PREFS_STORAGE_KEY)).toBeTruthy();
    expect(loadCanvasViewPrefs(storage)).toEqual(next);

    saveCanvasViewPrefs(next);
    expect(loadCanvasViewPrefs()).toEqual(next);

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

    clearCanvasViewPrefs(storage);
    expect(loadCanvasViewPrefs(storage)).toEqual(DEFAULT_CANVAS_VIEW_PREFS);
  });

  it('defaults Gemini to gemini-helium, migrates deprecated saved models, and preserves custom models', () => {
    expect(DEFAULT_BYOK_MODELS.gemini).toBe('gemini-helium');
    const storage = createMockStorage();

    for (const deprecatedModel of [
      'gemini-2.5-flash',
      'gemini-3.1-flash-lite',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
    ]) {
      const legacy = {
        ...getDefaultVisionSettings(),
        mode: 'byok' as const,
        byokProvider: 'gemini' as const,
        byokModels: {
          gemini: deprecatedModel,
          openai: 'gpt-4.1-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      };
      saveVisionSettings(legacy, storage);
      expect(storage.getItem(VISION_SETTINGS_STORAGE_KEY)).toBeTruthy();
      expect(loadVisionSettings(storage).byokModels.gemini).toBe('gemini-helium');
    }

    for (const supportedModel of ['gemini-helium', 'gemini-4-custom']) {
      const saved = {
        ...getDefaultVisionSettings(),
        mode: 'byok' as const,
        byokProvider: 'gemini' as const,
        byokModels: {
          gemini: supportedModel,
          openai: 'gpt-4.1-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      };
      saveVisionSettings(saved, storage);
      expect(loadVisionSettings(storage).byokModels.gemini).toBe(supportedModel);
    }
  });

  it('maps VisionSettings to ProviderTargetConfig, formats summaries, and tests provider connections', async () => {
    const defaults = getDefaultVisionSettings();
    expect(toProviderTargetConfig(defaults)).toEqual({ mode: 'offline-fixture' });
    expect(formatVisionProviderSummary(defaults)).toBe('Offline Fixture');

    const offlineTest = await testVisionProvider(defaults);
    expect(offlineTest.ok).toBe(true);
    expect(offlineTest.provider).toBe('offline-fixture');

    const localSettings = {
      ...defaults,
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };
    expect(toProviderTargetConfig(localSettings)).toEqual({
      mode: 'local-openai',
      endpointUrl: 'http://127.0.0.1:8080/v1',
      model: 'Qwen4-35B-A3B-GGUF',
    });
    expect(formatVisionProviderSummary(localSettings)).toBe('Local VLM · Qwen4-35B-A3B-GGUF');

    const byokSettings = {
      ...defaults,
      mode: 'byok' as const,
      byokProvider: 'anthropic' as const,
      byokApiKeys: { ...defaults.byokApiKeys, anthropic: 'sk-ant-test' },
    };
    expect(toProviderTargetConfig(byokSettings)).toEqual({
      mode: 'byok',
      byokProvider: 'anthropic',
      apiKey: 'sk-ant-test',
      model: DEFAULT_BYOK_MODELS.anthropic,
    });
    expect(formatVisionProviderSummary(byokSettings)).toBe('BYOK · Anthropic');

    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          provider: 'anthropic',
          model: DEFAULT_BYOK_MODELS.anthropic,
          latencyMs: 42,
          message: 'Connected.',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const okResult = await testVisionProvider(byokSettings, okFetch);
    expect(okResult).toEqual({
      ok: true,
      provider: 'anthropic',
      model: DEFAULT_BYOK_MODELS.anthropic,
      latencyMs: 42,
      message: 'Connected.',
    });

    const failingFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;

    const failResult = await testVisionProvider(localSettings, failingFetch);
    expect(failResult.ok).toBe(false);
    expect(failResult.message).toContain('ECONNREFUSED');
  });
});

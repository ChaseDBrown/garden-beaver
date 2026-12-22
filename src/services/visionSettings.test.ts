import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BYOK_MODELS,
  getDefaultVisionSettings,
  loadVisionSettings,
  VISION_SETTINGS_STORAGE_KEY,
} from './visionSettings';

describe('visionSettings', () => {
  it('defaults Gemini to gemini-helium, migrates legacy/removed saved models, and preserves custom models', () => {
    expect(DEFAULT_BYOK_MODELS.gemini).toBe('gemini-helium');

    const store = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
    };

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
        mode: 'byok',
        byokProvider: 'gemini',
        byokModels: {
          gemini: deprecatedModel,
          openai: 'gpt-4.1-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      };
      storage.setItem(VISION_SETTINGS_STORAGE_KEY, JSON.stringify(legacy));
      expect(loadVisionSettings(storage).byokModels.gemini).toBe('gemini-helium');
    }

    for (const supportedModel of ['gemini-helium', 'gemini-4-custom']) {
      const saved = {
        ...getDefaultVisionSettings(),
        mode: 'byok',
        byokProvider: 'gemini',
        byokModels: {
          gemini: supportedModel,
          openai: 'gpt-4.1-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      };
      storage.setItem(VISION_SETTINGS_STORAGE_KEY, JSON.stringify(saved));
      expect(loadVisionSettings(storage).byokModels.gemini).toBe(supportedModel);
    }
  });
});

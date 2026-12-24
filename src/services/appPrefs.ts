import {
  CANVAS_VIEW_PREFS_STORAGE_KEY,
  VISION_SETTINGS_STORAGE_KEY,
  WELCOME_PREFS_STORAGE_KEY,
  type StorageKey,
} from '../constants/storageKeys';
import type {
  ByokProvider,
  ProviderTargetConfig,
  VisionProviderMode,
} from './providerTransport';

export {
  CANVAS_VIEW_PREFS_STORAGE_KEY,
  VISION_SETTINGS_STORAGE_KEY,
  WELCOME_PREFS_STORAGE_KEY,
};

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

function readStorageItem(key: StorageKey, storage?: StorageLike): string | null {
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

function writeStorageItem(key: StorageKey, value: string, storage?: StorageLike): void {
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

function removeStorageItem(key: StorageKey, storage?: StorageLike): void {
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

// ---------------------------------------------------------------------------
// Welcome / Quick Tour preferences
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Canvas overlay & label visibility preferences
// ---------------------------------------------------------------------------

export interface CanvasViewPrefs {
  showGrid: boolean;
  showSunMap: boolean;
  showSlopeZones: boolean;
  showRulers: boolean;
  showPlantLabels: boolean;
  showStructureLabels: boolean;
  showAreaLabels: boolean;
}

export const DEFAULT_CANVAS_VIEW_PREFS: CanvasViewPrefs = {
  showGrid: true,
  showSunMap: true,
  showSlopeZones: true,
  showRulers: true,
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
      showGrid:
        typeof parsed.showGrid === 'boolean' ? parsed.showGrid : defaults.showGrid,
      showSunMap:
        typeof parsed.showSunMap === 'boolean' ? parsed.showSunMap : defaults.showSunMap,
      showSlopeZones:
        typeof parsed.showSlopeZones === 'boolean'
          ? parsed.showSlopeZones
          : defaults.showSlopeZones,
      showRulers:
        typeof parsed.showRulers === 'boolean'
          ? parsed.showRulers
          : defaults.showRulers,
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

// ---------------------------------------------------------------------------
// Vision extraction & BYOK provider preferences
// ---------------------------------------------------------------------------

export interface VisionSettings {
  mode: VisionProviderMode;
  localEndpointUrl: string;
  localModel: string;
  byokProvider: ByokProvider;
  byokApiKeys: Record<ByokProvider, string>;
  byokModels: Record<ByokProvider, string>;
}

export interface VisionTestResult {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs?: number;
  message: string;
}

export const DEFAULT_BYOK_MODELS: Record<ByokProvider, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

const DEPRECATED_GEMINI_MODELS: ReadonlySet<string> = new Set([
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
]);

export interface ByokModelPreset {
  id: string;
  label: string;
}

export const BYOK_MODEL_PRESETS: Partial<Record<ByokProvider, readonly ByokModelPreset[]>> = {
  gemini: [
    {
      id: 'gemini-helium',
      label: 'Gemini Helium — Default (best accuracy & efficiency)',
    },
  ],
};

export function getDefaultVisionSettings(): VisionSettings {
  return {
    mode: 'offline-fixture',
    localEndpointUrl: 'http://127.0.0.1:8080/v1',
    localModel: 'Qwen4-35B-A3B-GGUF',
    byokProvider: 'gemini',
    byokApiKeys: {
      gemini: '',
      openai: '',
      anthropic: '',
    },
    byokModels: { ...DEFAULT_BYOK_MODELS },
  };
}

export function loadVisionSettings(storage?: StorageLike): VisionSettings {
  const defaults = getDefaultVisionSettings();
  const raw = readStorageItem(VISION_SETTINGS_STORAGE_KEY, storage);

  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw) as Partial<VisionSettings>;
    const mode: VisionProviderMode =
      parsed.mode === 'local-openai' || parsed.mode === 'byok' || parsed.mode === 'offline-fixture'
        ? parsed.mode
        : defaults.mode;
    const byokProvider: ByokProvider =
      parsed.byokProvider === 'gemini' ||
      parsed.byokProvider === 'openai' ||
      parsed.byokProvider === 'anthropic'
        ? parsed.byokProvider
        : defaults.byokProvider;

    return {
      mode,
      localEndpointUrl:
        typeof parsed.localEndpointUrl === 'string' && parsed.localEndpointUrl.trim()
          ? parsed.localEndpointUrl
          : defaults.localEndpointUrl,
      localModel:
        typeof parsed.localModel === 'string' && parsed.localModel.trim()
          ? parsed.localModel
          : defaults.localModel,
      byokProvider,
      byokApiKeys: {
        gemini:
          typeof parsed.byokApiKeys?.gemini === 'string'
            ? parsed.byokApiKeys.gemini
            : defaults.byokApiKeys.gemini,
        openai:
          typeof parsed.byokApiKeys?.openai === 'string'
            ? parsed.byokApiKeys.openai
            : defaults.byokApiKeys.openai,
        anthropic:
          typeof parsed.byokApiKeys?.anthropic === 'string'
            ? parsed.byokApiKeys.anthropic
            : defaults.byokApiKeys.anthropic,
      },
      byokModels: {
        gemini: (() => {
          const savedGemini = parsed.byokModels?.gemini?.trim();
          if (!savedGemini || DEPRECATED_GEMINI_MODELS.has(savedGemini)) {
            return defaults.byokModels.gemini;
          }
          return savedGemini;
        })(),
        openai:
          typeof parsed.byokModels?.openai === 'string' && parsed.byokModels.openai.trim()
            ? parsed.byokModels.openai
            : defaults.byokModels.openai,
        anthropic:
          typeof parsed.byokModels?.anthropic === 'string' && parsed.byokModels.anthropic.trim()
            ? parsed.byokModels.anthropic
            : defaults.byokModels.anthropic,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveVisionSettings(settings: VisionSettings, storage?: StorageLike): void {
  writeStorageItem(VISION_SETTINGS_STORAGE_KEY, JSON.stringify(settings), storage);
}

export function clearVisionSettings(storage?: StorageLike): void {
  removeStorageItem(VISION_SETTINGS_STORAGE_KEY, storage);
}

export function toProviderTargetConfig(settings: VisionSettings): ProviderTargetConfig {
  if (settings.mode === 'offline-fixture') {
    return { mode: 'offline-fixture' };
  }
  if (settings.mode === 'local-openai') {
    return {
      mode: 'local-openai',
      endpointUrl: settings.localEndpointUrl,
      model: settings.localModel,
    };
  }
  return {
    mode: 'byok',
    byokProvider: settings.byokProvider,
    apiKey: settings.byokApiKeys[settings.byokProvider],
    model: settings.byokModels[settings.byokProvider],
  };
}

export function formatVisionProviderSummary(settings: VisionSettings): string {
  if (settings.mode === 'offline-fixture') {
    return 'Offline Fixture';
  }
  if (settings.mode === 'local-openai') {
    return `Local VLM · ${settings.localModel}`;
  }
  const names: Record<ByokProvider, string> = {
    gemini: 'Gemini',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
  };
  return `BYOK · ${names[settings.byokProvider]}`;
}

export async function testVisionProvider(
  settings: VisionSettings,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<VisionTestResult> {
  if (settings.mode === 'offline-fixture') {
    return {
      ok: true,
      provider: 'offline-fixture',
      model: 'deterministic-fixture-v1',
      latencyMs: 1,
      message: 'Offline deterministic fixture provider is ready.',
    };
  }

  const provider = toProviderTargetConfig(settings);
  try {
    const res = await fetchImpl('/api/vision/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      provider?: string;
      model?: string;
      latencyMs?: number;
      message?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        provider: json.provider ?? settings.mode,
        model: json.model ?? '',
        message: json.error?.message ?? `Provider connection failed (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      provider: json.provider ?? settings.mode,
      model: json.model ?? '',
      latencyMs: json.latencyMs,
      message: json.message ?? 'Connected successfully.',
    };
  } catch (err) {
    return {
      ok: false,
      provider: settings.mode,
      model:
        settings.mode === 'local-openai'
          ? settings.localModel
          : settings.byokModels[settings.byokProvider],
      message:
        err instanceof Error
          ? `Unable to reach local vision proxy: ${err.message}`
          : 'Unable to reach local vision proxy.',
    };
  }
}

export function clearAllAppPrefs(storage?: StorageLike): void {
  clearWelcomeDismissed(storage);
  clearCanvasViewPrefs(storage);
  clearVisionSettings(storage);
}

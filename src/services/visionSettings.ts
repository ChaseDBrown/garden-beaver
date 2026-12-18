import { VISION_SETTINGS_STORAGE_KEY } from '../constants/storageKeys';
import type {
  ByokProvider,
  ProviderTargetConfig,
  VisionProviderMode,
} from './visionProviders';

export { VISION_SETTINGS_STORAGE_KEY };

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

const inMemorySettingsFallback = new Map<string, string>();

export const DEFAULT_BYOK_MODELS: Record<ByokProvider, string> = {
  gemini: 'gemini-4-hydrogen',
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

export interface ByokModelPreset {
  id: string;
  label: string;
}

export const BYOK_MODEL_PRESETS: Partial<Record<ByokProvider, readonly ByokModelPreset[]>> = {
  gemini: [
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash-Lite — Lowest cost',
    },
    {
      id: 'gemini-3.8-flash',
      label: 'Gemini 3.8 Flash — Fast / balanced',
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen — Default (highest vision accuracy)',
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

function resolveBrowserStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): Pick<Storage, 'getItem' | 'setItem'> | null {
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

export function loadVisionSettings(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): VisionSettings {
  const defaults = getDefaultVisionSettings();
  const target = resolveBrowserStorage(storage);
  const raw = target
    ? (() => {
        try {
          return target.getItem(VISION_SETTINGS_STORAGE_KEY);
        } catch {
          return null;
        }
      })()
    : (inMemorySettingsFallback.get(VISION_SETTINGS_STORAGE_KEY) ?? null);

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
          if (
            !savedGemini ||
            savedGemini === 'gemini-2.5-flash' ||
            savedGemini === 'gemini-3.1-flash-lite' ||
            savedGemini === 'gemini-3.6-flash'
          ) {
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

export function saveVisionSettings(
  settings: VisionSettings,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const serialized = JSON.stringify(settings);
  const target = resolveBrowserStorage(storage);
  if (target) {
    try {
      target.setItem(VISION_SETTINGS_STORAGE_KEY, serialized);
      return;
    } catch {
      // Fall back to in-memory map if quota/security blocks localStorage
    }
  }
  inMemorySettingsFallback.set(VISION_SETTINGS_STORAGE_KEY, serialized);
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

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getDefaultVisionSettings,
  saveVisionSettings,
  type VisionSettings,
} from './visionExtraction';
import { lookupPlantSpeciesSpecs } from './plantLookup';

describe('plantLookup', () => {
  beforeEach(() => {
    saveVisionSettings(getDefaultVisionSettings());
  });

  it('returns catalog-match specs with warning when offline/unconfigured fallback is used', async () => {
    const result = await lookupPlantSpeciesSpecs('Oakleaf Hydrangea', { provider: 'offline' });
    expect(result.source).toBe('catalog-match');
    expect(result.draft.stratum).toBe('Shrub');
    expect(result.draft.code).toMatch(/^[A-Z]{3}$/);
    expect(result.draft.matureWidthFt).toBeGreaterThan(0);
    expect(result.draft.yearOneWidthFt).toBeLessThanOrEqual(result.draft.matureWidthFt);
    expect(result.warning).toMatch(/offline/i);
  });

  it('produces sensible deterministic offline-heuristic specs with warning for novel species when unconfigured (names that cannot collide with catalog growth)', async () => {
    const fern = await lookupPlantSpeciesSpecs('Maidenhair Fern', { provider: 'offline' });
    expect(fern.source).toBe('offline-heuristic');
    expect(fern.draft.stratum).toBe('Perennial');
    expect(fern.draft.sunMaxHours).toBeLessThanOrEqual(5);
    expect(fern.draft.code).toMatch(/^[A-Z]{3}$/);
    expect(fern.warning).toMatch(/offline/i);

    const tree = await lookupPlantSpeciesSpecs('Zzyzx Oak');
    expect(tree.source).toBe('offline-heuristic');
    expect(tree.draft.stratum).toBe('Tree');
    expect(tree.draft.matureWidthFt).toBeGreaterThanOrEqual(15);
    expect(tree.warning).toMatch(/offline/i);
  });

  it('routes local-openai and byok requests through /api/vision/plant-lookup, strips markdown fences, and parses code', async () => {
    const payload = {
      commonName: 'Native Pawpaw',
      botanicalName: 'Asimina triloba',
      code: 'paw',
      stratum: 'Tree',
      foliage: 'Deciduous',
      matureWidthFt: 18,
      yearOneWidthFt: 4,
      matureHeightFt: 24,
      sunMinHours: 3,
      sunMaxHours: 7,
      zoneMin: 5,
      zoneMax: 9,
      moisture: ['Medium', 'Wet'],
      bloomSeason: 'Spring',
      bloomColor: '#6E2B3E',
      foliageColor: '#487A40',
      notes: 'Understory fruiting tree.',
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        provider: 'local-openai',
        model: 'llama3.2',
        rawText: `\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``,
      }),
    });

    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
      localEndpointUrl: 'http://127.0.0.1:11434/v1',
      localModel: 'llama3.2',
    };

    const aiRes = await lookupPlantSpeciesSpecs('Native Pawpaw', {
      visionSettings: localSettings,
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('/api/vision/plant-lookup');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      provider: {
        mode: 'local-openai',
        endpointUrl: 'http://127.0.0.1:11434/v1',
        model: 'llama3.2',
      },
      query: 'Native Pawpaw',
    });
    expect(aiRes.source).toBe('ai-provider');
    expect(aiRes.warning).toBeUndefined();
    expect(aiRes.draft.code).toBe('PAW');
    expect(aiRes.draft.botanicalName).toBe('Asimina triloba');
    expect(aiRes.draft.stratum).toBe('Tree');

    // Reads shared visionSettings from localStorage when not passed explicitly
    const byokSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok',
      byokProvider: 'openai',
      byokApiKeys: { gemini: '', openai: 'sk-test', anthropic: '' },
      byokModels: { gemini: 'gemini-3.5-flash-lite', openai: 'gpt-4.1-mini', anthropic: 'claude-sonnet-4-20250514' },
    };
    saveVisionSettings(byokSettings);

    const byokFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        provider: 'openai',
        model: 'gpt-4.1-mini',
        rawText: JSON.stringify({ ...payload, code: 'NPA' }),
      }),
    });

    const byokRes = await lookupPlantSpeciesSpecs('Native Pawpaw', {
      fetchFn: byokFetch as unknown as typeof fetch,
    });
    expect(byokFetch).toHaveBeenCalledWith(
      '/api/vision/plant-lookup',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          provider: {
            mode: 'byok',
            byokProvider: 'openai',
            apiKey: 'sk-test',
            model: 'gpt-4.1-mini',
          },
          query: 'Native Pawpaw',
        }),
      }),
    );
    expect(byokRes.draft.code).toBe('NPA');
  });

  it('surfaces clear warning on non-OK HTTP status, proxy ok:false error, and network errors', async () => {
    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
    };

    const httpErrFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ ok: false, error: { message: 'Upstream VLM offline' } }),
    });
    const httpErrRes = await lookupPlantSpeciesSpecs('Creeping Rosemary', {
      visionSettings: localSettings,
      fetchFn: httpErrFetch as unknown as typeof fetch,
    });
    expect(httpErrRes.source).toBe('offline-heuristic');
    expect(httpErrRes.warning).toMatch(/Upstream VLM offline/i);

    const proxyErrFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: false, error: 'Model overloaded' }),
    });
    const proxyErrRes = await lookupPlantSpeciesSpecs('Creeping Rosemary', {
      visionSettings: localSettings,
      fetchFn: proxyErrFetch as unknown as typeof fetch,
    });
    expect(proxyErrRes.source).toBe('offline-heuristic');
    expect(proxyErrRes.warning).toMatch(/Model overloaded/i);

    const failingFetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const fallbackRes = await lookupPlantSpeciesSpecs('Creeping Rosemary', {
      visionSettings: localSettings,
      fetchFn: failingFetch as unknown as typeof fetch,
    });
    expect(fallbackRes.source).toBe('offline-heuristic');
    expect(fallbackRes.draft.commonName).toBe('Creeping Rosemary');
    expect(fallbackRes.warning).toMatch(/offline/i);
  });
});

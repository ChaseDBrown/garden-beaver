import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getDefaultVisionSettings,
  saveVisionSettings,
  type VisionSettings,
} from './appPrefs';
import { lookupPlantSpeciesSpecs, lookupPlantSpeciesWithAi } from './plantLookup';
import type { PlantSpecies } from '../types/domain';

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

  it('checks Starter Catalog before calling Wikipedia/Wikidata when AI is unconfigured', async () => {
    const fetchSpy = vi.fn();
    const res = await lookupPlantSpeciesSpecs('Oakleaf Hydrangea', {
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(res.source).toBe('catalog-match');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('matches popular cultivars and flowers from the lazy-loaded horticultural index without network calls', async () => {
    const fetchSpy = vi.fn();
    const res = await lookupPlantSpeciesSpecs('Limelight Hydrangea', {
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(res.source).toBe('horticultural-index');
    expect(res.draft.botanicalName).toBe("Hydrangea paniculata 'Limelight'");
    expect(res.draft.stratum).toBe('Shrub');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('falls back to parent species with a cultivar warning when an unknown cultivar is searched', async () => {
    const fetchSpy = vi.fn();
    const res = await lookupPlantSpeciesSpecs("Oakleaf Hydrangea 'Zzyzx Dwarf'", {
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(res.source).toBe('horticultural-index');
    expect(res.draft.commonName).toMatch(/Oakleaf Hydrangea/i);
    expect(res.warning).toMatch(/Matched parent species.*cultivar mature height\/spread may differ/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('looks up novel species via keyless Wikipedia Search + Wikidata APIs and parses traits', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('https://en.wikipedia.org/w/api.php') && url.includes('list=search')) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                {
                  title: 'Zzyzx Shrub (song)',
                  snippet: 'A 2019 pop song by Zzyzx.',
                },
                {
                  title: 'Zzyzxia montana',
                  snippet: 'Zzyzxia montana is an ornamental evergreen shrub.',
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://en.wikipedia.org/w/api.php') && url.includes('prop=extracts')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '999': {
                  title: 'Zzyzxia montana',
                  extract:
                    'Zzyzxia montana is an evergreen shrub that thrives in full sun in hardiness zones 6-9 and blooms in spring with white flowers.',
                  pageprops: { wikibase_item: 'Q123456' },
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('https://www.wikidata.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            entities: {
              Q123456: {
                claims: {
                  P225: [{ mainsnak: { datavalue: { value: 'Zzyzxia montana' } } }],
                  P2048: [
                    {
                      mainsnak: {
                        datavalue: {
                          value: { amount: '+6', unit: 'http://www.wikidata.org/entity/Q3710' },
                        },
                      },
                    },
                  ],
                  P2049: [
                    {
                      mainsnak: {
                        datavalue: {
                          value: { amount: '+5', unit: 'http://www.wikidata.org/entity/Q3710' },
                        },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const res = await lookupPlantSpeciesSpecs('Zzyzx Shrub', {
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(res.source).toBe('botanical-api');
    expect(res.apiSourceLabel).toBe('Wikipedia & Wikidata');
    expect(res.draft.botanicalName).toBe('Zzyzxia montana');
    expect(res.draft.commonName).toBe('Zzyzx Shrub');
    expect(res.draft.stratum).toBe('Shrub');
    expect(res.draft.foliage).toBe('Evergreen');
    expect(res.draft.matureHeightFt).toBe(6);
    expect(res.draft.matureWidthFt).toBe(5);
    expect(res.draft.sunMinHours).toBe(6);
    expect(res.draft.zoneMin).toBe(6);
    expect(res.draft.zoneMax).toBe(9);
    expect(res.draft.bloomSeason).toBe('Spring');
    expect(res.draft.bloomColor).toBe('#F4F1EA');
  });

  it('falls back to direct browser BYOK fetch when /api/vision/plant-lookup returns 404 on static hosts', async () => {
    const byokSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok',
      byokProvider: 'gemini',
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
      byokModels: {
        gemini: 'gemini-3.5-flash-lite',
        openai: 'gpt-4.1-mini',
        anthropic: 'claude-sonnet-4-20250514',
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/vision/plant-lookup') {
        return new Response('Not Found', { status: 404 });
      }
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        commonName: 'Zzyzx Pawpaw',
                        botanicalName: 'Asimina zzyzx',
                        code: 'ZPA',
                        stratum: 'Tree',
                        foliage: 'Deciduous',
                        matureWidthFt: 16,
                        yearOneWidthFt: 4,
                        matureHeightFt: 22,
                        sunMinHours: 4,
                        sunMaxHours: 8,
                        zoneMin: 5,
                        zoneMax: 9,
                        moisture: ['Medium'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const res = await lookupPlantSpeciesSpecs('Zzyzx Pawpaw', {
      visionSettings: byokSettings,
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(res.source).toBe('ai-provider');
    expect(res.draft.botanicalName).toBe('Asimina zzyzx');
    expect(res.draft.code).toBe('ZPA');
  });

  it('avoids 3-letter code collisions with catalog and existing custom species', async () => {
    const res = await lookupPlantSpeciesSpecs('Zzyzx Oak', {
      provider: 'offline',
      existingCodes: ['ZOA', 'ZOB'],
    });
    expect(res.draft.code).toMatch(/^[A-Z]{3}$/);
    expect(res.draft.code).not.toBe('ZOA');
    expect(res.draft.code).not.toBe('ZOB');
  });

  it('short-circuits exact saved custom species before Starter Catalog and AI, assigns unique code, and excludes edited species', async () => {
    const customOakleaf: PlantSpecies = {
      id: 'custom-oakleaf-1',
      isCustom: true,
      code: 'OKL',
      commonName: "Oakleaf Hydrangea 'Alice'",
      botanicalName: "Hydrangea quercifolia 'Alice'",
      stratum: 'Shrub',
      foliage: 'Deciduous',
      matureWidthFt: 9,
      yearOneWidthFt: 3,
      matureHeightFt: 7,
      sunMinHours: 2,
      sunMaxHours: 6,
      zoneMin: 5,
      zoneMax: 9,
      moisture: ['Medium'],
      bloomSeason: 'Summer',
      bloomColor: '#FFFFFF',
      foliageColor: '#3E6B42',
      notes: 'User custom Oakleaf note.',
    };

    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
    };
    const fetchSpy = vi.fn();

    const customHit = await lookupPlantSpeciesSpecs("Oakleaf Hydrangea 'Alice'", {
      visionSettings: localSettings,
      customSpecies: [customOakleaf],
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(customHit.source).toBe('custom-species');
    expect(customHit.draft.notes).toBe('User custom Oakleaf note.');
    expect(customHit.draft.code).not.toBe('OKL');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Excluding the species being edited skips the custom copy and matches Starter Catalog instead
    const excludedHit = await lookupPlantSpeciesSpecs("Oakleaf Hydrangea 'Alice'", {
      visionSettings: localSettings,
      customSpecies: [customOakleaf],
      excludeSpeciesId: customOakleaf.id,
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    expect(excludedHit.source).toBe('catalog-match');
    expect(excludedHit.draft.notes).not.toBe('User custom Oakleaf note.');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('calls AI before weaker substring matches and returns error on forced AI failure', async () => {
    const localSettings: VisionSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai',
    };

    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        rawText: JSON.stringify({
          commonName: 'Hydrangea',
          botanicalName: 'Hydrangea spp.',
          code: 'HYD',
          stratum: 'Shrub',
          foliage: 'Deciduous',
          matureWidthFt: 5,
          yearOneWidthFt: 2,
          matureHeightFt: 5,
          sunMinHours: 3,
          sunMaxHours: 6,
          zoneMin: 5,
          zoneMax: 9,
          moisture: ['Medium'],
        }),
      }),
    });

    const subRes = await lookupPlantSpeciesSpecs('Hydrangea', {
      visionSettings: localSettings,
      fetchFn: okFetch as unknown as typeof fetch,
    });
    expect(okFetch).toHaveBeenCalledTimes(1);
    expect(subRes.source).toBe('ai-provider');

    const failFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ ok: false, error: { message: 'VLM down' } }),
    });
    const forcedFail = await lookupPlantSpeciesWithAi('Oakleaf Hydrangea', {
      visionSettings: localSettings,
      fetchFn: failFetch as unknown as typeof fetch,
    });
    expect(forcedFail.ok).toBe(false);
    if (!forcedFail.ok) {
      expect(forcedFail.warning).toMatch(/VLM down/i);
    }
  });
});

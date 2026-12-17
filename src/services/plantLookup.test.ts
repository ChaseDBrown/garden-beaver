import { describe, expect, it, vi } from 'vitest';
import { lookupPlantSpeciesSpecs } from './plantLookup';

describe('plantLookup', () => {
  it('returns catalog-match specs when query matches a known Plant Species offline', async () => {
    const result = await lookupPlantSpeciesSpecs('Oakleaf Hydrangea', { provider: 'offline' });
    expect(result.source).toBe('catalog-match');
    expect(result.draft.stratum).toBe('Shrub');
    expect(result.draft.code).toMatch(/^[A-Z]{3}$/);
    expect(result.draft.matureWidthFt).toBeGreaterThan(0);
    expect(result.draft.yearOneWidthFt).toBeLessThanOrEqual(result.draft.matureWidthFt);
  });

  it('produces sensible deterministic offline-heuristic specs for novel species names', async () => {
    const fern = await lookupPlantSpeciesSpecs('Maidenhair Fern', { provider: 'offline' });
    expect(fern.source).toBe('offline-heuristic');
    expect(fern.draft.stratum).toBe('Perennial');
    expect(fern.draft.sunMaxHours).toBeLessThanOrEqual(5);
    expect(fern.draft.code).toMatch(/^[A-Z]{3}$/);

    const tree = await lookupPlantSpeciesSpecs('White Oak', { provider: 'offline' });
    expect(tree.source).toBe('offline-heuristic');
    expect(tree.draft.stratum).toBe('Tree');
    expect(tree.draft.matureWidthFt).toBeGreaterThanOrEqual(15);
  });

  it('parses and sanitizes AI provider JSON responses and falls back cleanly on network errors', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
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
              }),
            },
          },
        ],
      }),
    });

    const aiRes = await lookupPlantSpeciesSpecs('Native Pawpaw', {
      provider: 'local-openai',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3.2',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(aiRes.source).toBe('ai-provider');
    expect(aiRes.draft.code).toBe('PAW');
    expect(aiRes.draft.botanicalName).toBe('Asimina triloba');
    expect(aiRes.draft.stratum).toBe('Tree');

    // Graceful fallback when endpoint is unreachable
    const failingFetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const fallbackRes = await lookupPlantSpeciesSpecs('Creeping Rosemary', {
      provider: 'local-openai',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      fetchFn: failingFetch as unknown as typeof fetch,
    });

    expect(fallbackRes.source).toBe('offline-heuristic');
    expect(fallbackRes.draft.commonName).toBe('Creeping Rosemary');
    expect(fallbackRes.warning).toMatch(/offline/i);
  });
});

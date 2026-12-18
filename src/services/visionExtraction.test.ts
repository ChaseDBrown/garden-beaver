import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  DEFAULT_BYOK_MODELS,
  getDefaultVisionSettings,
  loadVisionSettings,
  parseVisionExtractionResponse,
  reoriginExtractionToLot,
  resolveExtractionCoordinates,
  runVisionExtraction,
  saveVisionSettings,
  stripExtraneousExtractedItems,
  testVisionProvider,
  VISION_SETTINGS_STORAGE_KEY,
} from './visionExtraction';

describe('visionExtraction schema validation and recovery', () => {
  it('validates a complete structured extraction payload and preserves canonical domain fields', () => {
    const rawJson = JSON.stringify({
      propertyName: '418 Oakridge Way',
      address: '418 Oakridge Way, Durham, NC 27705',
      latitude: 36.01,
      longitude: -78.92,
      usdaZone: 8,
      usdaSubzone: 'a',
      lotWidthFt: 85,
      lotHeightFt: 115,
      northAngleDeg: 14,
      calibration: {
        p1: { x: 5, y: 105 },
        p2: { x: 80, y: 105 },
        knownDistanceFt: 75,
      },
      lotBoundary: [
        { x: 5, y: 5 },
        { x: 80, y: 5 },
        { x: 80, y: 108 },
        { x: 5, y: 108 },
      ],
      obstacles: [
        {
          id: 'obs-house',
          name: 'Primary Residence',
          kind: 'house',
          points: [
            { x: 20, y: 34 },
            { x: 58, y: 34 },
            { x: 58, y: 66 },
            { x: 20, y: 66 },
          ],
          heightFt: 24,
          castsShadow: true,
          isFoundation: true,
        },
      ],
      existingFeatures: [
        {
          id: 'feat-maple',
          name: 'Red Maple',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 16, y: 86 },
          canopyRadiusFt: 13,
          trunkRadiusFt: 1.4,
          heightFt: 32,
          transmission: 'Dappled',
          sourcePhotoId: 'photo-1',
          notes: 'Detected from front-yard Site Photo',
        },
      ],
      slopeZones: [
        {
          id: 'slope-front',
          name: 'Front Lawn Swale',
          points: [
            { x: 5, y: 74 },
            { x: 80, y: 74 },
            { x: 80, y: 108 },
            { x: 5, y: 108 },
          ],
          steepness: 'Gentle',
          drainage: 'Average',
          flowAngleDeg: 175,
          notes: 'Drains gently toward street curb.',
        },
      ],
      strippedClutter: ['20 ft Utility Easement', 'Surveyor Stamp', 'Bearing N14°E'],
    });

    const result = parseVisionExtractionResponse(rawJson);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;

    expect(result.data.propertyName).toBe('418 Oakridge Way');
    expect(result.data.northAngleDeg).toBe(14);
    expect(result.data.obstacles).toHaveLength(1);
    expect(result.data.obstacles[0]!.heightFt).toBe(24);
    expect(result.data.existingFeatures[0]!.sourcePhotoId).toBe('photo-1');
    expect(result.data.slopeZones[0]!.drainage).toBe('Average');
    expect(result.data.strippedClutter).toContain('Surveyor Stamp');
    expect(result.warnings).toEqual([]);
  });

  it('extracts JSON from markdown fences and recovers valid fields from partial/malformed output with clear warnings', () => {
    const fencedPartial = [
      'Here is the extracted Site Base JSON:',
      '```json',
      JSON.stringify({
        address: '101 Birch Ct, Cary, NC',
        lotWidthFt: 70,
        lotHeightFt: 100,
        northAngleDeg: 'invalid-angle', // invalid scalar
        lotBoundary: [
          { x: 0, y: 0 },
          { x: 70, y: 0 },
          { x: 70, y: 100 },
          { x: 0, y: 100 },
        ],
        obstacles: [
          {
            name: 'Valid Shed',
            kind: 'house',
            points: [
              { x: 10, y: 10 },
              { x: 20, y: 10 },
              { x: 20, y: 18 },
            ],
            heightFt: 10,
          },
          {
            name: 'Degenerate Line',
            kind: 'fence',
            points: [
              { x: 1, y: 1 },
              { x: 2, y: 2 },
            ], // < 3 points: invalid!
            heightFt: 6,
          },
        ],
        slopeZones: [
          {
            name: 'Bad Drainage Zone',
            points: [
              { x: 0, y: 0 },
              { x: 30, y: 0 },
              { x: 30, y: 30 },
            ],
            steepness: 'Gentle',
            drainage: 'Medium', // invalid canonical enum (must be Dry | Average | Wet)
            flowAngleDeg: 90,
          },
        ],
      }),
      '```',
    ].join('\n');

    const partialRes = parseVisionExtractionResponse(fencedPartial);
    expect(partialRes.status).toBe('partial');
    if (partialRes.status !== 'partial') return;

    expect(partialRes.data.address).toBe('101 Birch Ct, Cary, NC');
    expect(partialRes.data.lotBoundary).toHaveLength(4);
    expect(partialRes.data.obstacles).toHaveLength(1);
    expect(partialRes.data.obstacles![0]!.name).toBe('Valid Shed');
    expect(partialRes.data.slopeZones).toHaveLength(0);
    expect(partialRes.warnings.length).toBeGreaterThanOrEqual(3);

    const garbageRes = parseVisionExtractionResponse('Sorry, I cannot read this survey.');
    expect(garbageRes.status).toBe('error');
    if (garbageRes.status === 'error') {
      expect(garbageRes.errorCode).toBe('INVALID_JSON');
      expect(garbageRes.message).toMatch(/JSON/i);
    }

    const emptyObjectRes = parseVisionExtractionResponse('{}');
    expect(emptyObjectRes.status).toBe('error');
    if (emptyObjectRes.status === 'error') {
      expect(emptyObjectRes.errorCode).toBe('SCHEMA_VALIDATION_FAILED');
    }
  });

  it('persists VisionSettings, runs deterministic offline-fixture extraction, and forwards /api/vision/extract + /api/vision/test responses', async () => {
    const store = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    const defaults = getDefaultVisionSettings();
    expect(defaults.mode).toBe('offline-fixture');

    const updated = {
      ...defaults,
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:11434/v1',
      localModel: 'qwen2.5vl:7b',
    };
    saveVisionSettings(updated, memoryStorage);
    expect(loadVisionSettings(memoryStorage)).toEqual(updated);

    // Offline fixture runs deterministically without hitting fetch
    const fetchSpy = vi.fn();
    const offlineOutcome = await runVisionExtraction({
      settings: { ...updated, mode: 'offline-fixture' },
      site: INITIAL_SITE_BASE,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(offlineOutcome.status).toBe('ok');
    if (offlineOutcome.status === 'ok') {
      expect(offlineOutcome.data.lotBoundary.length).toBeGreaterThanOrEqual(3);
      expect(offlineOutcome.data.obstacles.length).toBeGreaterThan(0);
      expect(offlineOutcome.data.existingFeatures.some((f) => Boolean(f.sourcePhotoId))).toBe(true);
      expect(offlineOutcome.data.slopeZones.every((z) => ['Dry', 'Average', 'Wet'].includes(z.drainage))).toBe(true);
      expect(offlineOutcome.data.strippedClutter.length).toBeGreaterThan(0);
    }

    // Proxy test connection failure surfaces structured message without throwing
    const failingFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: 'UPSTREAM_UNREACHABLE', message: 'Local VLM server offline.' },
        }),
        { status: 502, headers: { 'content-type': 'application/json' } },
      ),
    );
    const testResult = await testVisionProvider(updated, failingFetch as unknown as typeof fetch);
    expect(testResult.ok).toBe(false);
    expect(testResult.message).toMatch(/Local VLM server offline/i);

    // Remote/local extraction requires survey or photo when not offline-fixture
    const missingMedia = await runVisionExtraction({
      settings: updated,
      site: { ...INITIAL_SITE_BASE, propertySurvey: undefined, sitePhotos: [] },
      fetchImpl: failingFetch as unknown as typeof fetch,
    });
    expect(missingMedia.status).toBe('error');
    if (missingMedia.status === 'error') {
      expect(missingMedia.message).toMatch(/Property Survey|Site Photo/i);
    }

    // Proxy extraction with surveyBlob parses returned rawText through Zod
    const okProxyFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          provider: 'local-openai',
          model: 'qwen2.5vl:7b',
          rawText: JSON.stringify({
            lotWidthFt: 82,
            lotHeightFt: 112,
            northAngleDeg: 10,
            lotBoundary: [
              { x: 4, y: 4 },
              { x: 78, y: 4 },
              { x: 78, y: 108 },
              { x: 4, y: 108 },
            ],
            obstacles: [],
            existingFeatures: [],
            slopeZones: [],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    const proxyOutcome = await runVisionExtraction({
      settings: updated,
      site: INITIAL_SITE_BASE,
      surveyBlob: new Blob(['fake-png'], { type: 'image/png' }),
      fetchImpl: okProxyFetch as unknown as typeof fetch,
    });
    expect(okProxyFetch).toHaveBeenCalledWith(
      '/api/vision/extract',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(proxyOutcome.status).toBe('ok');
    if (proxyOutcome.status === 'ok') {
      expect(proxyOutcome.data.lotWidthFt).toBe(82);
    }
  });

  it('defaults Gemini to gemini-3.5-flash-lite, migrates saved gemini-2.5-flash, and preserves custom models', () => {
    expect(DEFAULT_BYOK_MODELS.gemini).toBe('gemini-3.5-flash-lite');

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

    const legacy = {
      ...getDefaultVisionSettings(),
      mode: 'byok',
      byokProvider: 'gemini',
      byokModels: {
        gemini: 'gemini-2.5-flash',
        openai: 'gpt-4.1-mini',
        anthropic: 'claude-sonnet-4-20250514',
      },
    };
    storage.setItem(VISION_SETTINGS_STORAGE_KEY, JSON.stringify(legacy));
    expect(loadVisionSettings(storage).byokModels.gemini).toBe('gemini-3.5-flash-lite');

    const custom = {
      ...legacy,
      byokModels: { ...legacy.byokModels, gemini: 'gemini-4-hydrogen' },
    };
    storage.setItem(VISION_SETTINGS_STORAGE_KEY, JSON.stringify(custom));
    expect(loadVisionSettings(storage).byokModels.gemini).toBe('gemini-4-hydrogen');
  });

  it('resolves normalized-1000 extraction coordinates to calibrated feet matching survey aspect ratio', () => {
    const { data, warnings } = resolveExtractionCoordinates(
      {
        coordinateSpace: 'normalized-1000',
        lotWidthFt: 80,
        lotHeightFt: 100,
        calibration: {
          p1: { x: 100, y: 900 },
          p2: { x: 900, y: 900 },
          knownDistanceFt: 80,
        },
        lotBoundary: [
          { x: 100, y: 100 },
          { x: 900, y: 100 },
          { x: 900, y: 900 },
          { x: 100, y: 900 },
        ],
        obstacles: [
          {
            name: 'House',
            kind: 'house',
            points: [
              { x: 250, y: 250 },
              { x: 750, y: 250 },
              { x: 750, y: 500 },
              { x: 250, y: 500 },
            ],
            heightFt: 24,
          },
        ],
      },
      { widthPx: 2000, heightPx: 2500 },
    );

    // 800/1000 * 2000px = 1600px span = 80ft => 0.05 ft/px => 2000px = 100ft, 2500px = 125ft
    expect(data.coordinateSpace).toBe('feet');
    expect(data.lotWidthFt).toBe(100);
    expect(data.lotHeightFt).toBe(125);
    expect(data.lotBoundary?.[0]).toEqual({ x: 10, y: 12.5 });
    expect(data.lotBoundary?.[2]).toEqual({ x: 90, y: 112.5 });
    expect(data.obstacles?.[0]?.points[0]).toEqual({ x: 25, y: 31.3 });
    expect(warnings).toEqual([]);

    // Sanity warning when dimensions look wildly oversized
    const huge = resolveExtractionCoordinates({
      coordinateSpace: 'feet',
      lotWidthFt: 3200,
      lotHeightFt: 2400,
      lotBoundary: [
        { x: 0, y: 0 },
        { x: 3200, y: 0 },
        { x: 3200, y: 2400 },
      ],
    });
    expect(huge.warnings.some((w) => /unusually large/i.test(w))).toBe(true);
  });

  it('returns PAYLOAD_TOO_LARGE when images still exceed the hard upload limit', async () => {
    const hugeBlob = new Blob([new Uint8Array(1024)], { type: 'image/png' });
    const fetchSpy = vi.fn();

    const outcome = await runVisionExtraction({
      settings: {
        ...getDefaultVisionSettings(),
        mode: 'byok',
        byokProvider: 'gemini',
        byokApiKeys: { gemini: 'test-key', openai: '', anthropic: '' },
      },
      site: INITIAL_SITE_BASE,
      surveyBlob: hugeBlob,
      fetchImpl: fetchSpy as unknown as typeof fetch,
      maxJsonBytes: 100,
      hardMaxJsonBytes: 500,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(outcome.status).toBe('error');
    if (outcome.status === 'error') {
      expect(outcome.errorCode).toBe('PAYLOAD_TOO_LARGE');
      expect(outcome.message).toMatch(/25 MB/i);
    }
  });

  it('strips sheet clutter and outside-lot items while keeping boundary-adjacent fences, and re-origins lot to (4, 4)', () => {
    const { data: stripped, strippedNames } = stripExtraneousExtractedItems({
      lotBoundary: [
        { x: 120, y: 80 },
        { x: 200, y: 80 },
        { x: 200, y: 180 },
        { x: 120, y: 180 },
      ],
      obstacles: [
        {
          name: 'Main House',
          kind: 'house',
          points: [
            { x: 140, y: 100 },
            { x: 180, y: 100 },
            { x: 180, y: 140 },
            { x: 140, y: 140 },
          ],
          heightFt: 24,
        },
        {
          name: 'Boundary Fence',
          kind: 'fence',
          points: [
            { x: 118, y: 80 },
            { x: 119, y: 80 },
            { x: 119, y: 180 },
          ],
          heightFt: 6,
        },
        {
          // glossary-ok
          name: 'Compass Rose Graphic',
          kind: 'fence',
          points: [
            { x: 130, y: 90 },
            { x: 135, y: 90 },
            { x: 135, y: 95 },
          ],
          heightFt: 0,
        },
        {
          name: 'Neighbor House',
          kind: 'house',
          points: [
            { x: 10, y: 10 },
            { x: 40, y: 10 },
            { x: 40, y: 40 },
          ],
          heightFt: 20,
        },
      ],
      existingFeatures: [
        {
          name: 'Front Oak',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 150, y: 160 },
          canopyRadiusFt: 12,
          trunkRadiusFt: 1,
          heightFt: 30,
          transmission: 'Dappled',
        },
        {
          name: 'Street Median Tree',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 150, y: 220 },
          canopyRadiusFt: 10,
          trunkRadiusFt: 1,
          heightFt: 25,
          transmission: 'Dappled',
        },
      ],
      strippedClutter: ['Utility Easement'],
    });

    expect(stripped.obstacles?.map((o) => o.name)).toEqual(['Main House', 'Boundary Fence']);
    expect(stripped.existingFeatures?.map((f) => f.name)).toEqual(['Front Oak']);
    expect(strippedNames).toHaveLength(3);
    expect(stripped.strippedClutter).toContain('Utility Easement');

    const { data: reorigined, shiftXFt, shiftYFt } = reoriginExtractionToLot(stripped, 4);
    expect(shiftXFt).toBe(116);
    expect(shiftYFt).toBe(76);
    expect(reorigined.lotBoundary?.[0]).toEqual({ x: 4, y: 4 });
    expect(reorigined.lotWidthFt).toBe(88);
    expect(reorigined.lotHeightFt).toBe(108);
    expect(reorigined.obstacles?.[0]?.points[0]).toEqual({ x: 24, y: 24 });
  });

  it('runs two-pass locate-then-crop extraction and falls back to full sheet when Pass 1 cannot isolate the lot', async () => {
    const surveyBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    const croppedBlob = new Blob([new Uint8Array([5, 6])], { type: 'image/png' });
    const cropImpl = vi.fn(async () => ({
      blob: croppedBlob,
      widthPx: 1000,
      heightPx: 1000,
      cropBoxPx: { x: 400, y: 100, width: 1000, height: 1000 },
    }));

    const twoPassFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { task?: string; mediaResolution?: string };
      if (body.task === 'locate-lot') {
        return new Response(
          JSON.stringify({
            ok: true,
            rawText: JSON.stringify({
              propertyName: '305 Pine St',
              northAngleDeg: 22,
              scaleText: '1" = 20\'',
              lotBoundingBox: { xMin: 400, yMin: 100, xMax: 900, yMax: 700 },
              strippedClutter: ['Title Block'],
            }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      expect(body.mediaResolution).toBe('MEDIA_RESOLUTION_HIGH');
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            lotWidthFt: 80,
            lotHeightFt: 100,
            northAngleDeg: 0,
            calibration: {
              p1: { x: 100, y: 900 },
              p2: { x: 900, y: 900 },
              knownDistanceFt: 80,
            },
            lotBoundary: [
              { x: 100, y: 100 },
              { x: 900, y: 100 },
              { x: 900, y: 900 },
              { x: 100, y: 900 },
            ],
            obstacles: [
              {
                name: 'House',
                kind: 'house',
                points: [
                  { x: 300, y: 300 },
                  { x: 700, y: 300 },
                  { x: 700, y: 600 },
                  { x: 300, y: 600 },
                ],
                heightFt: 24,
              },
            ],
            existingFeatures: [],
            slopeZones: [],
            strippedClutter: [],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const geminiSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const twoPassRes = await runVisionExtraction({
      settings: geminiSettings,
      site: {
        ...INITIAL_SITE_BASE,
        propertySurvey: {
          assetId: 's1',
          fileName: 'plat.png',
          mimeType: 'image/png',
          sourceType: 'image',
          pageCount: 1,
          selectedPage: 1,
          widthPx: 2000,
          heightPx: 1600,
          opacity: 0.7,
          visible: true,
        },
      },
      surveyBlob,
      cropImpl,
      fetchImpl: twoPassFetch as unknown as typeof fetch,
    });

    expect(twoPassFetch).toHaveBeenCalledTimes(2);
    expect(cropImpl).toHaveBeenCalledTimes(1);
    expect(twoPassRes.status).toBe('ok');
    if (twoPassRes.status === 'ok') {
      expect(twoPassRes.data.propertyName).toBe('305 Pine St');
      expect(twoPassRes.data.northAngleDeg).toBe(22);
      expect(twoPassRes.data.lotBoundary[0]).toEqual({ x: 4, y: 4 });
      expect(twoPassRes.data.lotWidthFt).toBe(88);
      expect(twoPassRes.underlayUpdate?.croppedBlob).toBe(croppedBlob);
      expect(twoPassRes.underlayUpdate?.underlayOffsetXFt).toBe(-6);
      expect(twoPassRes.underlayUpdate?.underlayWidthFt).toBe(100);
    }

    // Fallback to full sheet when Pass 1 fails
    const fallbackFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { task?: string };
      if (body.task === 'locate-lot') {
        return new Response('Server error', { status: 500 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            lotWidthFt: 80,
            lotHeightFt: 100,
            northAngleDeg: 0,
            lotBoundary: [
              { x: 4, y: 4 },
              { x: 76, y: 4 },
              { x: 76, y: 96 },
              { x: 4, y: 96 },
            ],
            obstacles: [],
            existingFeatures: [],
            slopeZones: [],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const fallbackRes = await runVisionExtraction({
      settings: geminiSettings,
      site: INITIAL_SITE_BASE,
      surveyBlob,
      cropImpl,
      fetchImpl: fallbackFetch as unknown as typeof fetch,
    });
    expect(fallbackRes.status).toBe('ok');
    expect(fallbackRes.warnings.some((w) => /Auto-crop/i.test(w))).toBe(true);
  });
});

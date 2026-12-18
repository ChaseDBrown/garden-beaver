import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  applyObstacleSetbacks,
  computeNorthAngleFromBearing,
  DEFAULT_BYOK_MODELS,
  getDefaultVisionSettings,
  loadVisionSettings,
  parsePrintedScaleFtPerInch,
  parseVisionExtractionResponse,
  reoriginExtractionToLot,
  resolveExtractionCoordinates,
  runSitePhotoAnalysis,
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
            points: [{ x: 1, y: 1 }], // < 3 points (even single point): invalid!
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

    // 2-point fence / retaining wall segments are auto-thickened to thin 4-point rectangles
    const twoPointFenceRes = parseVisionExtractionResponse({
      coordinateSpace: 'normalized-1000',
      lotWidthFt: 60,
      lotHeightFt: 150,
      northAngleDeg: 27,
      lotBoundary: [
        { x: 100, y: 100 },
        { x: 700, y: 100 },
        { x: 700, y: 900 },
        { x: 100, y: 900 },
      ],
      obstacles: [
        {
          name: 'East Boundary Fence',
          kind: 'fence',
          points: [
            { x: 700, y: 150 },
            { x: 700, y: 800 },
          ],
          heightFt: 6,
        },
      ],
    });
    expect(twoPointFenceRes.status).toBe('ok');
    if (twoPointFenceRes.status === 'ok') {
      expect(twoPointFenceRes.data.obstacles[0]!.points).toHaveLength(4);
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

  it('parses printed survey scale strings and prefers exact PDF scale over drifted 2-point calibration', () => {
    expect(parsePrintedScaleFtPerInch('SCALE: 1" = 30\'')).toEqual({
      ftPerInch: 30,
      normalizedLabel: '1" = 30\'',
    });
    expect(parsePrintedScaleFtPerInch('1/4" = 1\'-0"')).toEqual({
      ftPerInch: 4,
      normalizedLabel: '1/4" = 1\'',
    });
    expect(parsePrintedScaleFtPerInch('1:360')).toEqual({
      ftPerInch: 30,
      normalizedLabel: '1:360',
    });
    expect(parsePrintedScaleFtPerInch('not a scale')).toBeNull();

    // 898x1393 crop of a 3x rendered US Letter PDF at 1" = 30' -> ftPerPx = 30 / (72 * 3) = 0.138889
    // Width of 432 px (norm 481.1 - 0 = 481.1) => 60.0 ft; Height of 1080 px (norm 775.3) => 150.0 ft
    const { data, warnings, scaleSource, scaleText } = resolveExtractionCoordinates(
      {
        coordinateSpace: 'normalized-1000',
        lotWidthFt: 60,
        lotHeightFt: 150,
        scaleText: '1" = 30\'',
        calibration: {
          p1: { x: 200, y: 100 },
          p2: { x: 750, y: 100 }, // drifted calibration span (~494 px for 60 ft -> 12.6% off)
          knownDistanceFt: 60,
        },
        lotBoundary: [
          { x: 200, y: 100 },
          { x: 681.1, y: 100 },
          { x: 681.1, y: 875.3 },
          { x: 200, y: 875.3 },
        ],
      },
      { widthPx: 898, heightPx: 1393 },
      { pdfRenderScale: 3.0, reorigin: true },
    );

    expect(scaleSource).toBe('1" = 30\' (PDF)');
    expect(scaleText).toBe('1" = 30\'');
    expect(data.lotWidthFt).toBeCloseTo(68, 0);
    expect(data.lotHeightFt).toBeCloseTo(158, 0);
    expect(warnings.some((w) => /using exact PDF scale/i.test(w))).toBe(true);
  });

  it('drops Existing Features placed inside a house footprint and unverified whole-lot Slope Zones', () => {
    const { data, strippedNames } = stripExtraneousExtractedItems(
      {
        lotBoundary: [
          { x: 4, y: 4 },
          { x: 64, y: 4 },
          { x: 64, y: 154 },
          { x: 4, y: 154 },
        ],
        obstacles: [
          {
            name: 'Main House',
            kind: 'house',
            points: [
              { x: 15, y: 69 },
              { x: 56, y: 69 },
              { x: 56, y: 104 },
              { x: 15, y: 104 },
            ],
            heightFt: 24,
          },
        ],
        existingFeatures: [
          {
            name: 'Bad Tree Inside House',
            kind: 'tree',
            stratum: 'Tree',
            center: { x: 35, y: 85 },
            canopyRadiusFt: 8,
            trunkRadiusFt: 1,
            heightFt: 20,
            transmission: 'Dappled',
          },
          {
            name: 'Valid Front Tree',
            kind: 'tree',
            stratum: 'Tree',
            center: { x: 35, y: 130 },
            canopyRadiusFt: 8,
            trunkRadiusFt: 1,
            heightFt: 20,
            transmission: 'Dappled',
          },
        ],
        slopeZones: [
          {
            name: 'Blank Whole-Lot Slope',
            points: [
              { x: 4, y: 4 },
              { x: 64, y: 4 },
              { x: 64, y: 154 },
              { x: 4, y: 154 },
            ],
            steepness: 'Gentle',
            drainage: 'Average',
            flowAngleDeg: 180,
            notes: 'Assumed gentle lawn slope',
          },
          {
            name: 'Topographic Swale',
            points: [
              { x: 4, y: 4 },
              { x: 64, y: 4 },
              { x: 64, y: 34 },
              { x: 4, y: 34 },
            ],
            steepness: 'Moderate',
            drainage: 'Wet',
            flowAngleDeg: 0,
            notes: 'Grade arrow along rear 2 ft contour lines',
          },
        ],
      },
      { suppressWholeLotSlope: true },
    );

    expect(data.existingFeatures?.map((f) => f.name)).toEqual(['Valid Front Tree']);
    expect(data.slopeZones?.map((z) => z.name)).toEqual(['Topographic Swale']);
    expect(strippedNames).toContain('Bad Tree Inside House (inside house footprint)');
    expect(strippedNames).toContain('Blank Whole-Lot Slope (unverified whole-lot slope)');
  });

  it('decouples Pass 2 from Site Photos, applies temporary Coordinate Grid overlay & lot snapping, and runs separate Pass 3 photo analysis', async () => {
    const surveyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const griddedBlob = new Blob([new Uint8Array([9, 9, 9, 9])], { type: 'image/png' });
    const gridOverlayImpl = vi.fn(async () => griddedBlob);
    const snapLotImpl = vi.fn(async () => ({
      points: [
        { x: 105, y: 102 },
        { x: 895, y: 102 },
        { x: 895, y: 898 },
        { x: 105, y: 898 },
      ],
      snappedCount: 4,
    }));

    const seenBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      seenBodies.push(body);
      if (body.task === 'analyze-photos') {
        return new Response(
          JSON.stringify({
            ok: true,
            rawText: JSON.stringify({
              heightUpdates: [
                { obstacleId: 'house-main', heightFt: 28 },
                { obstacleId: 'unknown-id', heightFt: 99 },
              ],
              newObstacles: [
                {
                  name: 'Illegal House Override',
                  kind: 'house',
                  points: [
                    { x: 10, y: 10 },
                    { x: 20, y: 10 },
                    { x: 20, y: 20 },
                  ],
                  heightFt: 20,
                },
                {
                  name: 'East Fence',
                  kind: 'fence',
                  points: [
                    { x: 74, y: 10 },
                    { x: 75, y: 10 },
                    { x: 75, y: 80 },
                  ],
                  heightFt: 6,
                },
              ],
              newExistingFeatures: [
                {
                  name: 'Inside House Mistake',
                  kind: 'shrub',
                  stratum: 'Shrub',
                  center: { x: 40, y: 50 },
                  canopyRadiusFt: 3,
                  trunkRadiusFt: 0.3,
                  heightFt: 4,
                  transmission: 'Dappled',
                },
                {
                  name: 'Front Crape Myrtle',
                  kind: 'tree',
                  stratum: 'Tree',
                  center: { x: 22, y: 88 },
                  canopyRadiusFt: 8,
                  trunkRadiusFt: 0.7,
                  heightFt: 18,
                  transmission: 'Dappled',
                  sourcePhotoId: INITIAL_SITE_BASE.sitePhotos[0]!.id,
                },
              ],
              newSlopeZones: [],
            }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            lotWidthFt: 80,
            lotHeightFt: 100,
            northAngleDeg: 0,
            lotBoundary: [
              { x: 100, y: 100 },
              { x: 900, y: 100 },
              { x: 900, y: 900 },
              { x: 100, y: 900 },
            ],
            obstacles: [],
            existingFeatures: [],
            slopeZones: [],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const gemSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const surveyRes = await runVisionExtraction({
      settings: gemSettings,
      site: INITIAL_SITE_BASE,
      surveyBlob,
      photoBlobs: { 'photo-asset-1': new Blob([new Uint8Array([7, 7])], { type: 'image/jpeg' }) },
      autoCropSurvey: false,
      gridOverlayImpl,
      snapLotImpl,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(surveyRes.status).toBe('ok');
    expect(gridOverlayImpl).toHaveBeenCalledTimes(1);
    expect(snapLotImpl).toHaveBeenCalledTimes(1);
    expect(seenBodies[0]?.sitePhotos).toEqual([]);
    expect((seenBodies[0]?.siteContext as { hasGridOverlay?: boolean })?.hasGridOverlay).toBe(true);

    const photoRes = await runSitePhotoAnalysis({
      settings: gemSettings,
      site: {
        ...INITIAL_SITE_BASE,
        sitePhotos: [
          {
            ...INITIAL_SITE_BASE.sitePhotos[0]!,
            assetId: 'photo-asset-1',
          },
        ],
      },
      photoBlobs: { 'photo-asset-1': new Blob([new Uint8Array([7, 7])], { type: 'image/jpeg' }) },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(photoRes.status).toBe('ok');
    if (photoRes.status !== 'ok') return;
    expect(photoRes.data.heightUpdates).toEqual([{ obstacleId: 'house-main', heightFt: 28 }]);
    expect(photoRes.data.newObstacles.map((o) => o.name)).toEqual(['East Fence']);
    expect(photoRes.data.newExistingFeatures.map((f) => f.name)).toEqual(['Front Crape Myrtle']);
    expect(photoRes.warnings.some((w) => /house footprints are locked/i.test(w))).toBe(true);
    expect(photoRes.warnings.some((w) => /inside a house footprint/i.test(w))).toBe(true);
  });

  it('computes exact Compass North angle from metes-and-bounds bearings and anchors obstacles to printed setbacks', () => {
    expect(computeNorthAngleFromBearing('left', 'N 25°58\'00" W', -15)).toBe(26);
    expect(computeNorthAngleFromBearing('top', 'N 64°08\'42" E', -15)).toBe(25.9);
    expect(computeNorthAngleFromBearing('left', 'not a bearing', 0)).toBeNull();

    const anchored = applyObstacleSetbacks({
      lotBoundary: [
        { x: 4, y: 4 },
        { x: 64.3, y: 4 },
        { x: 64.3, y: 154.2 },
        { x: 4, y: 154.2 },
      ],
      obstacles: [
        {
          name: 'Main House',
          kind: 'house',
          heightFt: 25,
          setbacks: { rearFt: 65.4, frontFt: 50.1, leftFt: 11.0, rightFt: 8.0 },
          points: [
            { x: 14.4, y: 69.9 },
            { x: 52.8, y: 69.9 },
            { x: 52.8, y: 114.6 },
            { x: 14.4, y: 114.6 },
            { x: 14.4, y: 93 },
            { x: 9.3, y: 93 }, // bump-out protruding past leftFt=11.0 -> clamped to 15.0
            { x: 9.3, y: 85 },
            { x: 14.4, y: 85 },
          ],
        },
        {
          name: 'Wildly Off House',
          kind: 'house',
          heightFt: 20,
          setbacks: { frontFt: 10 }, // 144.2 vs 114.6 (>20 ft diff) -> ignored
          points: [
            { x: 20, y: 80 },
            { x: 50, y: 80 },
            { x: 50, y: 114.6 },
            { x: 20, y: 114.6 },
          ],
        },
      ],
    });

    const mainPts = anchored.obstacles![0]!.points;
    expect(Math.min(...mainPts.map((p) => p.y))).toBe(69.4);
    expect(Math.max(...mainPts.map((p) => p.y))).toBe(104.1);
    expect(Math.min(...mainPts.map((p) => p.x))).toBe(15);
    expect(Math.max(...mainPts.map((p) => p.x))).toBe(56.3);
    expect(Math.max(...anchored.obstacles![1]!.points.map((p) => p.y))).toBe(114.6);
  });

  it('runs Pass 2b alignment refinement only for local models, skips Pass 2b for BYOK, and snaps to CAD segments', async () => {
    const surveyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const verifyBlob = new Blob([new Uint8Array([8, 8, 8])], { type: 'image/png' });
    const verifyOverlayImpl = vi.fn(async () => verifyBlob);

    const localSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };
    const gemSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const refineFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { task?: string };
      if (body.task === 'refine') {
        return new Response(
          JSON.stringify({
            ok: true,
            rawText: JSON.stringify({
              coordinateSpace: 'normalized-1000',
              lotWidthFt: 60,
              lotHeightFt: 150,
              northAngleDeg: -10, // must NOT clobber bearing-derived northAngleDeg
              lotBoundary: [
                { x: 50, y: 50 },
                { x: 950, y: 50 },
                { x: 950, y: 950 },
                { x: 50, y: 950 },
              ],
              obstacles: [
                {
                  name: 'Refined Patio',
                  kind: 'hardscape',
                  points: [
                    { x: 400, y: 300 },
                    { x: 600, y: 300 },
                    { x: 600, y: 400 },
                    { x: 400, y: 400 },
                  ],
                  heightFt: 0,
                },
              ],
            }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            lotWidthFt: 60,
            lotHeightFt: 150,
            northAngleDeg: -15,
            lotEdgeBearing: { edge: 'left', bearing: 'N 25°58\'00" W' },
            lotBoundary: [
              { x: 100, y: 100 },
              { x: 700, y: 100 },
              { x: 700, y: 850 },
              { x: 100, y: 850 },
            ],
            obstacles: [
              {
                name: 'Initial Wide Patio',
                kind: 'hardscape',
                points: [
                  { x: 400, y: 200 },
                  { x: 600, y: 200 },
                  { x: 600, y: 400 },
                  { x: 400, y: 400 },
                ],
                heightFt: 0,
              },
            ],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const refinedRes = await runVisionExtraction({
      settings: localSettings,
      site: INITIAL_SITE_BASE,
      surveyBlob,
      autoCropSurvey: false,
      refineAlignment: true,
      verifyOverlayImpl,
      fetchImpl: refineFetch as unknown as typeof fetch,
    });

    expect(refinedRes.status).toBe('ok');
    expect(verifyOverlayImpl).toHaveBeenCalledTimes(1);
    expect(refineFetch).toHaveBeenCalledTimes(2);
    if (refinedRes.status === 'ok') {
      expect(refinedRes.data.northAngleDeg).toBe(26);
      expect(refinedRes.data.obstacles.map((o) => o.name)).toEqual(['Refined Patio']);
      expect(refinedRes.extractionMethod).toBe('refine');
    }

    // BYOK mode must skip Pass 2b even when refineAlignment is true
    refineFetch.mockClear();
    verifyOverlayImpl.mockClear();
    const byokSkippedRefineRes = await runVisionExtraction({
      settings: gemSettings,
      site: INITIAL_SITE_BASE,
      surveyBlob,
      autoCropSurvey: false,
      refineAlignment: true,
      verifyOverlayImpl,
      fetchImpl: refineFetch as unknown as typeof fetch,
    });
    expect(byokSkippedRefineRes.status).toBe('ok');
    expect(verifyOverlayImpl).not.toHaveBeenCalled();
    expect(refineFetch).toHaveBeenCalledTimes(1);
    if (byokSkippedRefineRes.status === 'ok') {
      expect(byokSkippedRefineRes.extractionMethod).toBe('extract');
      expect(byokSkippedRefineRes.data.obstacles.map((o) => o.name)).toEqual(['Initial Wide Patio']);
    }

    // Fallback gracefully with warning when Pass 2b fails
    const failRefineFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { task?: string };
      if (body.task === 'refine') {
        return new Response('Upstream error', { status: 500 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            lotWidthFt: 60,
            lotHeightFt: 150,
            northAngleDeg: 0,
            lotBoundary: [
              { x: 100, y: 100 },
              { x: 700, y: 100 },
              { x: 700, y: 850 },
              { x: 100, y: 850 },
            ],
            obstacles: [
              {
                name: 'Original Obstacle',
                kind: 'hardscape',
                points: [
                  { x: 300, y: 300 },
                  { x: 500, y: 300 },
                  { x: 500, y: 400 },
                  { x: 300, y: 400 },
                ],
                heightFt: 0,
              },
            ],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const fallbackRes = await runVisionExtraction({
      settings: localSettings,
      site: INITIAL_SITE_BASE,
      surveyBlob,
      autoCropSurvey: false,
      refineAlignment: true,
      verifyOverlayImpl,
      fetchImpl: failRefineFetch as unknown as typeof fetch,
    });
    expect(fallbackRes.status).toBe('ok');
    if (fallbackRes.status === 'ok') {
      expect(fallbackRes.data.obstacles.map((o) => o.name)).toEqual(['Original Obstacle']);
    }
    expect(fallbackRes.warnings.some((w) => /Alignment refinement pass/i.test(w))).toBe(true);

    // CAD segment snapping aligns slightly drifted patio edge inside resolveExtractionCoordinates
    // Width 1000 px, Height 1000 px, calibration 1000 px = 100 ft -> 0.1 ft/px
    const { data: cadSnapped } = resolveExtractionCoordinates(
      {
        coordinateSpace: 'normalized-1000',
        lotWidthFt: 100,
        lotHeightFt: 100,
        calibration: {
          p1: { x: 0, y: 0 },
          p2: { x: 1000, y: 0 },
          knownDistanceFt: 100,
        },
        lotBoundary: [
          { x: 100, y: 100 },
          { x: 900, y: 100 },
          { x: 900, y: 900 },
          { x: 100, y: 900 },
        ],
        obstacles: [
          {
            name: 'Patio',
            kind: 'hardscape',
            points: [
              { x: 300, y: 307 }, // 30.7 ft -> 0.7 ft off CAD segment at y = 30.0 ft (300 px)
              { x: 600, y: 307 },
              { x: 600, y: 500 },
              { x: 300, y: 500 },
            ],
            heightFt: 0,
          },
        ],
      },
      { widthPx: 1000, heightPx: 1000 },
      {
        reorigin: false,
        cadSegmentsPx: [{ x1: 280, y1: 300, x2: 620, y2: 300, lineWidthPt: 0.8 }],
      },
    );
    expect(cadSnapped.obstacles?.[0]?.points[0]?.y).toBe(30);
    expect(cadSnapped.obstacles?.[0]?.points[1]?.y).toBe(30);
  });

  it('substitutes exact closed 0.60pt CAD loop onto matching house obstacles and reports extractionMethod + cadSnapped', async () => {
    const gemSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const surveyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const pdfBlob = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
      type: 'application/pdf',
    });

    const pdfSite = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'survey-pdf-1',
        fileName: 'survey.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf' as const,
        pageCount: 1,
        selectedPage: 1,
        widthPx: 600,
        heightPx: 1000,
        pdfRenderScale: 3,
        opacity: 0.35,
        visible: false,
      },
    };

    // Exact 6-vertex L-shaped closed CAD loop (0.60pt) on survey PDF
    const extractPdfSegmentsImpl = vi.fn(async () => [
      { x1: 180, y1: 350, x2: 420, y2: 350, lineWidthPt: 0.6 },
      { x1: 420, y1: 350, x2: 420, y2: 550, lineWidthPt: 0.6 },
      { x1: 420, y1: 550, x2: 300, y2: 550, lineWidthPt: 0.6 },
      { x1: 300, y1: 550, x2: 300, y2: 490, lineWidthPt: 0.6 },
      { x1: 300, y1: 490, x2: 180, y2: 490, lineWidthPt: 0.6 },
      { x1: 180, y1: 490, x2: 180, y2: 350, lineWidthPt: 0.6 },
    ]);

    const seenTasks: string[] = [];
    const extractFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { task?: string };
      seenTasks.push(body.task ?? 'extract');
      return new Response(
        JSON.stringify({
          ok: true,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            scaleText: '1" = 30\'',
            lotWidthFt: 66.7,
            lotHeightFt: 111.1,
            northAngleDeg: 26,
            lotBoundary: [
              { x: 100, y: 100 },
              { x: 900, y: 100 },
              { x: 900, y: 900 },
              { x: 100, y: 900 },
            ],
            obstacles: [
              {
                name: 'Two Story House',
                kind: 'house',
                // Rough 4-corner draft slightly offset from the 6-vertex CAD loop
                points: [
                  { x: 305, y: 352 },
                  { x: 695, y: 352 },
                  { x: 695, y: 545 },
                  { x: 305, y: 545 },
                ],
                heightFt: 24,
              },
            ],
          }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await runVisionExtraction({
      settings: gemSettings,
      site: pdfSite,
      surveyBlob,
      pdfBlob,
      autoCropSurvey: false,
      refineAlignment: true,
      extractPdfSegmentsImpl,
      fetchImpl: extractFetch as unknown as typeof fetch,
    });

    expect(result.status).toBe('ok');
    expect(seenTasks).toEqual(['extract']);
    if (result.status === 'ok') {
      expect(result.extractionMethod).toBe('extract');
      expect(result.cadSnapped).toBe(true);
      const houseObs = result.data.obstacles[0]!;
      // Replaced with exact 6-vertex closed CAD loop (width = 240 px * 30 / 216 = 33.3 ft)
      expect(houseObs.points).toHaveLength(6);
      const houseWidth =
        Math.max(...houseObs.points.map((p) => p.x)) - Math.min(...houseObs.points.map((p) => p.x));
      expect(houseWidth).toBeCloseTo(33.3, 0);
    }
  });
});

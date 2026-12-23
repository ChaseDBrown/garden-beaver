import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SITE_BASE } from '../data/sampleSite';
import type { SiteBase } from '../types/domain';
import { getDefaultVisionSettings, testVisionProvider } from './appPrefs';
import {
  analyzePlacedPhotos,
  attachPhotoInsights,
  extractSiteFromSurvey,
  formatExistingFeatureInsight,
  ingestSitePhotos,
  ingestSurveyFile,
  reprojectUnmovedGpsPhotos,
  selectSurveyPdfPage,
  type SiteAssetStore,
  type VisionTransport,
} from './siteIngestion';
import { parseVisionExtractionResponse } from './visionSchemas';

function createMemorySiteAssetStore(
  initial: Record<string, Blob> = {},
): SiteAssetStore & { blobs: Map<string, Blob> } {
  const blobs = new Map<string, Blob>(Object.entries(initial));
  return {
    blobs,
    async saveAsset(assetId, blob) {
      blobs.set(assetId, blob);
      return `memory://${assetId}`;
    },
    async loadAsset(assetId) {
      return blobs.get(assetId) ?? null;
    },
  };
}

function makeFakeTransport(
  handler: (req: Parameters<VisionTransport['extract']>[0]) => Promise<{
    ok: boolean;
    status: number;
    rawText?: string;
    errorMessage?: string;
  }>,
): VisionTransport {
  return { extract: handler };
}

describe('SiteIngestion service', () => {
  it('ingests raster & PDF Property Surveys into SiteAssetStore and switches PDF pages cleanly', async () => {
    const assetStore = createMemorySiteAssetStore();
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'lot-plat.png', {
      type: 'image/png',
    });

    const { survey } = await ingestSurveyFile(pngFile, {
      assetStore,
      existingOpacity: 0.72,
      processUploadImpl: async (file) => ({
        sourceType: 'image',
        fileName: (file as File).name,
        rasterBlob: file,
        mimeType: 'image/png',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 1200,
        heightPx: 1600,
      }),
    });

    expect(survey.fileName).toBe('lot-plat.png');
    expect(survey.sourceType).toBe('image');
    expect(survey.opacity).toBe(0.72);
    expect(survey.visible).toBe(true);
    expect(assetStore.blobs.has(survey.assetId)).toBe(true);

    // Multi-page PDF ingestion + page selection
    const pdfBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    const pdfFile = new File([pdfBlob], 'subdivision-plat.pdf', { type: 'application/pdf' });
    const { survey: pdfSurvey } = await ingestSurveyFile(pdfFile, {
      assetStore,
      processUploadImpl: async (file) => ({
        sourceType: 'pdf',
        fileName: (file as File).name,
        rasterBlob: new Blob(['page-1'], { type: 'image/png' }),
        mimeType: 'image/png',
        pdfBlob,
        pageCount: 3,
        selectedPage: 1,
        widthPx: 1800,
        heightPx: 2400,
        pdfRenderScale: 2,
      }),
    });

    expect(pdfSurvey.pdfAssetId).toBeTruthy();
    expect(assetStore.blobs.has(pdfSurvey.pdfAssetId!)).toBe(true);

    const { surveyPatch } = await selectSurveyPdfPage(pdfSurvey, 2, {
      assetStore,
      renderPdfPageImpl: async (_blob, pageNumber) => ({
        blob: new Blob([`page-${pageNumber}`], { type: 'image/png' }),
        mimeType: 'image/png',
        pageCount: 3,
        pageNumber,
        widthPx: 2000,
        heightPx: 2600,
        renderScale: 2.5,
      }),
    });

    expect(surveyPatch.selectedPage).toBe(2);
    expect(surveyPatch.pdfRenderScale).toBe(2.5);
    expect(surveyPatch.croppedAssetId).toBeUndefined();
    expect(assetStore.blobs.has(surveyPatch.assetId!)).toBe(true);
  });

  it('ingests Site Photos with EXIF GPS projection, pin spreading, and unified insight formatting', async () => {
    const assetStore = createMemorySiteAssetStore();
    const f1 = new File([new Uint8Array([0xff, 0xd8])], 'north-maple.jpg', { type: 'image/jpeg' });
    const f2 = new File([new Uint8Array([0xff, 0xd8])], 'south-patio.jpg', { type: 'image/jpeg' });

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      latitude: 35.91,
      longitude: -79.05,
      northAngleDeg: 10,
      sitePhotos: [],
    };

    const { photos } = await ingestSitePhotos([f1, f2], site, {
      assetStore,
      parseExifImpl: async (file) => {
        if ((file as File).name === 'north-maple.jpg') {
          return {
            exifDetected: true,
            latitude: 35.91,
            longitude: -79.05,
            headingDeg: 90,
            focalLength35mm: 28,
          };
        }
        return { exifDetected: false };
      },
      normalizeOrientationImpl: async (blob) => ({ blob: blob as Blob, rotated: false }),
    });

    expect(photos).toHaveLength(2);
    expect(photos[0]!.exifDetected).toBe(true);
    expect(photos[0]!.capturedNote).toContain('EXIF GPS auto-pinned');
    expect(photos[0]!.capturedNote).toContain('Compass 90°');
    expect(photos[0]!.headingDeg).toBe(100);
    expect(photos[1]!.exifDetected).toBe(false);
    expect(photos[1]!.capturedNote).toContain('Manual pin placement');
    expect(
      Math.hypot(
        photos[0]!.position.x - photos[1]!.position.x,
        photos[0]!.position.y - photos[1]!.position.y,
      ),
    ).toBeGreaterThanOrEqual(4);

    // Unified insight formatting & deduplication
    const insight = formatExistingFeatureInsight({
      name: 'Bur Oak',
      stratum: 'Tree',
      canopyRadiusFt: 14,
      heightFt: 45,
    });
    expect(insight).toBe('Bur Oak (Tree, ~28 ft spread, ~45 ft tall)');

    const withInsights = attachPhotoInsights(photos, [
      {
        sourcePhotoId: photos[0]!.id,
        name: 'Bur Oak',
        stratum: 'Tree',
        canopyRadiusFt: 14,
        heightFt: 45,
      },
    ]);
    expect(withInsights[0]!.extractedInsights).toEqual([insight]);

    // Reprojecting unmoved GPS photos updates heading & position when North rotates
    const reprojected = reprojectUnmovedGpsPhotos(
      withInsights,
      {
        latitude: 35.91,
        longitude: -79.05,
        lotWidthFt: site.lotWidthFt,
        lotHeightFt: site.lotHeightFt,
        northAngleDeg: 25,
      },
      10,
      25,
    );
    expect(reprojected[0]!.headingDeg).toBe(115);
  });

  it('validates structured extraction payloads and recovers partial/fenced JSON', () => {
    const fencedPartial = [
      'Here is the extracted Site Base JSON:',
      '```json',
      JSON.stringify({
        address: '101 Birch Ct, Cary, NC',
        lotWidthFt: 70,
        lotHeightFt: 100,
        northAngleDeg: 'invalid-angle',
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
            points: [{ x: 1, y: 1 }],
            heightFt: 6,
          },
        ],
      }),
      '```',
    ].join('\n');

    const partialRes = parseVisionExtractionResponse(fencedPartial);
    expect(partialRes.status).toBe('partial');
    if (partialRes.status === 'partial') {
      expect(partialRes.data.obstacles).toHaveLength(1);
    }

    const garbageRes = parseVisionExtractionResponse('Sorry, I cannot read this survey.');
    expect(garbageRes.status).toBe('error');
    if (garbageRes.status === 'error') {
      expect(garbageRes.errorCode).toBe('INVALID_JSON');
    }
  });

  it('runs offline-fixture extraction and returns MISSING_MEDIA / PAYLOAD_TOO_LARGE / PROXY_ERROR cleanly', async () => {
    const defaults = getDefaultVisionSettings();
    const assetStore = createMemorySiteAssetStore();
    const transportSpy = vi.fn();

    const offlineOutcome = await extractSiteFromSurvey({
      settings: { ...defaults, mode: 'offline-fixture' },
      site: INITIAL_SITE_BASE,
      assetStore,
      transport: makeFakeTransport(transportSpy),
    });
    expect(transportSpy).not.toHaveBeenCalled();
    expect(offlineOutcome.status).toBe('ok');
    if (offlineOutcome.status === 'ok') {
      expect(offlineOutcome.patch.extraction.lotBoundary?.length).toBeGreaterThanOrEqual(3);
      expect(offlineOutcome.patch.summary.kind).toBe('ok');
    }

    const localSettings = {
      ...defaults,
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:11434/v1',
      localModel: 'qwen2.5vl:7b',
    };

    const missingMedia = await extractSiteFromSurvey({
      settings: localSettings,
      site: { ...INITIAL_SITE_BASE, propertySurvey: undefined, sitePhotos: [] },
      assetStore,
    });
    expect(missingMedia.status).toBe('error');
    if (missingMedia.status === 'error') {
      expect(missingMedia.errorCode).toBe('MISSING_MEDIA');
    }

    const hugeStore = createMemorySiteAssetStore({
      'huge-survey': new Blob([new Uint8Array(1024)], { type: 'image/png' }),
    });
    const tooLarge = await extractSiteFromSurvey({
      settings: {
        ...defaults,
        mode: 'byok',
        byokProvider: 'gemini',
        byokApiKeys: { gemini: 'test-key', openai: '', anthropic: '' },
      },
      site: {
        ...INITIAL_SITE_BASE,
        propertySurvey: {
          assetId: 'huge-survey',
          fileName: 'huge.png',
          mimeType: 'image/png',
          sourceType: 'image',
          pageCount: 1,
          selectedPage: 1,
          widthPx: 1000,
          heightPx: 1000,
          opacity: 0.7,
          visible: true,
        },
      },
      assetStore: hugeStore,
      transport: makeFakeTransport(transportSpy),
      maxJsonBytes: 100,
      hardMaxJsonBytes: 500,
    });
    expect(tooLarge.status).toBe('error');
    if (tooLarge.status === 'error') {
      expect(tooLarge.errorCode).toBe('PAYLOAD_TOO_LARGE');
    }

    // Provider test failure surfaces structured message
    const failingFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: 'UPSTREAM_UNREACHABLE', message: 'Local VLM server offline.' },
        }),
        { status: 502, headers: { 'content-type': 'application/json' } },
      ),
    );
    const testResult = await testVisionProvider(localSettings, failingFetch as unknown as typeof fetch);
    expect(testResult.ok).toBe(false);
    expect(testResult.message).toMatch(/Local VLM server offline/i);
  });

  it('runs two-pass locate-and-crop extraction, saves cropped asset, and falls back when Pass 1 fails', async () => {
    const surveyBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    const croppedBlob = new Blob([new Uint8Array([5, 6])], { type: 'image/png' });
    const assetStore = createMemorySiteAssetStore({ s1: surveyBlob });

    const cropImpl = vi.fn(async () => ({
      blob: croppedBlob,
      widthPx: 1000,
      heightPx: 1000,
      cropBoxPx: { x: 400, y: 100, width: 1000, height: 1000 },
    }));

    const seenTasks: string[] = [];
    const transport = makeFakeTransport(async (req) => {
      seenTasks.push(req.task);
      if (req.task === 'locate-lot') {
        return {
          ok: true,
          status: 200,
          rawText: JSON.stringify({
            propertyName: '305 Pine St',
            northAngleDeg: 22,
            scaleText: '1" = 20\'',
            lotBoundingBox: { xMin: 400, yMin: 100, xMax: 900, yMax: 700 },
            strippedClutter: ['Title Block'],
          }),
        };
      }
      expect(req.mediaResolution).toBe('MEDIA_RESOLUTION_HIGH');
      expect(req.sitePhotos).toEqual([]);
      return {
        ok: true,
        status: 200,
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
      };
    });

    const geminiSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const res = await extractSiteFromSurvey({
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
      assetStore,
      transport,
      cropImpl,
    });

    expect(seenTasks).toEqual(['locate-lot', 'extract']);
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(res.patch.extraction.propertyName).toBe('305 Pine St');
    expect(res.patch.extraction.northAngleDeg).toBe(22);
    expect(res.patch.extraction.lotBoundary?.[0]).toEqual({ x: 4, y: 4 });
    expect(res.patch.surveyPatch?.croppedAssetId).toBeTruthy();
    expect(assetStore.blobs.get(res.patch.surveyPatch!.croppedAssetId!)).toBe(croppedBlob);
    expect(res.patch.surveyPatch?.underlayOffsetXFt).toBe(-6);
    expect(res.patch.surveyPatch?.underlayWidthFt).toBe(100);

    // Pass 1 failure falls back to full sheet with warning
    const fallbackRes = await extractSiteFromSurvey({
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
      assetStore,
      transport: makeFakeTransport(async (req) => {
        if (req.task === 'locate-lot') {
          return { ok: false, status: 500, errorMessage: 'Locate error' };
        }
        return {
          ok: true,
          status: 200,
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
        };
      }),
    });
    expect(fallbackRes.status).toBe('ok');
    if (fallbackRes.status === 'ok') {
      expect(fallbackRes.patch.warnings.some((w) => /Auto-crop/i.test(w))).toBe(true);
      expect(fallbackRes.patch.surveyPatch?.croppedAssetId).toBeUndefined();
    }
  });

  it('runs Pass 2b refinement only for local-openai, applies bearing north & setbacks, and snaps closed CAD loops', async () => {
    const surveyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const verifyBlob = new Blob([new Uint8Array([8, 8, 8])], { type: 'image/png' });
    const pdfBlob = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
      type: 'application/pdf',
    });
    const assetStore = createMemorySiteAssetStore({
      'survey-pdf-img': surveyBlob,
      'survey-pdf-raw': pdfBlob,
    });
    const verifyOverlayImpl = vi.fn(async () => verifyBlob);

    const localSettings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const pdfSite: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertySurvey: {
        assetId: 'survey-pdf-img',
        pdfAssetId: 'survey-pdf-raw',
        fileName: 'survey.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 600,
        heightPx: 1000,
        pdfRenderScale: 3,
        opacity: 0.35,
        visible: false,
      },
    };

    const extractPdfSegmentsImpl = vi.fn(async () => [
      { x1: 180, y1: 350, x2: 420, y2: 350, lineWidthPt: 0.6 },
      { x1: 420, y1: 350, x2: 420, y2: 550, lineWidthPt: 0.6 },
      { x1: 420, y1: 550, x2: 300, y2: 550, lineWidthPt: 0.6 },
      { x1: 300, y1: 550, x2: 300, y2: 490, lineWidthPt: 0.6 },
      { x1: 300, y1: 490, x2: 180, y2: 490, lineWidthPt: 0.6 },
      { x1: 180, y1: 490, x2: 180, y2: 350, lineWidthPt: 0.6 },
    ]);

    const seenTasks: string[] = [];
    const transport = makeFakeTransport(async (req) => {
      seenTasks.push(req.task);
      if (req.task === 'refine') {
        return {
          ok: true,
          status: 200,
          rawText: JSON.stringify({
            coordinateSpace: 'normalized-1000',
            lotWidthFt: 66.7,
            lotHeightFt: 111.1,
            northAngleDeg: -10,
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
        };
      }
      return {
        ok: true,
        status: 200,
        rawText: JSON.stringify({
          coordinateSpace: 'normalized-1000',
          scaleText: '1" = 30\'',
          lotWidthFt: 66.7,
          lotHeightFt: 111.1,
          northAngleDeg: -15,
          lotEdgeBearing: { edge: 'left', bearing: 'N 25°58\'00" W' },
          lotBoundary: [
            { x: 100, y: 100 },
            { x: 900, y: 100 },
            { x: 900, y: 900 },
            { x: 100, y: 900 },
          ],
          obstacles: [
            {
              name: 'Draft House',
              kind: 'house',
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
      };
    });

    const result = await extractSiteFromSurvey({
      settings: localSettings,
      site: pdfSite,
      assetStore,
      transport,
      autoCropSurvey: false,
      refineAlignment: true,
      verifyOverlayImpl,
      extractPdfSegmentsImpl,
    });

    expect(seenTasks).toEqual(['extract', 'refine']);
    expect(verifyOverlayImpl).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;

    expect(result.patch.extraction.northAngleDeg).toBe(26);
    expect(result.patch.surveyPatch?.lastExtraction?.method).toBe('refine');
    expect(result.patch.surveyPatch?.lastExtraction?.cadSnapped).toBe(true);
    expect(result.patch.surveyPatch?.lastExtraction?.scaleSource).toBe('1" = 30\' (PDF)');

    const houseObs = result.patch.extraction.obstacles?.[0];
    expect(houseObs).toBeDefined();
    if (!houseObs) return;
    expect(houseObs.points).toHaveLength(6);
    const houseWidth =
      Math.max(...houseObs.points.map((p) => p.x)) - Math.min(...houseObs.points.map((p) => p.x));
    expect(houseWidth).toBeCloseTo(33.3, 0);
  });

  it('analyzes placed Site Photos against locked Site Base and filters invalid/house-interior items', async () => {
    const assetStore = createMemorySiteAssetStore({
      'photo-asset-1': new Blob([new Uint8Array([7, 7])], { type: 'image/jpeg' }),
    });

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      sitePhotos: [
        {
          ...INITIAL_SITE_BASE.sitePhotos[0]!,
          assetId: 'photo-asset-1',
        },
      ],
    };

    const gemSettings = {
      ...getDefaultVisionSettings(),
      mode: 'byok' as const,
      byokProvider: 'gemini' as const,
      byokApiKeys: { gemini: 'gem-key', openai: '', anthropic: '' },
    };

    const photoRes = await analyzePlacedPhotos({
      settings: gemSettings,
      site,
      assetStore,
      transport: makeFakeTransport(async (req) => {
        expect(req.task).toBe('analyze-photos');
        expect(req.sitePhotos).toHaveLength(1);
        return {
          ok: true,
          status: 200,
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
                sourcePhotoId: site.sitePhotos[0]!.id,
              },
            ],
            newSlopeZones: [],
          }),
        };
      }),
    });

    expect(photoRes.status).toBe('ok');
    if (photoRes.status !== 'ok') return;
    expect(photoRes.patch.analysis.heightUpdates).toEqual([
      { obstacleId: 'house-main', heightFt: 28 },
    ]);
    expect(photoRes.patch.analysis.newObstacles.map((o) => o.name)).toEqual(['East Fence']);
    expect(photoRes.patch.analysis.newExistingFeatures.map((f) => f.name)).toEqual([
      'Front Crape Myrtle',
    ]);
    expect(photoRes.patch.warnings.some((w) => /house footprints are locked/i.test(w))).toBe(true);
    expect(photoRes.patch.warnings.some((w) => /inside a house footprint/i.test(w))).toBe(true);
    expect(photoRes.patch.summary.headline).toContain('Added 1 Existing Features');
  });
});

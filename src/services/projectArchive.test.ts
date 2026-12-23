import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { PlantSpecies, SiteBase } from '../types/domain';
import { unpackProjectArchiveBytes } from './projectArchive';
import {
  createMemoryStorageAdapter,
  createProjectStorage,
} from './projectStorage';

async function readBlobBytes(blob: Blob): Promise<number[]> {
  if (typeof blob.arrayBuffer === 'function') {
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  return Array.from(new Uint8Array(buffer));
}

describe('.gardenbeaver ZIP Project Archive', () => {
  it('bundles project.json alongside raw binary Property Survey and Site Photo files in assets/ without base64 bloat', async () => {
    const sourceStorage = createProjectStorage(createMemoryStorageAdapter());
    const surveyBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 10, 20, 30, 40]);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);

    await sourceStorage.saveAsset('survey-img-1', new Blob([surveyBytes], { type: 'image/png' }));
    await sourceStorage.saveAsset('survey-pdf-1', new Blob([pdfBytes], { type: 'application/pdf' }));
    await sourceStorage.saveAsset('photo-jpg-1', new Blob([photoBytes], { type: 'image/jpeg' }));

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertyName: '142 Hickory Ridge',
      propertySurvey: {
        assetId: 'survey-img-1',
        pdfAssetId: 'survey-pdf-1',
        fileName: 'plat.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf',
        pageCount: 2,
        selectedPage: 1,
        widthPx: 1600,
        heightPx: 2000,
        opacity: 0.72,
        visible: true,
      },
      sitePhotos: [
        ...INITIAL_SITE_BASE.sitePhotos,
        {
          id: 'photo-custom-1',
          title: 'East Fence Corner',
          position: { x: 64, y: 30 },
          headingDeg: 90,
          fovDeg: 58,
          exifDetected: true,
          capturedNote: 'Afternoon shade cast from oak',
          extractedInsights: ['Dry slope'],
          assetId: 'photo-jpg-1',
          fileName: 'east-fence.jpg',
          mimeType: 'image/jpeg',
        },
      ],
    };

    const archiveBytes = await sourceStorage.exportArchiveBytes({
      site,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[1]!.id,
      customSpecies: [],
      settings: {
        units: 'metric',
        activeTab: 'planting',
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 0.5,
        clearanceSettings: {
          foundationBufferFt: 2,
          hardscapeBufferFt: 0.5,
          lotLineBufferFt: 1,
        },
      },
    });

    const unzipped = unzipSync(archiveBytes);
    expect(unzipped['project.json']).toBeDefined();

    const jsonText = strFromU8(unzipped['project.json']!);
    expect(jsonText).not.toContain('data:image/');
    expect(jsonText).not.toContain('data:application/pdf');
    expect(jsonText).not.toContain(';base64,');

    const manifest = JSON.parse(jsonText) as {
      format: string;
      schemaVersion: number;
      assets: Record<string, { path: string; mimeType: string; byteLength: number }>;
    };
    expect(manifest.format).toBe('gardenbeaver-archive');
    expect(manifest.schemaVersion).toBe(1);

    const surveyPath = manifest.assets['survey-img-1']?.path;
    const pdfPath = manifest.assets['survey-pdf-1']?.path;
    const photoPath = manifest.assets['photo-jpg-1']?.path;
    expect(surveyPath).toMatch(/^assets\//);
    expect(pdfPath).toMatch(/^assets\//);
    expect(photoPath).toMatch(/^assets\//);

    expect(Array.from(unzipped[surveyPath!]!)).toEqual(Array.from(surveyBytes));
    expect(Array.from(unzipped[pdfPath!]!)).toEqual(Array.from(pdfBytes));
    expect(Array.from(unzipped[photoPath!]!)).toEqual(Array.from(photoBytes));
  });

  it('round-trips a .gardenbeaver ZIP into storage preserving SiteBase, all DesignScenarios, custom plants, settings, and raw binaries', async () => {
    const sourceStorage = createProjectStorage(createMemoryStorageAdapter());
    const targetStorage = createProjectStorage(createMemoryStorageAdapter());

    // Pre-populate stale asset in target store to confirm import prunes unreferenced assets
    await targetStorage.saveAsset('stale-asset-old', new Blob([new Uint8Array([9, 9, 9])]));

    const surveyBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 11, 22, 33]);
    const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 44, 55, 66]);
    await sourceStorage.saveAsset('survey-asset-rt', new Blob([surveyBytes], { type: 'image/png' }));
    await sourceStorage.saveAsset('photo-asset-rt', new Blob([photoBytes], { type: 'image/jpeg' }));

    const customPlant: PlantSpecies = {
      id: 'custom-pawpaw',
      code: 'PAW',
      commonName: 'Native Pawpaw',
      botanicalName: 'Asimina triloba',
      stratum: 'Tree',
      foliage: 'Deciduous',
      matureWidthFt: 18,
      yearOneWidthFt: 4,
      matureHeightFt: 22,
      sunMinHours: 3,
      sunMaxHours: 7,
      zoneMin: 5,
      zoneMax: 9,
      moisture: ['Medium', 'Wet'],
      bloomSeason: 'Spring',
      bloomColor: '#6E2B3E',
      foliageColor: '#4F8245',
      isCustom: true,
      notes: 'Understory fruiting native tree.',
    };

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      propertyName: '904 Cedar Creek',
      obstacles: INITIAL_SITE_BASE.obstacles.map((obs, idx) =>
        idx === 0
          ? { ...obs, color: '#33443B', labelOffset: { x: 3.5, y: -2 }, wrapLabel: true }
          : obs,
      ),
      existingFeatures: INITIAL_SITE_BASE.existingFeatures.map((feat, idx) =>
        idx === 0
          ? { ...feat, labelOffset: { x: -1.5, y: 4 }, wrapLabel: true }
          : feat,
      ),
      propertySurvey: {
        assetId: 'survey-asset-rt',
        fileName: 'cedar-plat.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 1200,
        heightPx: 900,
        pdfRenderScale: 2.5,
        opacity: 0.6,
        visible: true,
        lastExtraction: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          scaleSource: '1" = 30\' (PDF)',
          scaleText: '1" = 30\'',
          extractedAt: '2026-12-18T00:00:00.000Z',
        },
      },
      sitePhotos: [
        {
          id: 'photo-rt-1',
          title: 'South Entry',
          position: { x: 40, y: 80 },
          headingDeg: 18,
          fovDeg: 56,
          exifDetected: true,
          capturedNote: 'Filtered morning sun',
          extractedInsights: [],
          assetId: 'photo-asset-rt',
          fileName: 'south.jpg',
          mimeType: 'image/jpeg',
        },
      ],
    };

    const archiveBytes = await sourceStorage.exportArchiveBytes({
      site,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[1]!.id,
      customSpecies: [customPlant],
      settings: {
        units: 'metric',
        activeTab: 'planting',
        siteReviewComplete: true,
        snapToGrid: false,
        gridStepFt: 0.5,
        clearanceSettings: {
          foundationBufferFt: 2.5,
          hardscapeBufferFt: 1.0,
          lotLineBufferFt: 0.5,
        },
      },
    });

    const imported = await targetStorage.importArchive(archiveBytes);
    expect(imported.importedAssetIds.sort()).toEqual(['photo-asset-rt', 'survey-asset-rt']);

    const reloadedRecord = await targetStorage.loadProject();
    expect(reloadedRecord).not.toBeNull();
    expect(reloadedRecord?.site.propertyName).toBe('904 Cedar Creek');
    expect(reloadedRecord?.site.obstacles[0]?.color).toBe('#33443B');
    expect(reloadedRecord?.site.obstacles[0]?.labelOffset).toEqual({ x: 3.5, y: -2 });
    expect(reloadedRecord?.site.obstacles[0]?.wrapLabel).toBe(true);
    expect(reloadedRecord?.site.existingFeatures[0]?.labelOffset).toEqual({ x: -1.5, y: 4 });
    expect(reloadedRecord?.site.existingFeatures[0]?.wrapLabel).toBe(true);
    expect(reloadedRecord?.site.propertySurvey?.pdfRenderScale).toBe(2.5);
    expect(reloadedRecord?.site.propertySurvey?.lastExtraction?.scaleSource).toBe('1" = 30\' (PDF)');
    expect(reloadedRecord?.site.propertySurvey?.lastExtraction?.model).toBe('gemini-3.5-flash-lite');
    expect(reloadedRecord?.scenarios).toHaveLength(INITIAL_SCENARIOS.length);
    expect(reloadedRecord?.activeScenarioId).toBe(INITIAL_SCENARIOS[1]!.id);
    expect(reloadedRecord?.customSpecies).toHaveLength(1);
    expect(reloadedRecord?.customSpecies?.[0]?.code).toBe('PAW');
    expect(reloadedRecord?.settings.units).toBe('metric');
    expect(reloadedRecord?.settings.clearanceSettings?.foundationBufferFt).toBe(2.5);

    const reloadedSurvey = await targetStorage.loadAsset('survey-asset-rt');
    const reloadedPhoto = await targetStorage.loadAsset('photo-asset-rt');
    expect(reloadedSurvey?.type).toBe('image/png');
    expect(reloadedPhoto?.type).toBe('image/jpeg');
    expect(await readBlobBytes(reloadedSurvey!)).toEqual(Array.from(surveyBytes));
    expect(await readBlobBytes(reloadedPhoto!)).toEqual(Array.from(photoBytes));

    // Stale asset should have been pruned
    expect(await targetStorage.loadAsset('stale-asset-old')).toBeNull();
  });

  it('rejects invalid or missing project.json inside .gardenbeaver archives', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const badZip = zipSync({ 'readme.txt': strToU8('not a project') });
    await expect(storage.importArchive(badZip)).rejects.toThrow(/project\.json/i);

    const wrongFormatZip = zipSync({
      'project.json': strToU8(JSON.stringify({ format: 'other', schemaVersion: 1 })),
    });
    await expect(storage.importArchive(wrongFormatZip)).rejects.toThrow(
      /invalid.*\.gardenbeaver/i,
    );

    const malformedManifestZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({
          format: 'gardenbeaver-archive',
          schemaVersion: 1,
          site: { propertyName: 'Incomplete Site' },
          scenarios: [],
          settings: { units: 'yards' },
        }),
      ),
    });
    await expect(storage.importArchive(malformedManifestZip)).rejects.toThrow(
      /invalid.*\.gardenbeaver/i,
    );
  });

  it('rejects archives with traversal or non-assets/ asset paths', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const baseManifest = {
      format: 'gardenbeaver-archive',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      site: INITIAL_SITE_BASE,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      customSpecies: [],
      settings: {
        units: 'imperial',
        activeTab: 'sun-beds',
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 1,
      },
    };

    for (const badPath of [
      '../secret.png',
      '/etc/passwd',
      'assets/../project.json',
      'assets\\evil.png',
      'other/file.png',
    ]) {
      const zip = zipSync({
        'project.json': strToU8(
          JSON.stringify({
            ...baseManifest,
            assets: {
              'evil-asset': { path: badPath, mimeType: 'image/png', byteLength: 3 },
            },
          }),
        ),
        'assets/legit.png': new Uint8Array([1, 2, 3]),
      });
      await expect(storage.importArchive(zip)).rejects.toThrow(/unsafe asset path/i);
    }
  });

  it('rejects archives exceeding entry count or total decompressed size limits', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());

    const manyEntries: Record<string, Uint8Array> = {};
    for (let i = 0; i < 501; i += 1) {
      manyEntries[`assets/f-${i}.bin`] = new Uint8Array([1]);
    }
    const tooManyZip = zipSync(manyEntries);
    await expect(storage.importArchive(tooManyZip)).rejects.toThrow(
      /entry count/i,
    );

    const largePayload = new Uint8Array(256 * 1024);
    const oversizedZip = zipSync({
      'project.json': [largePayload, { level: 9 }],
    });
    await expect(
      storage.importArchive(oversizedZip, { maxUncompressedBytes: 64 * 1024 }),
    ).rejects.toThrow(/decompressed size/i);
  });

  it('round-trips scenario-scoped obstacleHeightOverrides and featureHeightOverrides', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const scenariosWithOverrides = INITIAL_SCENARIOS.map((sc, idx) =>
      idx === 0
        ? {
            ...sc,
            obstacleHeightOverrides: { 'house-main': 30 },
            featureHeightOverrides: { 'front-red-maple': 42 },
          }
        : sc,
    );

    const bytes = await storage.exportArchiveBytes({
      site: INITIAL_SITE_BASE,
      scenarios: scenariosWithOverrides,
      activeScenarioId: scenariosWithOverrides[0]!.id,
      customSpecies: [],
      settings: {
        units: 'imperial',
        activeTab: 'sun-beds',
        siteReviewComplete: true,
        snapToGrid: true,
        gridStepFt: 1,
      },
    });

    const imported = await storage.importArchive(bytes);
    expect(imported.record.scenarios[0]?.obstacleHeightOverrides).toEqual({ 'house-main': 30 });
    expect(imported.record.scenarios[0]?.featureHeightOverrides).toEqual({ 'front-red-maple': 42 });
    expect(imported.record.scenarios[1]?.obstacleHeightOverrides).toBeUndefined();
  });

  it('round-trips SitePhoto manualPosition and exifClamped metadata', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const siteWithFlags = {
      ...INITIAL_SITE_BASE,
      sitePhotos: INITIAL_SITE_BASE.sitePhotos.map((p, idx) =>
        idx === 0 ? { ...p, manualPosition: true, exifClamped: true } : p,
      ),
    };

    const bytes = await storage.exportArchiveBytes({
      site: siteWithFlags,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      customSpecies: [],
      settings: {
        units: 'imperial',
        activeTab: 'site-review',
        siteReviewComplete: false,
        snapToGrid: true,
        gridStepFt: 1,
      },
    });

    const imported = await storage.importArchive(bytes);
    expect(imported.record.site.sitePhotos[0]?.manualPosition).toBe(true);
    expect(imported.record.site.sitePhotos[0]?.exifClamped).toBe(true);
  });

  it('round-trips cropped PropertySurvey underlay offsets and croppedAssetId', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const cropBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    const fullBlob = new Blob([new Uint8Array([5, 6, 7, 8])], { type: 'image/png' });

    const bytes = await storage.exportArchiveBytes(
      {
        site: {
          ...INITIAL_SITE_BASE,
          propertySurvey: {
            assetId: 'survey-full',
            croppedAssetId: 'survey-crop',
            fileName: 'plat.png',
            mimeType: 'image/png',
            sourceType: 'image',
            pageCount: 1,
            selectedPage: 1,
            widthPx: 2400,
            heightPx: 1800,
            croppedWidthPx: 1000,
            croppedHeightPx: 1200,
            underlayOffsetXFt: -5.5,
            underlayOffsetYFt: -4.2,
            underlayWidthFt: 90,
            underlayHeightFt: 108,
            opacity: 0.7,
            visible: true,
          },
        },
        scenarios: INITIAL_SCENARIOS,
        activeScenarioId: INITIAL_SCENARIOS[0]!.id,
        customSpecies: [],
        settings: {
          units: 'imperial',
          activeTab: 'site-review',
          siteReviewComplete: false,
          snapToGrid: true,
          gridStepFt: 1,
        },
      },
      {
        assetBlobs: {
          'survey-full': fullBlob,
          'survey-crop': cropBlob,
        },
      },
    );

    const imported = await storage.importArchive(bytes);
    expect(imported.record.site.propertySurvey?.croppedAssetId).toBe('survey-crop');
    expect(imported.record.site.propertySurvey?.underlayOffsetXFt).toBe(-5.5);
    expect(imported.record.site.propertySurvey?.underlayWidthFt).toBe(90);
    expect(imported.importedAssetIds).toContain('survey-crop');
  });

  it('defaults missing gridStepFt when unpacking older archives without gridStepFt', () => {
    const manifest = {
      format: 'gardenbeaver-archive',
      schemaVersion: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      site: INITIAL_SITE_BASE,
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[0]!.id,
      customSpecies: [],
      settings: {
        units: 'metric',
        activeTab: 'sun-beds',
        siteReviewComplete: true,
        snapToGrid: true,
      },
      assets: {},
    };
    const bytes = zipSync({
      'project.json': strToU8(JSON.stringify(manifest)),
    });
    const unpacked = unpackProjectArchiveBytes(bytes);
    expect(unpacked.payload.settings.gridStepFt).toBeCloseTo(1 / 0.3048, 6);
  });
});
